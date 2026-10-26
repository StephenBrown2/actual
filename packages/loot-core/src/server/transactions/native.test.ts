import * as asyncStorage from '#platform/server/asyncStorage';
import * as transport from '#platform/server/fetch';
import { reconcileTransactions } from '#server/accounts/sync';
import { createScheduleList } from '#server/budget/schedule-template';
import * as db from '#server/db';
import { loadMappings } from '#server/db/mappings';
import { handlers } from '#server/main';
import { runHandler } from '#server/mutators';
import * as server from '#server/post';
import { loadPrefs } from '#server/prefs';
import { createSchedule, app as schedules } from '#server/schedules/app';
import { rateRatio } from '#shared/fx';
import { currentDay } from '#shared/months';
import { MAX_SAFE_NUMBER } from '#shared/util';

import { allocateSplitBases } from './native';
import { insertRule, loadRules, runRules } from './transaction-rules';

const batch = handlers['transactions-batch-update'];
const date = '2016-12-31';

function account(
  currency?: string,
  balance?: number,
  startingBalanceBase?: number,
) {
  return handlers['account-create']({
    name: currency ?? 'Checking',
    currency,
    balance,
    startingBalanceBase,
  });
}

async function payee(id: string) {
  const row = await db.first<db.DbPayee>(
    'SELECT id FROM payees WHERE transfer_acct = ?',
    [id],
  );
  if (!row) throw new Error('Missing transfer payee');
  return row.id;
}

function save(quoteCurrency = 'EUR', rate = '0.8', day = date) {
  return handlers['exchange-rates/save']({ quoteCurrency, date: day, rate });
}

beforeEach(async () => {
  await global.emptyDatabase()();
  await loadPrefs();
  await loadMappings();
  await loadRules();
  await db.update('preferences', { id: 'defaultCurrencyCode', value: 'USD' });
  await db.update('preferences', { id: 'flags.currency', value: 'true' });
  await db.update('preferences', { id: 'flags.multicurrency', value: 'true' });
});

describe('opening balances', () => {
  it.each([
    ['JPY', 0, '150', 150, 150, 100],
    ['EUR', 2, '0.8', -1.01, -101, -126],
    ['KWD', 3, '0.3', 1.234, 1234, 411],
    ['BTC', 8, '0.00001', 0.00123456, 123456, 12346],
  ] as const)(
    'books %s with the recorded precision',
    async (code, precision, rate, balance, native, base) => {
      await save(code, rate, currentDay());
      const id = await account(code, balance);
      expect(await db.getAccount(id)).toMatchObject({
        currency: code,
        currency_precision: precision,
      });
      expect(await db.getTransactions(id)).toMatchObject([
        { amount: base, native_amount: native, starting_balance_flag: true },
      ]);
    },
  );

  it('fails before creating the account or payee and accepts an explicit base', async () => {
    await expect(account('EUR', 1)).rejects.toThrow('rate-unavailable');
    expect(await db.getAccounts()).toHaveLength(0);
    expect(await db.getPayeeByName('Starting Balance')).toBeFalsy();
    const id = await account('EUR', 1, 121);
    expect(await db.getTransactions(id)).toMatchObject([
      { amount: 121, native_amount: 100 },
    ]);
  });

  it('keeps API integer balances in minor units and prevents currency edits', async () => {
    await save('JPY', '150', currentDay());
    const id = await handlers['api/account-create']({
      account: { name: 'Yen', currency: 'JPY' },
      initialBalance: 150,
    });
    await handlers['api/account-update']({
      id,
      fields: { name: 'Cash', currency: 'EUR', currency_precision: 2 },
    });
    expect(await handlers['api/accounts-get']()).toMatchObject([
      { id, name: 'Cash', currency: 'JPY', currency_precision: 0 },
    ]);
    expect(await db.getTransactions(id)).toMatchObject([
      { amount: 100, native_amount: 150 },
    ]);
  });
});

describe('frozen amounts', () => {
  it('converts native edits, freezes dates and notes, and accepts explicit bases', async () => {
    const eur = await account('EUR');
    await save();
    const id = 'purchase';
    await batch({ added: [{ id, account: eur, date, native_amount: -102 }] });
    expect(await db.getTransaction(id)).toMatchObject({
      amount: -128,
      native_amount: -102,
    });
    await save('EUR', '0.5');
    await batch({ updated: [{ id, date: '2016-12-15', notes: 'Coffee' }] });
    expect(await db.getTransaction(id)).toMatchObject({
      amount: -128,
      native_amount: -102,
      notes: 'Coffee',
    });
    await batch({ updated: [{ id, amount: -140 }] });
    expect(await db.getTransaction(id)).toMatchObject({
      amount: -140,
      native_amount: -102,
    });
    await batch({ updated: [{ id, date, native_amount: -120 }] });
    expect(await db.getTransaction(id)).toMatchObject({
      amount: -240,
      native_amount: -120,
    });
    await handlers.undo();
    expect(await db.getTransaction(id)).toMatchObject({
      amount: -140,
      native_amount: -102,
    });
  });

  it('validates pairs and rejects domestic native amounts', async () => {
    const eur = await account('EUR');
    const home = await account();
    const row = { id: 'row', date, account: eur };
    await expect(batch({ added: [row] })).rejects.toThrow(
      'native-amount-required',
    );
    await expect(
      batch({ added: [{ ...row, account: home, native_amount: 1 }] }),
    ).rejects.toThrow('foreign-amount-on-domestic');
  });

  it('keeps the base amount and converts the rest when moved to another currency', async () => {
    const eur = await account('EUR');
    const jpy = await account('JPY');
    const home = await account();
    await save('JPY', '150');
    await batch({
      added: [
        { id: 'row', date, account: eur, native_amount: 5, amount: 10 },
        { id: 'split', date, account: home, amount: -100, is_parent: true },
        ...[-33, -67].map((amount, i) => ({
          id: 'child' + i,
          date,
          account: home,
          amount,
          is_child: true,
          parent_id: 'split',
        })),
      ],
    });
    await expect(
      batch({ updated: [{ id: 'row', account: jpy, date: '2016-01-01' }] }),
    ).rejects.toThrow('rate-unavailable');
    await batch({ updated: [{ id: 'row', account: jpy }] });
    expect(await db.getTransaction('row')).toMatchObject({
      account: jpy,
      amount: 10,
      native_amount: 15,
    });
    await batch({ updated: [{ id: 'row', account: home }] });
    expect(await db.getTransaction('row')).toMatchObject({
      account: home,
      amount: 10,
      native_amount: null,
    });

    await expect(
      batch({ updated: [{ id: 'child0', account: jpy }] }),
    ).rejects.toThrow('foreign-move-unsupported');
    await batch({ updated: [{ id: 'split', account: jpy }] });
    const byId = (a: { id: string }, b: { id: string }) =>
      a.id.localeCompare(b.id);
    expect((await db.getTransactions(jpy)).sort(byId)).toMatchObject([
      { id: 'child0', amount: -33, native_amount: -50 },
      { id: 'child1', amount: -67, native_amount: -100 },
      { id: 'split', amount: -100, native_amount: -150 },
    ]);
    await batch({ updated: [{ id: 'split', account: home }] });
    expect((await db.getTransactions(home)).sort(byId)).toMatchObject([
      { id: 'child0', amount: -33, native_amount: null },
      { id: 'child1', amount: -67, native_amount: null },
      { id: 'row' },
      { id: 'split', amount: -100, native_amount: null },
    ]);
  });

  it('keeps both sides of a transfer when either moves to another currency', async () => {
    const eur = await account('EUR');
    const jpy = await account('JPY');
    const home = await account();
    await save('JPY', '150');
    await batch({
      added: [
        {
          id: 'out',
          date,
          account: home,
          payee: await payee(eur),
          amount: -110,
          transfer_native_amount: 100,
        },
      ],
    });
    await batch({ updated: [{ id: 'out', account: jpy }] });
    expect(await db.getTransactions(jpy)).toMatchObject([
      { amount: -110, native_amount: -165 },
    ]);
    expect(await db.getTransactions(eur)).toMatchObject([
      { amount: 110, native_amount: 100, payee: await payee(jpy) },
    ]);
    await batch({ updated: [{ id: 'out', payee: await payee(home) }] });
    expect(await db.getTransactions(home)).toMatchObject([
      { amount: 110, native_amount: null },
    ]);
    expect(await db.getTransactions(eur)).toHaveLength(0);
  });

  it('evaluates rule conditions and amount actions in native units', async () => {
    const eur = await account('EUR');
    await insertRule({
      stage: null,
      conditionsOp: 'and',
      conditions: [{ field: 'amount', op: 'is', value: 50 }],
      actions: [{ op: 'set', field: 'amount', value: 60 }],
    });
    await loadRules();
    const result = await runRules({
      account: eur,
      date,
      amount: 100,
      native_amount: 50,
    });
    expect(result.native_amount).toBe(60);
    expect(result.amount).toBeUndefined();
  });
});

describe('splits', () => {
  it('assigns equal remainders by id and updates a transfer sibling when the parent changes', async () => {
    const eur = await account('EUR');
    const home = await account();
    const row = { date, account: eur };
    const child = {
      ...row,
      is_child: true,
      parent_id: 'parent',
      native_amount: 1,
    };
    await batch({
      added: [
        { ...row, id: 'parent', is_parent: true, native_amount: 3, amount: 4 },
        { ...child, id: 'c' },
        { ...child, id: 'b', payee: await payee(home) },
        { ...child, id: 'a' },
      ],
    });
    expect(await db.getTransaction('a')).toMatchObject({ amount: 2 });
    expect(await db.getTransactions(home)).toMatchObject([{ amount: -1 }]);
    await batch({ updated: [{ id: 'parent', amount: 5 }] });
    expect(await db.getTransaction('b')).toMatchObject({
      amount: 2,
      native_amount: 1,
    });
    expect(await db.getTransactions(home)).toMatchObject([{ amount: -2 }]);
    await batch({ deleted: [{ id: (await db.getTransactions(home))[0].id }] });
    expect(await db.getTransaction('b')).toMatchObject({
      amount: 2,
      transfer_id: null,
      payee: null,
    });
  });

  it('conserves mixed signs and large products without floating point arithmetic', () => {
    const children = [
      { id: 'a', native_amount: -5 },
      { id: 'b', native_amount: 2 },
    ];
    expect(allocateSplitBases(-10, children)).toEqual([-17, 7]);
    expect(
      allocateSplitBases(MAX_SAFE_NUMBER, [
        { id: 'a', native_amount: MAX_SAFE_NUMBER - 1 },
        { id: 'b', native_amount: 1 },
      ]),
    ).toEqual([MAX_SAFE_NUMBER - 1, 1]);

    // Zero-net split with rounding leftover (+2, -1, -1 at 0.8 -> 3, -1, -1 -> adjusted to 2, -1, -1)
    expect(
      allocateSplitBases(
        0,
        [
          { id: 'a', native_amount: 2 },
          { id: 'b', native_amount: -1 },
          { id: 'c', native_amount: -1 },
        ],
        () => rateRatio('0.8', 2, 2),
      ),
    ).toEqual([2, -1, -1]);

    // Mixed-sign nonzero split (+1000, -999 at 0.8 -> 1250, -1249, not 1000, -999)
    expect(
      allocateSplitBases(
        1,
        [
          { id: 'a', native_amount: 1000 },
          { id: 'b', native_amount: -999 },
        ],
        () => rateRatio('0.8', 2, 2),
      ),
    ).toEqual([1250, -1249]);
  });

  it('converts a zero-net split and checks explicit zero-net pairs', async () => {
    const eur = await account('EUR');
    await save();
    const row = { date, account: eur };
    const child = { ...row, is_child: true, parent_id: 'parent' };
    await batch({
      added: [
        { ...row, id: 'parent', is_parent: true, native_amount: 0 },
        { ...child, id: 'a', native_amount: 2 },
        { ...child, id: 'b', native_amount: -2 },
      ],
    });
    expect(await db.getTransaction('a')).toMatchObject({ amount: 3 });
    expect(await db.getTransaction('b')).toMatchObject({ amount: -3 });
    await expect(batch({ updated: [{ id: 'a', amount: 4 }] })).rejects.toThrow(
      'split-amount-mismatch',
    );
  });

  it('preserves frozen split bases across metadata edits and child reallocations after a rate change', async () => {
    const eur = await account('EUR');
    await save('EUR', '1');
    const row = { date, account: eur };
    const child = { ...row, is_child: true, parent_id: 'parent' };
    await batch({
      added: [
        { ...row, id: 'parent', is_parent: true, native_amount: 10000 },
        { ...child, id: 'a', native_amount: 5000 },
        { ...child, id: 'b', native_amount: 5000 },
      ],
    });
    expect(await db.getTransaction('parent')).toMatchObject({ amount: 10000 });
    expect(await db.getTransaction('a')).toMatchObject({ amount: 5000 });
    expect(await db.getTransaction('b')).toMatchObject({ amount: 5000 });

    // Rate changes after posting; metadata-only edit must not revalue or require a rate.
    await save('EUR', '0.8');
    await batch({ updated: [{ id: 'parent', notes: 'Updated note' }] });
    expect(await db.getTransaction('parent')).toMatchObject({ amount: 10000 });
    expect(await db.getTransaction('a')).toMatchObject({ amount: 5000 });
    expect(await db.getTransaction('b')).toMatchObject({ amount: 5000 });

    // Reallocating native split shares under the frozen parent keeps parent base conserved.
    await batch({
      updated: [
        { id: 'a', native_amount: 6000 },
        { id: 'b', native_amount: 4000 },
      ],
    });
    expect(await db.getTransaction('parent')).toMatchObject({ amount: 10000 });
    expect(await db.getTransaction('a')).toMatchObject({ amount: 6000 });
    expect(await db.getTransaction('b')).toMatchObject({ amount: 4000 });

    // Also works on a date edit with no rate cached for the new date.
    await batch({
      updated: [
        { id: 'parent', date: '2016-12-20' },
        { id: 'a', date: '2016-12-20' },
        { id: 'b', date: '2016-12-20' },
      ],
    });
    expect(await db.getTransaction('a')).toMatchObject({ amount: 6000 });
    expect(await db.getTransaction('b')).toMatchObject({ amount: 4000 });
  });
});

describe('exchange transfers', () => {
  it('mirrors same-currency transfers, edits and undo without a rate', async () => {
    const a = await account('EUR');
    const b = await account('EUR');
    await batch({
      added: [
        {
          id: 'out',
          account: a,
          payee: await payee(b),
          date,
          amount: -125,
          native_amount: -100,
        },
      ],
    });
    expect(await db.getTransactions(b)).toMatchObject([
      { amount: 125, native_amount: 100, transfer_id: 'out' },
    ]);
    await batch({
      updated: [{ id: 'out', amount: -150, native_amount: -120 }],
    });
    expect(await db.getTransactions(b)).toMatchObject([
      { amount: 150, native_amount: 120 },
    ]);
    await handlers.undo();
    expect(await db.getTransactions(b)).toMatchObject([
      { amount: 125, native_amount: 100 },
    ]);
    await handlers.undo();
    expect(await db.getTransactions(a)).toHaveLength(0);
    expect(await db.getTransactions(b)).toHaveLength(0);
  });

  it('keeps the domestic base and preserves the other native amount on edits', async () => {
    const home = await account();
    const eur = await account('EUR');
    await save();
    await batch({
      added: [
        {
          id: 'out',
          account: home,
          payee: await payee(eur),
          date,
          amount: -100,
        },
      ],
    });
    const { transfer_id: id } = await db.getTransaction('out');
    expect(await db.getTransaction(id)).toMatchObject({
      amount: 100,
      native_amount: 80,
    });
    await batch({ updated: [{ id: 'out', amount: -120 }] });
    expect(await db.getTransaction(id)).toMatchObject({
      amount: 120,
      native_amount: 80,
    });
    await batch({ updated: [{ id, native_amount: 87, date: '2015-01-01' }] });
    expect(await db.getTransaction('out')).toMatchObject({
      amount: -120,
      native_amount: null,
    });
    expect(await db.getTransaction(id)).toMatchObject({
      amount: 120,
      native_amount: 87,
    });
    expect(await handlers['account-balance']({ id: eur, cutoff: date })).toBe(
      87,
    );
  });

  it('converts foreign to foreign once per currency and allows an explicit destination', async () => {
    const eur = await account('EUR');
    const yen = await account('JPY');
    const row = {
      account: eur,
      payee: await payee(yen),
      date,
      native_amount: -80,
    };
    await save();
    await expect(batch({ added: [row] })).rejects.toThrow('rate-unavailable');
    expect(await db.getTransactions(eur)).toHaveLength(0);
    expect(await db.getTransactions(yen)).toHaveLength(0);
    await batch({
      added: [{ ...row, id: 'out', transfer_native_amount: 155 }],
    });
    expect(await db.getTransactions(yen)).toMatchObject([
      { amount: 100, native_amount: 155 },
    ]);
    await save('JPY', '150');
    await batch({ updated: [{ id: 'out', native_amount: -160 }] });
    expect(await db.getTransactions(yen)).toMatchObject([
      { amount: 200, native_amount: 155 },
    ]);
    await batch({ added: [{ ...row, id: 'second' }] });
    const { transfer_id } = await db.getTransaction('second');
    expect(await db.getTransaction(transfer_id)).toMatchObject({
      amount: 100,
      native_amount: 150,
    });
    await batch({ updated: [{ id: 'second', payee: null }] });
    expect(await db.getTransaction(transfer_id)).toBeFalsy();
  });

  it('requires linked foreign transfers to be zero-sum in budget currency and same-currency native units', async () => {
    const eur = await account('EUR');
    const gbp = await account('GBP');
    const eur2 = await account('EUR');
    const eurPayee = await payee(eur);
    const gbpPayee = await payee(gbp);
    const eur2Payee = await payee(eur2);

    await batch({
      added: [
        {
          id: 'eur-leg',
          account: eur,
          date,
          native_amount: -10000,
          amount: -11000,
        },
        {
          id: 'gbp-mismatch',
          account: gbp,
          date,
          native_amount: 8500,
          amount: 10800,
        },
        {
          id: 'gbp-match',
          account: gbp,
          date,
          native_amount: 8500,
          amount: 11000,
        },
        {
          id: 'eur2-mismatch',
          account: eur2,
          date,
          native_amount: 9500,
          amount: 11000,
        },
      ],
    });

    await expect(
      batch({
        runTransfers: false,
        updated: [
          { id: 'eur-leg', payee: gbpPayee, transfer_id: 'gbp-mismatch' },
          { id: 'gbp-mismatch', payee: eurPayee, transfer_id: 'eur-leg' },
        ],
      }),
    ).rejects.toThrow('transfer-amount-mismatch');

    await expect(
      batch({
        runTransfers: false,
        updated: [
          { id: 'eur-leg', payee: eur2Payee, transfer_id: 'eur2-mismatch' },
          { id: 'eur2-mismatch', payee: eurPayee, transfer_id: 'eur-leg' },
        ],
      }),
    ).rejects.toThrow('transfer-native-mismatch');

    await batch({
      runTransfers: false,
      updated: [
        { id: 'eur-leg', payee: gbpPayee, transfer_id: 'gbp-match' },
        { id: 'gbp-match', payee: eurPayee, transfer_id: 'eur-leg' },
      ],
    });
    expect(await db.getTransaction('eur-leg')).toMatchObject({
      amount: -11000,
      native_amount: -10000,
      transfer_id: 'gbp-match',
    });
    expect(await db.getTransaction('gbp-match')).toMatchObject({
      amount: 11000,
      native_amount: 8500,
      transfer_id: 'eur-leg',
    });
  });
});

describe('imports and unsupported workflows', () => {
  it('matches native units and preserves the original pair when importing a new date', async () => {
    const eur = await account('EUR');
    await save();
    await reconcileTransactions(eur, [{ date, amount: 80 }]);
    const result = await reconcileTransactions(
      eur,
      [{ date: '2017-01-01', amount: 80, notes: 'Merged' }],
      { updateDates: true },
    );
    expect(result.added).toEqual([]);
    expect(await db.getTransactions(eur)).toMatchObject([
      { date: '2017-01-01', amount: 100, native_amount: 80, notes: 'Merged' },
    ]);
  });

  it('settles direct API writes and leaves no payees on failure', async () => {
    const accountId = await account('EUR');
    const transactions = [{ date, amount: 80, payee_name: 'Coffee' }];
    const add = () =>
      handlers['api/transactions-add']({
        accountId,
        transactions,
        runTransfers: false,
      });
    await expect(add()).rejects.toThrow('rate-unavailable');
    await expect(
      reconcileTransactions(accountId, transactions),
    ).rejects.toThrow('rate-unavailable');
    expect(await db.getPayeeByName('Coffee')).toBeFalsy();
    await save();
    await add();
    expect(await handlers['api/transactions-get']({ accountId })).toMatchObject(
      [{ amount: 100, native_amount: 80 }],
    );
  });

  it('links and syncs a bank account in its own currency', async () => {
    await save('JPY', '150', currentDay());
    vi.mocked(asyncStorage.getItem).mockResolvedValue('token');
    vi.spyOn(server, 'post').mockResolvedValue({
      startingBalance: 150000,
      transactions: {
        all: [
          {
            booked: true,
            date: currentDay(),
            payeeName: 'Ramen',
            transactionId: 't1',
            transactionAmount: { amount: '-300', currency: 'JPY' },
          },
        ],
      },
    });
    onTestFinished(() => vi.mocked(server.post).mockRestore());
    const externalAccount = {
      account_id: 'remote',
      name: 'Yen',
      orgId: 'bank',
      balance: 1500,
      currency: 'JPY',
    };
    await runHandler(handlers['simplefin-accounts-link'], { externalAccount });

    const [linked] = await db.getAccounts();
    expect(linked).toMatchObject({ currency: 'JPY', currency_precision: 0 });
    const rows = await db.getTransactions(linked.id);
    expect(
      rows
        .map(row => [row.native_amount, row.amount])
        .sort(([a], [b]) => Number(a) - Number(b)),
    ).toEqual([
      [-300, -200],
      [1800, 1200],
    ]);

    await expect(
      handlers['simplefin-accounts-link']({
        externalAccount: { ...externalAccount, currency: 'EUR' },
        upgradingId: linked.id,
      }),
    ).rejects.toThrow('bank-account-currency-mismatch');
  });

  it('posts schedules in the account currency at the rate fetched for that day', async () => {
    const eur = await account('EUR');
    schedules.startServices();
    onTestFinished(() => schedules.stopServices());
    const id = await createSchedule({
      conditions: [
        { field: 'account', op: 'is', value: eur },
        { field: 'amount', op: 'is', value: 20 },
        { field: 'date', op: 'is', value: date },
      ],
    });
    const fetch = vi.spyOn(transport, 'fetch').mockRejectedValue(new Error());
    onTestFinished(() => fetch.mockRestore());
    await expect(handlers['schedule/post-transaction']({ id })).rejects.toThrow(
      'rate-unavailable',
    );

    fetch.mockImplementation(async () =>
      Response.json([{ base: 'USD', quote: 'EUR', date, rate: 0.8 }]),
    );
    await runHandler(handlers['schedule/post-transaction'], { id });
    expect(await db.getTransactions(eur)).toMatchObject([
      { date, amount: 25, native_amount: 20, schedule: id },
    ]);

    const targetIn = async (currency?: string) => {
      const { t } = await createScheduleList(
        [
          {
            type: 'schedule',
            directive: 'template',
            priority: 1,
            scheduleId: id,
          },
        ],
        '2016-12',
        { id: 'cat', name: 'Rent', group: 'group', currency },
      );
      return t[0].target;
    };
    expect(await targetIn()).toBe(-25);
    expect(await targetIn('EUR')).toBe(-20);
  });

  it('converts split-rule children on foreign rows', async () => {
    const eur = await account('EUR');
    await save('EUR', '0.8');

    await insertRule({
      stage: null,
      conditionsOp: 'and',
      conditions: [{ field: 'notes', op: 'is', value: 'split-me' }],
      actions: [
        {
          op: 'set-split-amount',
          value: -200,
          options: { splitIndex: 1, method: 'fixed-amount' },
        },
        {
          op: 'set-split-amount',
          value: null,
          options: { splitIndex: 2, method: 'remainder' },
        },
      ],
    });
    await loadRules();
    const ruled = await runRules({
      id: 'r1',
      account: eur,
      date,
      notes: 'split-me',
      amount: -1000,
      native_amount: -800,
    });
    expect(ruled.subtransactions).toEqual([
      expect.objectContaining({ native_amount: -200 }),
      expect.objectContaining({ native_amount: -600 }),
    ]);
    expect(ruled.subtransactions?.every(s => s.amount === undefined)).toBe(
      true,
    );
  });
});
