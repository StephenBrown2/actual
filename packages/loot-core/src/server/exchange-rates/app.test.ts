import * as transport from '#platform/server/fetch';
import * as db from '#server/db';
import { handlers } from '#server/main';
import * as prefs from '#server/prefs';
import {
  getAccountCurrencySync,
  resolveAccountCurrencyInput,
} from '#server/util/currency';

const mockedFetch = vi.spyOn(transport, 'fetch');

async function setPref(id: string, value: string) {
  await db.update('preferences', { id, value });
}

async function insertRate(
  kind: 'fetched' | 'manual',
  date: string,
  rate: string,
  quoteCurrency = 'EUR',
) {
  await db.insert('exchange_rates', {
    id: `${kind}:USD:${quoteCurrency}:${db.toDateRepr(date)}`,
    base_currency: 'USD',
    quote_currency: quoteCurrency,
    date: db.toDateRepr(date),
    rate,
    kind,
    tombstone: 0,
  });
}

function resolve(date: string, quoteCurrency = 'EUR') {
  return handlers['exchange-rates/resolve']({ quoteCurrency, date });
}

function jsonResponse(body: object, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

beforeEach(async () => {
  await global.emptyDatabase()();
  mockedFetch.mockReset().mockRejectedValue(new Error('Unexpected fetch'));
  await setPref('defaultCurrencyCode', 'USD');
  await setPref('flags.currency', 'true');
  await setPref('flags.multicurrency', 'true');
});

describe('rate resolution', () => {
  it('ignores incomplete sync rows and other budget currencies', async () => {
    const id = 'fetched:USD:EUR:20161231';
    await db.insert('exchange_rates', { id, date: 20161231 });
    await db.update('exchange_rates', {
      id,
      kind: 'fetched',
      base_currency: 'USD',
      quote_currency: 'EUR',
    });
    expect(await resolve('2016-12-31')).toEqual({ status: 'unavailable' });
    expect(await handlers['exchange-rates/list']()).toEqual([]);
    await db.update('exchange_rates', { id, rate: '0.8' });
    expect(await resolve('2016-12-31')).toMatchObject({ rate: '0.8' });
    await setPref('defaultCurrencyCode', 'CAD');
    expect(await resolve('2016-12-31')).toEqual({ status: 'unavailable' });
  });

  it('prefers exact fetched, then exact manual, then earlier fetched', async () => {
    await insertRate('fetched', '2016-12-27', '0.88');
    await insertRate('fetched', '2016-12-28', '0.90');
    await insertRate('manual', '2016-12-31', '0.95');
    await insertRate('fetched', '2016-12-31', '0.92');

    expect(await resolve('2016-12-31')).toEqual({
      status: 'resolved',
      rate: '0.92',
      kind: 'fetched',
      date: '2016-12-31',
      fallback: false,
    });

    await handlers['exchange-rates/delete']({
      id: 'fetched:USD:EUR:20161231',
    });
    expect(await resolve('2016-12-31')).toMatchObject({
      rate: '0.95',
      kind: 'manual',
      fallback: false,
    });

    expect(await resolve('2016-12-30')).toMatchObject({
      rate: '0.90',
      kind: 'fetched',
      date: '2016-12-28',
      fallback: true,
    });
  });

  it('ignores earlier manual rates, future rates and stale rates', async () => {
    await insertRate('manual', '2016-12-30', '0.95');
    await insertRate('fetched', '2017-01-02', '0.93');
    await insertRate('fetched', '2016-12-24', '0.91');

    expect(await resolve('2016-12-31')).toMatchObject({
      rate: '0.91',
      date: '2016-12-24',
    });
    expect(await resolve('2017-01-01')).toEqual({ status: 'unavailable' });
    expect(await resolve('2016-12-31', 'GBP')).toEqual({
      status: 'unavailable',
    });
  });
});

describe('manual rates', () => {
  it('upserts one row per pair and day', async () => {
    const save = handlers['exchange-rates/save'];
    const id = await save({
      quoteCurrency: 'EUR',
      date: '2016-12-31',
      rate: '0.950',
    });
    await save({ quoteCurrency: 'EUR', date: '2016-12-31', rate: '0.96' });

    expect(id).toBe('manual:USD:EUR:20161231');
    expect(await handlers['exchange-rates/list']()).toEqual([
      {
        id,
        base_currency: 'USD',
        quote_currency: 'EUR',
        date: '2016-12-31',
        rate: '0.96',
        kind: 'manual',
      },
    ]);

    await handlers['exchange-rates/delete']({ id });
    expect(await handlers['exchange-rates/list']()).toEqual([]);
  });
});

describe('ensure', () => {
  const ensure = handlers['exchange-rates/ensure'];
  const day = { quoteCurrency: 'JPY', date: '2016-12-30' };
  const endpoint = 'https://api.frankfurter.dev/v2/rates?base=USD&quotes=';
  const yen = { base: 'USD', quote: 'JPY', date: day.date, rate: 117.2 };

  it('skips network requests when Frankfurter is disabled', async () => {
    using _prefSpy = vi
      .spyOn(prefs, 'getPrefs')
      .mockReturnValue({ frankfurterDisabled: true });
    await insertRate('manual', day.date, '117.2', 'JPY');

    expect(await ensure({ pairs: [day], force: true })).toEqual({
      fetched: [],
      failed: [],
    });
    expect(mockedFetch).not.toHaveBeenCalled();
    expect(await resolve(day.date, 'JPY')).toMatchObject({
      status: 'resolved',
      kind: 'manual',
    });
  });

  it('uses the self-hosted server for both direct and reciprocal rates', async () => {
    using _prefSpy = vi
      .spyOn(prefs, 'getPrefs')
      .mockReturnValue({ frankfurterServerUrl: 'http://rates.local/fx/' });
    mockedFetch
      .mockResolvedValueOnce(jsonResponse([{ ...yen, rate: 0.5 }]))
      .mockResolvedValueOnce(
        jsonResponse([{ ...yen, base: 'JPY', quote: 'USD', rate: 2 }]),
      );

    await ensure({ pairs: [day] });

    expect(mockedFetch.mock.calls.map(([url]) => url)).toEqual([
      'http://rates.local/fx/v2/rates?base=USD&quotes=JPY&from=2016-12-30&to=2016-12-30',
      'http://rates.local/fx/v2/rates?base=JPY&quotes=USD&from=2016-12-30&to=2016-12-30',
    ]);
  });

  it('batches distinct dates and quotes and only writes missing requested pairs', async () => {
    const euro = { quoteCurrency: 'EUR', date: '2016-12-28' };
    mockedFetch.mockResolvedValueOnce(
      jsonResponse([
        yen,
        { ...yen, quote: 'EUR', date: euro.date, rate: 1.01 },
        { ...yen, quote: 'GBP' },
        { ...yen, date: '2016-12-29' },
      ]),
    );
    await ensure({ pairs: [day, euro, day, { ...day, quoteCurrency: 'USD' }] });
    expect(mockedFetch).toHaveBeenCalledTimes(1);
    expect(mockedFetch.mock.calls[0][0]).toBe(
      endpoint + 'EUR,JPY&from=2016-12-28&to=2016-12-30',
    );
    expect(await handlers['exchange-rates/list']()).toEqual([
      expect.objectContaining({
        id: 'fetched:USD:JPY:20161230',
        rate: '117.2',
      }),
      expect.objectContaining({ id: 'fetched:USD:EUR:20161228', rate: '1.01' }),
    ]);
    await ensure({ pairs: [day, euro, { ...day, date: '2017-01-06' }] });
    expect(mockedFetch).toHaveBeenCalledTimes(1);
  });

  it('excludes manual, invalid and unsupported pairs and fetches today for a future date', async () => {
    await insertRate('manual', day.date, '0.91');
    mockedFetch.mockResolvedValueOnce(jsonResponse([yen]));
    await ensure({
      pairs: [
        day,
        { ...day, quoteCurrency: 'EUR' },
        { ...day, date: '2999-01-01' },
        { ...day, date: '2016-02-31' },
        { ...day, quoteCurrency: 'XYZ' },
      ],
    });
    expect(mockedFetch.mock.calls[0][0]).toBe(
      endpoint + 'JPY&from=2016-12-30&to=2017-01-01',
    );
    expect(await resolve(day.date, 'JPY')).toMatchObject({ rate: '117.2' });
    expect(await resolve(day.date)).toMatchObject({ kind: 'manual' });
  });

  it('stores weekend observations under their actual date without refetching', async () => {
    mockedFetch.mockResolvedValueOnce(
      jsonResponse([
        { base: 'USD', quote: 'JPY', date: '2016-12-30', rate: 117.2 },
      ]),
    );
    await ensure({
      pairs: [
        { quoteCurrency: 'JPY', date: '2016-12-31' },
        { quoteCurrency: 'JPY', date: '2017-01-01' },
      ],
    });
    expect(mockedFetch).toHaveBeenCalledTimes(1);
    expect(await resolve('2017-01-01', 'JPY')).toEqual({
      status: 'resolved',
      rate: '117.2',
      kind: 'fetched',
      date: '2016-12-30',
      fallback: true,
    });
    // Subsequent ensure finds the Friday rate within 7 days and skips network
    await ensure({ pairs: [{ quoteCurrency: 'JPY', date: '2017-01-01' }] });
    expect(mockedFetch).toHaveBeenCalledTimes(1);

    // Explicit force bypasses the fallback hit and reports failed fetches even when a fallback exists
    mockedFetch.mockRejectedValueOnce(new Error('offline'));
    await expect(
      ensure({
        pairs: [{ quoteCurrency: 'JPY', date: '2017-01-01' }],
        force: true,
      }),
    ).resolves.toEqual({
      fetched: [],
      failed: [{ quoteCurrency: 'JPY', date: '2017-01-01' }],
    });

    mockedFetch.mockResolvedValueOnce(
      jsonResponse([
        { base: 'USD', quote: 'JPY', date: '2017-01-01', rate: 118.5 },
      ]),
    );
    await expect(
      ensure({
        pairs: [{ quoteCurrency: 'JPY', date: '2017-01-01' }],
        force: true,
      }),
    ).resolves.toEqual({
      fetched: [{ quoteCurrency: 'JPY', date: '2017-01-01' }],
      failed: [],
    });
    expect(mockedFetch).toHaveBeenCalledTimes(3);
    expect(await resolve('2017-01-01', 'JPY')).toEqual({
      status: 'resolved',
      rate: '118.5',
      kind: 'fetched',
      date: '2017-01-01',
      fallback: false,
    });
  });

  it('recovers small quotes using one inverse range and matches dates', async () => {
    const a = { quoteCurrency: 'EUR', date: day.date };
    const b = { ...a, date: '2016-12-31' };
    const eur = { ...yen, quote: 'EUR', rate: 0.81235 };
    mockedFetch
      .mockResolvedValueOnce(
        jsonResponse([eur, { ...eur, date: b.date, rate: 0.8 }]),
      )
      .mockResolvedValueOnce(
        jsonResponse([
          { base: 'EUR', quote: 'USD', date: a.date, rate: 1.231 },
        ]),
      );
    await ensure({ pairs: [a, b] });
    expect(mockedFetch).toHaveBeenCalledTimes(2);
    expect(mockedFetch.mock.calls[1][0]).toBe(
      'https://api.frankfurter.dev/v2/rates?base=EUR&quotes=USD&from=2016-12-30&to=2016-12-31',
    );
    expect(await resolve(a.date)).toMatchObject({ rate: '0.812347684809098' });
    expect(await resolve(b.date)).toMatchObject({ rate: '0.8' });
  });

  it('keeps direct rates on inverse failure and ignores malformed rows', async () => {
    mockedFetch
      .mockResolvedValueOnce(
        jsonResponse([
          { ...yen, rate: -1 },
          { ...yen, quote: 'EUR', rate: 0.91 },
        ]),
      )
      .mockRejectedValueOnce(new Error('offline'));
    await ensure({ pairs: [day, { ...day, quoteCurrency: 'EUR' }] });
    expect(await resolve(day.date)).toMatchObject({ rate: '0.91' });
    expect(await resolve(day.date, 'JPY')).toEqual({ status: 'unavailable' });
  });

  it('limits each batch to 365 calendar dates and continues after failures', async () => {
    mockedFetch
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(jsonResponse({}, 503))
      .mockResolvedValueOnce(jsonResponse([yen]));
    await ensure({
      pairs: ['2014-01-01', '2014-12-31', '2015-01-01', day.date].map(date => ({
        ...day,
        date,
      })),
    });
    expect(mockedFetch.mock.calls.map(([url]) => url)).toEqual([
      endpoint + 'JPY&from=2014-01-01&to=2014-12-31',
      endpoint + 'JPY&from=2015-01-01&to=2015-01-01',
      endpoint + 'JPY&from=2016-12-30&to=2016-12-30',
    ]);
    expect(await resolve(day.date, 'JPY')).toMatchObject({ rate: '117.2' });
  });
});

describe('budget currency lock', () => {
  const save = (value: string) =>
    handlers['preferences/save']({
      id: 'defaultCurrencyCode',
      value,
    });

  it('allows changes until foreign data exists', async () => {
    await save('CAD');
    await save('USD');
    await insertRate('manual', '2016-12-31', '0.95');
    await expect(save('CAD')).rejects.toThrow('budget-currency-locked');
    await save('USD');
    await handlers['exchange-rates/delete']({ id: 'manual:USD:EUR:20161231' });
    await save('CAD');
  });

  it('locks while a foreign account exists', async () => {
    await db.insertAccount({ id: 'eur', name: 'Euro' });
    await db.update('accounts', {
      id: 'eur',
      currency: 'EUR',
      currency_precision: 2,
    });
    await setPref('flags.multicurrency', 'false');
    await expect(save('CAD')).rejects.toThrow('budget-currency-locked');
    await expect(save('')).rejects.toThrow('budget-currency-locked');
    await db.delete_('accounts', 'eur');
    await save('CAD');
  });

  it('locks while a foreign category exists', async () => {
    await db.insertCategoryGroup({ id: 'usual', name: 'Usual' });
    await db.insertCategory({
      id: 'eur',
      name: 'Euro',
      cat_group: 'usual',
      currency: 'EUR',
      currency_precision: 2,
    });
    await expect(save('CAD')).rejects.toThrow('budget-currency-locked');
  });
});

describe('account currency', () => {
  it('reads recorded precision including zero and rejects missing precision', async () => {
    await db.insertAccount({ id: 'home', name: 'Checking' });
    await db.insertAccount({
      id: 'yen',
      name: 'Yen',
      currency: 'JPY',
      currency_precision: 0,
    });

    expect(getAccountCurrencySync('home')).toEqual({
      currencyCode: 'USD',
      precision: 2,
      foreign: false,
    });
    expect(getAccountCurrencySync('yen')).toEqual({
      currencyCode: 'JPY',
      precision: 0,
      foreign: true,
    });

    await db.update('accounts', { id: 'yen', currency_precision: null });
    expect(() => getAccountCurrencySync('yen')).toThrow(
      'no recorded currency precision',
    );
  });

  it('validates requested account currencies', async () => {
    expect(resolveAccountCurrencyInput('USD')).toBeNull();
    expect(resolveAccountCurrencyInput('JPY')).toEqual({
      currency: 'JPY',
      precision: 0,
    });
    expect(() => resolveAccountCurrencyInput('XYZ')).toThrow(
      'currency-unsupported',
    );
    await setPref('flags.multicurrency', 'false');
    expect(() => resolveAccountCurrencyInput('EUR')).toThrow(
      'multicurrency-unavailable',
    );
  });
});
