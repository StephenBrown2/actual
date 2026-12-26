import { fetch } from '#platform/server/fetch';
import { createApp } from '#server/app';
import * as db from '#server/db';
import { mutator, runMutator } from '#server/mutators';
import { getPrefs } from '#server/prefs';
import { batchMessages } from '#server/sync';
import { undoable } from '#server/undo';
import {
  getDefaultCurrencyCodeSync,
  isMulticurrencyAvailable,
} from '#server/util/currency';
import { getCurrency } from '#shared/currencies';
import {
  invertRate,
  normalizeFrankfurterServerUrl,
  parseRate,
} from '#shared/fx';
import {
  addDays,
  currentDay,
  isValidYearMonthDay,
  subDays,
} from '#shared/months';
import type {
  ExchangeRateEntity,
  ExchangeRateKind,
  ExchangeRateResolution,
} from '#types/models';

type Pair = { quoteCurrency: string; date: string };
type Write = (func: () => Promise<void>) => Promise<void>;

export type ExchangeRatesHandlers = {
  'exchange-rates/list': typeof listRates;
  'exchange-rates/save': typeof saveRate;
  'exchange-rates/delete': typeof deleteRate;
  'exchange-rates/resolve': typeof resolveRate;
  'exchange-rates/ensure': typeof ensureRates;
};

export const app = createApp<ExchangeRatesHandlers>();
app.method('exchange-rates/list', listRates);
app.method('exchange-rates/save', mutator(undoable(saveRate)));
app.method('exchange-rates/delete', mutator(undoable(deleteRate)));
app.method('exchange-rates/resolve', resolveRate);
app.method('exchange-rates/ensure', ensureRates);

async function writeRate(
  kind: ExchangeRateKind,
  base: string,
  pair: Pair,
  rate: string,
) {
  const date = db.toDateRepr(pair.date);
  const id = `${kind}:${base}:${pair.quoteCurrency}:${date}`;
  await db.insert('exchange_rates', {
    id,
    base_currency: base,
    quote_currency: pair.quoteCurrency,
    date,
    rate,
    kind,
    tombstone: 0,
  } satisfies db.DbExchangeRate);
  return id;
}

async function listRates(): Promise<ExchangeRateEntity[]> {
  const rows = await db.all<db.DbExchangeRate>(
    `SELECT id, base_currency, quote_currency, date, rate, kind FROM exchange_rates
     WHERE tombstone = 0 AND date IS NOT NULL AND rate IS NOT NULL
       AND base_currency IS NOT NULL AND quote_currency IS NOT NULL AND kind IS NOT NULL
     ORDER BY date DESC, quote_currency, kind`,
  );
  return rows.map(row => ({ ...row, date: db.fromDateRepr(row.date) }));
}

async function saveRate(pair: Pair & { rate: string }) {
  if (!isMulticurrencyAvailable()) throw new Error('multicurrency-unavailable');
  const base = getDefaultCurrencyCodeSync();
  if (!getCurrency(pair.quoteCurrency).code || pair.quoteCurrency === base) {
    throw new Error('currency-unsupported');
  }
  if (!isValidYearMonthDay(pair.date)) throw new Error('date-invalid');
  return writeRate('manual', base, pair, parseRate(pair.rate));
}

async function deleteRate({ id }: { id: string }) {
  await db.delete_('exchange_rates', id);
}

export function resolveRateSync({
  quoteCurrency,
  date,
}: Pair): ExchangeRateResolution {
  if (!isValidYearMonthDay(date)) throw new Error('date-invalid');
  const target = db.toDateRepr(date);
  const row = db.firstSync<db.DbExchangeRate>(
    db.cache(`SELECT rate, kind, date FROM exchange_rates
     WHERE tombstone = 0 AND quote_currency = ?
       AND base_currency = (SELECT value FROM preferences WHERE id = 'defaultCurrencyCode')
       AND date BETWEEN ? AND ? AND rate IS NOT NULL
       AND (kind = 'fetched' OR (kind = 'manual' AND date = ?))
     ORDER BY date DESC, kind = 'manual' LIMIT 1`),
    [quoteCurrency, db.toDateRepr(subDays(date, 7)), target, target],
  );
  if (!row) return { status: 'unavailable' };
  return {
    status: 'resolved',
    rate: row.rate,
    kind: row.kind,
    date: db.fromDateRepr(row.date),
    fallback: row.date !== target,
  };
}

export async function resolveRate(pair: Pair) {
  return resolveRateSync(pair);
}

type FrankfurterRate = {
  base: string;
  quote: string;
  date: string;
  rate: number;
};

async function fetchRates(
  server: string,
  base: string,
  quotes: string[],
  from: string,
  to: string,
): Promise<FrankfurterRate[]> {
  const url = `${server}/v2/rates?base=${base}&quotes=${quotes.join(',')}&from=${from}&to=${to}`;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!response.ok) return [];
    const rows: FrankfurterRate[] = await response.json();
    return rows.filter(
      row =>
        row?.base === base &&
        quotes.includes(row.quote) &&
        isValidYearMonthDay(row.date) &&
        Number.isFinite(row.rate) &&
        row.rate > 0,
    );
  } catch {
    return [];
  }
}

function keyOf(pair: Pair) {
  return `${pair.quoteCurrency}:${pair.date}`;
}

async function fetchBatch(
  server: string,
  base: string,
  pairs: Pair[],
  write: Write,
): Promise<{ fetched: Pair[]; failed: Pair[] }> {
  const from = pairs[0].date;
  const to = pairs[pairs.length - 1].date;
  const quotes = [...new Set(pairs.map(p => p.quoteCurrency))];
  const fetched = await fetchRates(server, base, quotes, from, to);

  // Match each requested pair to the latest observation within the 7-day
  // fallback window so weekend/holiday queries store the actual observation
  // date instead of dropping it and refetching on every run.
  const selected = new Map<string, FrankfurterRate>();
  const matched: Pair[] = [];
  const failed: Pair[] = [];
  for (const pair of pairs) {
    const earliest = subDays(pair.date, 7);
    let best: FrankfurterRate | undefined;
    for (const row of fetched) {
      if (
        row.quote === pair.quoteCurrency &&
        row.date >= earliest &&
        row.date <= pair.date &&
        (!best || row.date > best.date)
      ) {
        best = row;
      }
    }
    if (best) {
      selected.set(`${best.quote}:${best.date}`, best);
      matched.push(pair);
    } else {
      failed.push(pair);
    }
  }
  if (selected.size === 0) return { fetched: [], failed };

  // Frankfurter can round small quotes to five significant digits.
  // Prefer the same day's reciprocal when available.
  const inverses = new Map<string, number>();
  const smallRows = [...selected.values()].filter(r => r.rate < 1);
  if (smallRows.length > 0) {
    const invFrom = smallRows.reduce(
      (min, r) => (r.date < min ? r.date : min),
      smallRows[0].date,
    );
    const invTo = smallRows.reduce(
      (max, r) => (r.date > max ? r.date : max),
      smallRows[0].date,
    );
    for (const quote of new Set(smallRows.map(r => r.quote))) {
      for (const row of await fetchRates(
        server,
        quote,
        [base],
        invFrom,
        invTo,
      )) {
        inverses.set(`${quote}:${row.date}`, row.rate);
      }
    }
  }

  await write(() =>
    batchMessages(async () => {
      for (const [key, row] of selected) {
        const inverse = row.rate < 1 && inverses.get(key);
        const rate = inverse
          ? invertRate(String(inverse))
          : parseRate(row.rate);
        await writeRate(
          'fetched',
          base,
          { quoteCurrency: row.quote, date: row.date },
          rate,
        );
      }
    }),
  );
  return { fetched: matched, failed };
}

// A caller already inside a mutator passes its own `write`, since waiting for
// another mutator there would never finish.
export async function ensureRates(
  {
    pairs,
    force = false,
  }: {
    pairs: Pair[];
    force?: boolean;
  },
  write: Write = runMutator,
): Promise<{ fetched: Pair[]; failed: Pair[] }> {
  if (!isMulticurrencyAvailable()) return { fetched: [], failed: [] };
  const { frankfurterDisabled, frankfurterServerUrl } = getPrefs() ?? {};
  if (frankfurterDisabled) return { fetched: [], failed: [] };
  const base = getDefaultCurrencyCodeSync();
  const today = currentDay();
  const unique = new Map(
    pairs
      .map(p => (p.date > today ? { ...p, date: today } : p))
      .map(p => [keyOf(p), p]),
  );
  const missing = [...unique.values()]
    .filter(
      pair =>
        pair.quoteCurrency !== base &&
        getCurrency(pair.quoteCurrency).code &&
        isValidYearMonthDay(pair.date) &&
        (force || resolveRateSync(pair).status === 'unavailable'),
    )
    .sort((a, b) => a.date.localeCompare(b.date));

  let server: string;
  try {
    server =
      normalizeFrankfurterServerUrl(frankfurterServerUrl ?? '') ||
      'https://api.frankfurter.dev';
  } catch {
    return { fetched: [], failed: missing };
  }

  const fetched: Pair[] = [];
  const failed: Pair[] = [];
  for (let start = 0; start < missing.length;) {
    const through = addDays(missing[start].date, 364);
    let end = start + 1;
    while (end < missing.length && missing[end].date <= through) end++;
    const batch = await fetchBatch(
      server,
      base,
      missing.slice(start, end),
      write,
    );
    fetched.push(...batch.fetched);
    failed.push(...batch.failed);
    start = end;
  }
  return { fetched, failed };
}
