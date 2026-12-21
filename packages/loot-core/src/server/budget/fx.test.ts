import { vi } from 'vitest';

import * as serverFetch from '#platform/server/fetch';
import { app as accountsApp } from '#server/accounts/app';
import * as budget from '#server/budget/base';
import { computeMonthlyFx, ensureBudgetFxRates } from '#server/budget/fx';
import * as db from '#server/db';
import { app as exchangeRatesApp } from '#server/exchange-rates/app';
import * as prefs from '#server/prefs';
import * as sheet from '#server/sheet';
import { batchMessages } from '#server/sync';
import { batchUpdateTransactions } from '#server/transactions';
import * as monthUtils from '#shared/months';

beforeEach(global.emptyDatabase());

async function enableMulticurrency(base = 'USD') {
  await prefs.loadPrefs();
  await db.update('preferences', { id: 'flags.currency', value: 'true' });
  await db.update('preferences', { id: 'flags.multicurrency', value: 'true' });
  await db.update('preferences', { id: 'defaultCurrencyCode', value: base });
}

async function createAccount(args: {
  name: string;
  currency?: string;
  offBudget?: boolean;
}) {
  return accountsApp.handlers['account-create'](args);
}

async function saveRate(quoteCurrency: string, date: string, rate: string) {
  await exchangeRatesApp.handlers['exchange-rates/save']({
    quoteCurrency,
    date,
    rate,
  });
}

async function seedBudget(months: string[]) {
  await sheet.loadSpreadsheet(db);
  await db.insertCategoryGroup({
    id: 'income-group',
    name: 'Income',
    is_income: 1,
  });
  await db.insertCategory({
    id: 'income',
    name: 'Income',
    cat_group: 'income-group',
    is_income: 1,
  });
  await db.insertCategoryGroup({
    id: 'expense-group',
    name: 'Expenses',
    is_income: 0,
  });
  await db.insertCategory({
    id: 'food',
    name: 'Food',
    cat_group: 'expense-group',
    is_income: 0,
  });
  await budget.createBudget(months);
}

describe('monthly FX changes in To Budget', () => {
  it('tracks monthly gains, losses, and full-disposal realization without a rate', async () => {
    await enableMulticurrency('USD');
    const eur = await createAccount({ name: 'EUR Bank', currency: 'EUR' });

    // Jan: deposit 100 EUR at 0.8 EUR/USD ($125.00). Month-end rate still 0.8 -> gap 0.
    await saveRate('EUR', '2026-01-15', '0.8');
    await saveRate('EUR', '2026-01-31', '0.8');
    await batchUpdateTransactions({
      added: [
        {
          id: 'tx-jan',
          account: eur,
          date: '2026-01-15',
          native_amount: 10000,
        },
      ],
    });

    // Feb: EUR drops to 1.0 EUR/USD ($100.00 market value -> -$25.00 FX change).
    await saveRate('EUR', '2026-02-28', '1.0');

    // Mar: spend all 100 EUR at explicit $110.00 (no March end-of-month rate!).
    // Native balance hits 0, booked base is +$15.00, so cumulative gap is -$15.00 -> +$10.00 recovery.
    await batchUpdateTransactions({
      added: [
        {
          id: 'tx-mar',
          account: eur,
          date: '2026-03-10',
          native_amount: -10000,
          amount: -11000,
        },
      ],
    });

    const monthly = computeMonthlyFx(
      ['2026-01', '2026-02', '2026-03'],
      '2026-03-31',
    );
    expect(monthly.get('2026-01')).toEqual({ changes: 0, incomplete: false });
    expect(monthly.get('2026-02')).toEqual({
      changes: -2500,
      incomplete: false,
    });
    expect(monthly.get('2026-03')).toEqual({
      changes: 1000,
      incomplete: false,
    });
  });

  it('resets carried gap to 0 after a holding fully nets out before a missing-rate month', async () => {
    await enableMulticurrency('USD');
    const eur = await createAccount({ name: 'EUR Bank', currency: 'EUR' });

    // Jan: deposit 100 EUR booked at $100, valued at $75 at month-end -> gap -2500.
    await saveRate('EUR', '2026-01-31', '1.33333333333333');
    await batchUpdateTransactions({
      added: [
        {
          id: 'tx-1',
          account: eur,
          date: '2026-01-10',
          native_amount: 10000,
          amount: 10000,
        },
        // Feb: spend 100 EUR booked at -$100 -> both native and base net to 0.
        {
          id: 'tx-2',
          account: eur,
          date: '2026-02-10',
          native_amount: -10000,
          amount: -10000,
        },
        // Mar: deposit 50 EUR with explicit base, no March month-end rate.
        {
          id: 'tx-3',
          account: eur,
          date: '2026-03-10',
          native_amount: 5000,
          amount: 5000,
        },
      ],
    });

    const monthly = computeMonthlyFx(
      ['2026-01', '2026-02', '2026-03'],
      '2026-03-31',
    );
    expect(monthly.get('2026-01')).toEqual({
      changes: -2500,
      incomplete: false,
    });
    expect(monthly.get('2026-02')).toEqual({
      changes: 2500,
      incomplete: false,
    });
    expect(monthly.get('2026-03')).toEqual({ changes: 0, incomplete: true });
  });

  it('carries forward last known adjustment when rate is missing and catches up once added', async () => {
    await enableMulticurrency('USD');
    const jpy = await createAccount({ name: 'JPY Wallet', currency: 'JPY' });

    // Jan: deposit 15,000 JPY at 100 JPY/USD ($150.00).
    await saveRate('JPY', '2026-01-10', '100');
    await saveRate('JPY', '2026-01-31', '100');
    await batchUpdateTransactions({
      added: [
        {
          id: 'tx-jpy',
          account: jpy,
          date: '2026-01-10',
          native_amount: 15000,
        },
      ],
    });

    // Feb has no rate within 7 days of 2026-02-28 -> incomplete, carries gap=0 (NOT -$150!).
    const beforeRate = computeMonthlyFx(['2026-01', '2026-02'], '2026-02-28');
    expect(beforeRate.get('2026-01')).toEqual({
      changes: 0,
      incomplete: false,
    });
    expect(beforeRate.get('2026-02')).toEqual({
      changes: 0,
      incomplete: true,
    });

    // Once Feb-28 rate arrives at 150 JPY/USD ($100.00 -> -$50.00), Feb catches up.
    await saveRate('JPY', '2026-02-28', '150');
    const afterRate = computeMonthlyFx(['2026-01', '2026-02'], '2026-02-28');
    expect(afterRate.get('2026-02')).toEqual({
      changes: -5000,
      incomplete: false,
    });
  });

  it('excludes off-budget accounts and handles negative liability balances', async () => {
    await enableMulticurrency('USD');
    const card = await createAccount({ name: 'EUR Card', currency: 'EUR' });
    const offBudget = await createAccount({
      name: 'EUR Investment',
      currency: 'EUR',
      offBudget: true,
    });

    await saveRate('EUR', '2026-01-10', '1.0');
    await saveRate('EUR', '2026-01-31', '0.8');

    await batchUpdateTransactions({
      added: [
        // On-budget credit card owes -100 EUR, booked at -$100; at 0.8 debt is -$125 -> -$25 FX loss.
        {
          id: 'tx-card',
          account: card,
          date: '2026-01-10',
          native_amount: -10000,
        },
        // Off-budget holding must be ignored.
        {
          id: 'tx-off',
          account: offBudget,
          date: '2026-01-10',
          native_amount: 50000,
        },
      ],
    });

    const monthly = computeMonthlyFx(['2026-01'], '2026-01-31');
    expect(monthly.get('2026-01')).toEqual({
      changes: -2500,
      incomplete: false,
    });
  });

  it('updates envelope To Budget live on rate saves, off-budget moves, and day rollover', async () => {
    await enableMulticurrency('USD');
    // Test clock defaults to 2017-01-01, so use completed months before it.
    await seedBudget(['2016-11', '2016-12']);

    const eur = await createAccount({ name: 'EUR Checking', currency: 'EUR' });
    await saveRate('EUR', '2016-11-10', '1.0');
    await saveRate('EUR', '2016-11-30', '1.0');

    await batchUpdateTransactions({
      added: [
        {
          id: 'tx-inc',
          account: eur,
          date: '2016-11-10',
          category: 'income',
          native_amount: 10000,
        },
      ],
    });
    await sheet.waitOnSpreadsheet();

    const nov = monthUtils.sheetForMonth('2016-11');
    const dec = monthUtils.sheetForMonth('2016-12');
    expect(sheet.get().getCellValue(nov, 'to-budget')).toBe(10000);
    expect(sheet.get().getCellValue(nov, 'fx-changes')).toBe(0);

    // Save a Dec-31 rate (0.8 -> 100 EUR = $125 -> +$25 FX gain).
    // triggerBudgetChanges must update Dec's fx-changes and to-budget automatically.
    await saveRate('EUR', '2016-12-31', '0.8');
    await sheet.waitOnSpreadsheet();

    expect(sheet.get().getCellValue(dec, 'fx-changes')).toBe(2500);
    expect(sheet.get().getCellValue(dec, 'fx-incomplete')).toBe(false);
    expect(sheet.get().getCellValue(dec, 'to-budget')).toBe(12500);

    // Day rollover: simulate a stale fxValuationDay and call createAllBudgets.
    await budget.createAllBudgets();
    const meta = sheet.get().meta();
    meta.fxValuationDay = '2016-01-01';
    sheet.get().setMeta(meta);
    await budget.createAllBudgets();
    expect(sheet.get().meta().fxValuationDay).toBe(monthUtils.currentDay());

    // Moving the account off-budget triggers an automatic FX refresh back to 0.
    await batchMessages(async () => {
      await db.update('accounts', { id: eur, offbudget: 1 });
    });
    await sheet.waitOnSpreadsheet();

    expect(sheet.get().getCellValue(dec, 'fx-changes')).toBe(0);
    expect(sheet.get().getCellValue(dec, 'to-budget')).toBe(0);
  });

  it('batches missing month-end rates without storing excess days or retrying attempted failures', async () => {
    await enableMulticurrency('USD');
    await seedBudget(['2016-09', '2016-10', '2016-11', '2016-12']);

    const jpy = await createAccount({ name: 'JPY Travel', currency: 'JPY' });
    await saveRate('JPY', '2016-10-08', '100');
    await saveRate('JPY', '2016-12-31', '125');

    await batchUpdateTransactions({
      added: [
        {
          id: 'tx-jpy-oct',
          account: jpy,
          date: '2016-10-08',
          category: 'income',
          native_amount: 10000,
        },
      ],
    });
    await sheet.waitOnSpreadsheet();

    const sep = monthUtils.sheetForMonth('2016-09');
    const oct = monthUtils.sheetForMonth('2016-10');
    const nov = monthUtils.sheetForMonth('2016-11');
    const dec = monthUtils.sheetForMonth('2016-12');

    // Sep has 0 balance (complete); Oct and Nov lack month-end JPY rates.
    expect(sheet.get().getCellValue(sep, 'fx-incomplete')).toBe(false);
    expect(sheet.get().getCellValue(oct, 'fx-incomplete')).toBe(true);
    expect(sheet.get().getCellValue(nov, 'fx-incomplete')).toBe(true);
    expect(sheet.get().getCellValue(dec, 'fx-incomplete')).toBe(false);

    const fetchSpy = vi.spyOn(serverFetch, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => [
        { base: 'USD', quote: 'JPY', date: '2016-10-31', rate: 105 },
        { base: 'USD', quote: 'JPY', date: '2016-11-15', rate: 110 },
        { base: 'USD', quote: 'JPY', date: '2016-11-30', rate: 120 },
      ],
    } as Response);

    try {
      await ensureBudgetFxRates('2016-12-31');
      await sheet.waitOnSpreadsheet();

      // Single batched request spanning only Oct 31 -> Nov 30 (not Sep or Dec).
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(fetchSpy.mock.calls[0][0]).toBe(
        'https://api.frankfurter.dev/v2/rates?base=USD&quotes=JPY&from=2016-10-31&to=2016-11-30',
      );

      // Only the 2 needed month-end rows were written; 2016-11-15 was ignored.
      const saved = await exchangeRatesApp.handlers['exchange-rates/list']();
      expect(
        saved
          .filter(r => r.kind === 'fetched')
          .map(r => `${r.quote_currency}:${r.date}`),
      ).toEqual(['JPY:2016-11-30', 'JPY:2016-10-31']);

      expect(sheet.get().getCellValue(oct, 'fx-incomplete')).toBe(false);
      expect(sheet.get().getCellValue(nov, 'fx-incomplete')).toBe(false);
      expect(sheet.get().getCellValue(oct, 'fx-changes')).toBe(-476);
      expect(sheet.get().getCellValue(nov, 'fx-changes')).toBe(-1191);
      expect(sheet.get().getCellValue(dec, 'fx-changes')).toBe(-333);

      // An unsupported/offline currency is attempted once per session, not in a loop.
      const irr = await createAccount({ name: 'IRR Cash', currency: 'IRR' });
      await batchUpdateTransactions({
        added: [
          {
            id: 'tx-irr',
            account: irr,
            date: '2016-12-10',
            category: 'income',
            native_amount: 1000,
            amount: 100,
          },
        ],
      });
      await sheet.waitOnSpreadsheet();

      fetchSpy.mockResolvedValueOnce({ ok: false } as Response);
      await ensureBudgetFxRates('2016-12-31');
      await ensureBudgetFxRates('2016-12-31');
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('excludes future-dated transactions from FX valuation until their date arrives', async () => {
    await enableMulticurrency('USD');
    const eur = await createAccount({ name: 'EUR Bank', currency: 'EUR' });

    await saveRate('EUR', '2026-12-21', '0.8');
    await saveRate('EUR', '2026-12-31', '0.8');
    await batchUpdateTransactions({
      added: [
        {
          id: 'tx-future',
          account: eur,
          date: '2026-12-31',
          native_amount: 10000,
          amount: 10000,
        },
      ],
    });

    // On Dec 21, the Dec 31 deposit is excluded so it generates no FX change.
    const onDec21 = computeMonthlyFx(['2026-12', '2027-01'], '2026-12-21');
    expect(onDec21.get('2026-12')).toEqual({ changes: 0, incomplete: false });
    expect(onDec21.get('2027-01')).toEqual({ changes: 0, incomplete: false });

    // Once Dec 31 arrives, the deposit enters FX valuation (+$25.00 at 0.8).
    const onDec31 = computeMonthlyFx(['2026-12'], '2026-12-31');
    expect(onDec31.get('2026-12')).toEqual({
      changes: 2500,
      incomplete: false,
    });
  });
});
