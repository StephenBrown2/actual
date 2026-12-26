import { app as accountsApp } from '#server/accounts/app';
import * as db from '#server/db';
import { app as exchangeRatesApp } from '#server/exchange-rates/app';
import * as prefs from '#server/prefs';
import * as sheet from '#server/sheet';
import { batchUpdateTransactions } from '#server/transactions';
import type { Template } from '#types/models/templates';

import * as actions from './actions';
import { app as budgetApp } from './app';
import * as budget from './base';
import { cleanupTemplate } from './cleanup-template';
import { overwriteTemplate, storeTemplates } from './goal-template';

beforeEach(global.emptyDatabase());

const months = ['2016-11', '2016-12', '2017-01'];

function saveRate(date: string, rate: string, quoteCurrency = 'EUR') {
  return exchangeRatesApp.handlers['exchange-rates/save']({
    quoteCurrency,
    date,
    rate,
  });
}

// A EUR account holding 200 EUR bought at 2 USD each, and a EUR category
// beside a USD one. Rates are EUR per USD.
async function setup(budgetType: 'envelope' | 'tracking' = 'envelope') {
  await prefs.loadPrefs();
  for (const [id, value] of [
    ['flags.currency', 'true'],
    ['flags.multicurrency', 'true'],
    ['defaultCurrencyCode', 'USD'],
    ['budgetType', budgetType],
  ]) {
    await db.update('preferences', { id, value });
  }
  await sheet.loadSpreadsheet(db);
  sheet.get().meta().budgetType = budgetType;
  await db.insertCategoryGroup({ id: 'in', name: 'Income', is_income: 1 });
  await db.insertCategory({
    id: 'income',
    name: 'Income',
    cat_group: 'in',
    is_income: 1,
  });
  await db.insertCategoryGroup({ id: 'out', name: 'Out', is_income: 0 });
  await db.insertCategory({ id: 'food', name: 'Food', cat_group: 'out' });
  await db.insertCategory({ id: 'rent', name: 'Rent', cat_group: 'out' });
  await budget.createBudget(months);

  const create = accountsApp.handlers['account-create'];
  const eur = await create({ name: 'EUR', currency: 'EUR' });
  const usd = await create({ name: 'USD' });

  await saveRate('2016-11-10', '0.5');
  await saveRate('2016-11-20', '0.5');
  await saveRate('2016-11-30', '0.5');
  await saveRate('2016-12-31', '0.5');
  await batchUpdateTransactions({
    added: [
      {
        id: 'opening',
        account: eur,
        category: 'income',
        date: '2016-11-10',
        native_amount: 20000,
      },
    ],
  });
  const foodEur = await budgetApp.handlers['category-create']({
    name: 'Food (EUR)',
    groupId: 'out',
    currency: 'EUR',
    beforeId: 'rent',
  });
  await sheet.waitOnSpreadsheet();
  return { eur, usd, foodEur };
}

function cell(month: string, name: string) {
  return sheet.getCellValue(`budget${month.replace('-', '')}`, name);
}

// What is budgeted plus what isn't must equal the accounts' value
function wealth(month: string) {
  return (
    Number(cell(month, 'to-budget')) + Number(cell(month, 'total-leftover'))
  );
}

async function spend(account: string, category: string, amounts: object) {
  await batchUpdateTransactions({
    added: [{ id: 'spend', account, category, date: '2016-11-20', ...amounts }],
  });
  await sheet.waitOnSpreadsheet();
}

describe('categories with a currency', () => {
  it('places the category, locks its currency, and rejects invalid targets', async () => {
    const { foodEur } = await setup();
    expect(
      (await db.getCategoriesGrouped())
        .find(g => g.id === 'out')
        ?.categories?.map(c => c.name),
    ).toEqual(['Food (EUR)', 'Rent', 'Food']);

    await budgetApp.handlers['category-update']({
      id: foodEur,
      name: 'Groceries',
      group: 'out',
      currency: 'GBP',
    });
    expect(
      await db.first('SELECT name, currency FROM categories WHERE id = ?', [
        foodEur,
      ]),
    ).toEqual({ name: 'Groceries', currency: 'EUR' });

    await expect(
      budgetApp.handlers['category-create']({
        name: 'Wages',
        groupId: 'in',
        isIncome: true,
        currency: 'EUR',
      }),
    ).rejects.toMatchObject({ message: expect.stringContaining('income') });

    const create = accountsApp.handlers['account-create'];
    await create({ name: 'Pension', currency: 'GBP', offBudget: true });
    await expect(
      budgetApp.handlers['category-create']({
        name: 'Food',
        groupId: 'out',
        currency: 'GBP',
      }),
    ).rejects.toMatchObject({ message: expect.stringContaining('GBP') });
  });

  it.each([
    { dollars: 20000, euros: 15000, status: 0 },
    { dollars: 0, euros: 25000, status: -10000 },
    { dollars: 20000, euros: 25000, status: -20000 },
    { dollars: 30000, euros: 15000, status: -10000 },
    { dollars: 10000, euros: 20000, status: 0 },
  ])(
    'shows $status with $dollars USD cents and $euros EUR cents budgeted',
    async ({ dollars, euros, status }) => {
      const { usd, foodEur } = await setup();
      const month = '2016-11';
      await spend(usd, 'income', { amount: 10000 });
      await actions.setBudget({ month, category: 'food', amount: dollars });
      await actions.setBudget({ month, category: foodEur, amount: euros });
      await sheet.waitOnSpreadsheet();

      for (const period of [month, '2016-12']) {
        expect(cell(period, 'to-budget')).toBe(50000 - dollars - 2 * euros);
        expect(cell(period, 'to-budget-shown')).toBe(status);
        expect(wealth(period)).toBe(50000);
      }
    },
  );

  it('warns when a rate change leaves the backing short', async () => {
    const { foodEur } = await setup();
    const month = '2016-11';
    await actions.setBudget({ month, category: 'food', amount: 10000 });
    await actions.setBudget({ month, category: foodEur, amount: 15000 });
    await saveRate('2016-12-31', '1');
    await sheet.waitOnSpreadsheet();
    expect(cell(month, 'to-budget-shown')).toBe(0);
    expect(cell('2016-12', 'to-budget-shown')).toBe(-5000);
  });

  it('clears a shortfall when a transfer actually exchanges the funds', async () => {
    const { usd, eur, foodEur } = await setup();
    const month = '2016-11';
    await spend(usd, 'income', { amount: 10000 });
    await actions.setBudget({ month, category: foodEur, amount: 25000 });
    await sheet.waitOnSpreadsheet();
    expect(cell(month, 'to-budget-shown')).toBe(-10000);

    const payee = await db.first<db.DbPayee>(
      'SELECT id FROM payees WHERE transfer_acct = ?',
      [usd],
    );
    await batchUpdateTransactions({
      added: [
        {
          id: 'exchange',
          account: eur,
          payee: payee!.id,
          date: '2016-11-20',
          native_amount: 5000,
          amount: 10000,
        },
      ],
    });
    await sheet.waitOnSpreadsheet();
    expect(cell(month, 'to-budget-shown')).toBe(0);
    expect(cell('2016-12', 'to-budget-shown')).toBe(0);
  });

  it('ignores uncategorized spending until it has a category', async () => {
    const { eur, foodEur } = await setup();
    const month = '2016-11';
    await actions.setBudget({ month, category: foodEur, amount: 20000 });
    await batchUpdateTransactions({
      added: [
        { id: 'new', account: eur, date: '2016-11-20', native_amount: -5000 },
      ],
    });
    await sheet.waitOnSpreadsheet();
    expect(cell(month, 'to-budget-shown')).toBe(0);

    // Spending euros on a dollar category leaves too few for the euro one
    await batchUpdateTransactions({
      updated: [{ id: 'new', category: 'food' }],
    });
    await sheet.waitOnSpreadsheet();
    expect(cell(month, 'to-budget')).toBe(0);
    expect(cell(month, 'to-budget-shown')).toBe(-10000);
  });

  it('follows the other side of a transfer off budget', async () => {
    const { usd, eur, foodEur } = await setup();
    const month = '2016-11';
    const pension = await accountsApp.handlers['account-create']({
      name: 'Pension',
      offBudget: true,
    });
    await actions.setBudget({ month, category: foodEur, amount: 20000 });
    const payee = await db.first<db.DbPayee>(
      'SELECT id FROM payees WHERE transfer_acct = ?',
      [usd],
    );
    await batchUpdateTransactions({
      added: [
        {
          id: 'exchange',
          account: eur,
          payee: payee!.id,
          date: '2016-11-20',
          native_amount: -5000,
          amount: -10000,
        },
      ],
    });
    await sheet.waitOnSpreadsheet();
    expect(cell(month, 'to-budget-shown')).toBe(-10000);

    // Its euro side now needs a category before To Budget counts it
    const { transfer_id } = await db.getTransaction('exchange');
    await batchUpdateTransactions({
      updated: [{ id: transfer_id, account: pension }],
    });
    await sheet.waitOnSpreadsheet();
    expect(cell(month, 'to-budget-shown')).toBe(0);
  });

  it('keeps rate gains on uncategorized money in its own currency', async () => {
    await setup();
    await batchUpdateTransactions({
      updated: [{ id: 'opening', category: null }],
    });
    await saveRate('2016-12-31', '0.25');
    await actions.setBudget({
      month: '2016-12',
      category: 'food',
      amount: 10000,
    });
    await sheet.waitOnSpreadsheet();
    expect(cell('2016-12', 'to-budget')).toBe(30000);
    expect(cell('2016-12', 'to-budget-shown')).toBe(30000);
  });

  it('matches To Budget when next month is owed an income reversal', async () => {
    await setup();
    const usd = await accountsApp.handlers['account-create']({ name: 'Cash' });
    const month = '2016-12';
    await actions.setCategoryCarryover({
      startMonth: month,
      category: 'income',
      flag: true,
    });
    await batchUpdateTransactions({
      added: [
        {
          id: 'reversal',
          account: usd,
          category: 'income',
          date: '2016-12-05',
          amount: -5000,
        },
      ],
    });
    await sheet.waitOnSpreadsheet();
    expect(cell(month, 'buffered-selected')).toBe(-5000);
    expect(cell(month, 'to-budget-shown')).toBe(cell(month, 'to-budget'));
  });

  it('lets any currency back money held for next month', async () => {
    const { foodEur } = await setup();
    const month = '2016-11';
    await actions.holdForNextMonth({ month, amount: 40000 });
    await sheet.waitOnSpreadsheet();
    expect(cell(month, 'buffered-selected')).toBe(40000);
    expect(cell(month, 'to-budget-shown')).toBe(0);

    await actions.setBudget({ month, category: foodEur, amount: 5000 });
    await sheet.waitOnSpreadsheet();
    expect(cell(month, 'to-budget')).toBe(-10000);
    expect(cell(month, 'to-budget-shown')).toBe(-10000);
  });

  it('counts foreign income dated later in the month', async () => {
    const { eur, foodEur } = await setup();
    // Tests run on 2017-01-01
    const month = '2017-01';
    await batchUpdateTransactions({
      added: [
        {
          id: 'later',
          account: eur,
          category: 'income',
          date: '2017-01-20',
          native_amount: 10000,
          amount: 20000,
        },
      ],
    });
    await actions.setBudget({ month, category: foodEur, amount: 30000 });
    await sheet.waitOnSpreadsheet();
    expect(cell(month, 'to-budget-shown')).toBe(0);
  });

  it('budgets and spends in its own currency', async () => {
    const { eur, foodEur } = await setup();
    await actions.setBudget({
      category: foodEur,
      month: '2016-11',
      amount: 10000,
    });
    await spend(eur, foodEur, { native_amount: -3000 });

    expect(cell('2016-11', `budget-${foodEur}-native`)).toBe(10000);
    expect(cell('2016-11', `leftover-${foodEur}-native`)).toBe(7000);
    expect(cell('2016-11', `budget-${foodEur}`)).toBe(20000);
    expect(cell('2016-11', `sum-amount-${foodEur}`)).toBe(-6000);
    expect(cell('2016-11', `leftover-${foodEur}`)).toBe(14000);
    expect(cell('2016-11', 'group-leftover-out')).toBe(14000);
    expect(cell('2016-11', 'to-budget')).toBe(20000);
    expect(cell('2016-12', `leftover-${foodEur}-native`)).toBe(7000);
  });

  it('converts spending from other accounts at the month rate', async () => {
    const { usd, foodEur } = await setup();
    await spend(usd, foodEur, { amount: -5000 });
    expect(cell('2016-11', `sum-amount-${foodEur}-native`)).toBe(-2500);
  });

  it('keeps the rate change on reserved money out of To Budget', async () => {
    const { foodEur } = await setup();
    await actions.setBudget({
      category: foodEur,
      month: '2016-11',
      amount: 10000,
    });
    // December: 1 EUR rises from 2 to 4 USD, so 200 EUR gain 400 USD
    await saveRate('2016-12-31', '0.25');
    await sheet.waitOnSpreadsheet();

    expect(cell('2016-12', `leftover-${foodEur}-native`)).toBe(10000);
    expect(cell('2016-12', `leftover-${foodEur}`)).toBe(40000);
    expect(cell('2016-12', 'fx-changes')).toBe(20000);
    expect(cell('2016-12', 'to-budget')).toBe(40000);
    expect(wealth('2016-12')).toBe(80000);
  });

  it.each([true, false])(
    'accounts for overspending with rollover %s',
    async flag => {
      const { eur, foodEur } = await setup();
      await actions.setCategoryCarryover({
        startMonth: '2016-11',
        category: foodEur,
        flag,
      });
      await spend(eur, foodEur, { native_amount: -5000 });
      await saveRate('2016-12-31', '0.25');
      await sheet.waitOnSpreadsheet();

      expect(cell('2016-11', `leftover-${foodEur}`)).toBe(-10000);
      expect(cell('2016-12', `leftover-${foodEur}-native`)).toBe(
        flag ? -5000 : 0,
      );
      expect(wealth('2016-12')).toBe(60000);
    },
  );

  it('uses the last known rate and reports the month when one is missing', async () => {
    const { foodEur } = await setup();
    const rate = await db.first<{ id: string }>(
      'SELECT id FROM exchange_rates WHERE date = 20161231',
    );
    await db.delete_('exchange_rates', rate!.id);
    await sheet.waitOnSpreadsheet();
    expect(cell('2016-12', `rate-${foodEur}`)).toBe('0.5');

    await actions.setBudget({
      category: foodEur,
      month: '2016-11',
      amount: 10000,
    });
    await sheet.waitOnSpreadsheet();
    expect(cell('2016-11', 'fx-incomplete')).toBe(false);
    expect(cell('2016-12', 'fx-incomplete')).toBe(true);
    expect(cell('2016-12', `leftover-${foodEur}`)).toBe(20000);
  });

  it('moves money between currencies at the month rate', async () => {
    const { foodEur } = await setup();
    const month = '2016-11';
    const currencyCode = 'USD';
    await actions.setBudget({ category: foodEur, month, amount: 10000 });
    await sheet.waitOnSpreadsheet();

    await actions.transferCategory({
      month,
      amount: 1000,
      from: foodEur,
      to: 'food',
      currencyCode,
    });
    await sheet.waitOnSpreadsheet();
    expect(cell(month, `budget-${foodEur}-native`)).toBe(9000);
    expect(cell(month, 'budget-food')).toBe(2000);

    await actions.setBudget({ category: 'rent', month, amount: -500 });
    await sheet.waitOnSpreadsheet();
    await actions.coverOverspending({
      month,
      to: 'rent',
      from: foodEur,
      currencyCode,
    });
    await sheet.waitOnSpreadsheet();
    expect(cell(month, 'budget-rent')).toBe(0);
    expect(cell(month, `budget-${foodEur}-native`)).toBe(8750);

    await actions.transferAvailable({ month, amount: 500, category: foodEur });
    await sheet.waitOnSpreadsheet();
    expect(cell(month, `budget-${foodEur}-native`)).toBe(9000);

    await actions.coverOverbudgeted({
      month,
      amount: 2000,
      category: foodEur,
      currencyCode,
    });
    await sheet.waitOnSpreadsheet();
    expect(cell(month, `budget-${foodEur}-native`)).toBe(8000);

    const { note } = db.firstSync<db.DbNote>(
      'SELECT note FROM notes WHERE id = ?',
      [`budget-${month}`],
    )!;
    expect(note).toContain('10.00 EUR from Food (EUR) → Food');
  });

  it('budgets templates in its own currency from the budget currency', async () => {
    const { eur, foodEur } = await setup();
    const month = '2016-11';
    const apply = async (id: string, ...templates: Template[]) => {
      await storeTemplates({ categoriesWithTemplates: [{ id, templates }] });
      await overwriteTemplate({ month });
      await sheet.waitOnSpreadsheet();
    };
    const line = { directive: 'template', priority: 1 } as const;

    // 200 EUR (400 USD) is available, and 300 EUR is asked for.
    await apply(foodEur, { ...line, type: 'simple', monthly: 300 });
    expect(cell(month, `budget-${foodEur}-native`)).toBe(20000);
    expect(cell(month, `goal-${foodEur}`)).toBe(30000);
    expect(cell(month, 'to-budget')).toBe(0);

    await apply('food', {
      ...line,
      type: 'remainder',
      weight: 1,
      priority: null,
    });
    await apply(foodEur, {
      ...line,
      type: 'percentage',
      percent: 10,
      previous: false,
      category: 'all income',
    });
    expect(cell(month, `budget-${foodEur}-native`)).toBe(2000);
    expect(cell(month, 'budget-food')).toBe(36000);

    await spend(eur, foodEur, { native_amount: -500 });
    await storeTemplates({
      categoriesWithTemplates: [
        {
          id: foodEur,
          templates: [],
          cleanup: [{ role: 'source', groupId: null }],
        },
        {
          id: 'food',
          templates: [],
          cleanup: [{ role: 'sink', groupId: null, weight: 1 }],
        },
      ],
    });
    await cleanupTemplate({ month });
    await sheet.waitOnSpreadsheet();
    expect(cell(month, `budget-${foodEur}-native`)).toBe(500);
    expect(cell(month, 'budget-food')).toBe(39000);
  });

  it('moves its budget to another category when deleted', async () => {
    const { eur, foodEur } = await setup();
    await actions.setBudget({
      category: foodEur,
      month: '2016-11',
      amount: 10000,
    });
    await spend(eur, foodEur, { native_amount: -3000 });
    await budgetApp.handlers['category-delete']({
      id: foodEur,
      transferId: 'food',
    });
    await sheet.waitOnSpreadsheet();

    expect(cell('2016-11', 'budget-food')).toBe(20000);
    expect(cell('2016-11', 'sum-amount-food')).toBe(-6000);
    expect(cell('2016-11', 'to-budget')).toBe(20000);
    expect(wealth('2016-11')).toBe(34000);
  });

  it('gives the same cells after a reload', async () => {
    const { eur, foodEur } = await setup();
    await actions.setBudget({
      category: foodEur,
      month: '2016-11',
      amount: 10000,
    });
    await spend(eur, foodEur, { native_amount: -3000 });
    const names = [
      `leftover-${foodEur}-native`,
      `leftover-${foodEur}`,
      'fx-changes',
      'to-budget',
      'to-budget-shown',
    ];
    const before = names.map(name => cell('2016-12', name));

    await sheet.loadSpreadsheet(db);
    await sheet.loadUserBudgets(db);
    await budget.createBudget(months);
    expect(names.map(name => cell('2016-12', name))).toEqual(before);
  });

  it('works in a tracking budget', async () => {
    const { eur, foodEur } = await setup('tracking');
    await actions.setBudget({
      category: foodEur,
      month: '2016-11',
      amount: 10000,
    });
    await spend(eur, foodEur, { native_amount: -3000 });
    expect(cell('2016-11', `leftover-${foodEur}-native`)).toBe(7000);
    expect(cell('2016-11', 'group-leftover-out')).toBe(14000);
    expect(cell('2016-12', `leftover-${foodEur}-native`)).toBe(0);
  });
});

describe('To Budget by currency', () => {
  const inspect = async (month: string) => {
    const result = await budgetApp.handlers['budget/to-budget-currencies']({
      month,
    });
    const cells = {
      available: 'available-funds',
      fx: 'fx-changes',
      overspent: 'last-month-overspent',
      budgeted: 'total-budgeted',
      toBudget: 'to-budget',
    } as const;
    for (const [line, name] of Object.entries(cells)) {
      const total = result.reduce(
        (sum, { lines }) => sum + lines[line as keyof typeof cells],
        0,
      );
      // An empty month budgets -0
      expect([line, total]).toEqual([line, Number(cell(month, name)) + 0]);
    }
    for (const { lines } of result) {
      const { toBudget, ...rest } = lines;
      expect(Object.values(rest).reduce((sum, n) => sum + n, 0)).toBe(toBudget);
    }
    return Object.fromEntries(result.map(part => [part.currency, part]));
  };

  it('splits budgeting, rate changes and overspending', async () => {
    const { eur, foodEur } = await setup();
    await actions.setBudget({
      category: foodEur,
      month: '2016-11',
      amount: 5000,
    });
    await spend(eur, foodEur, { native_amount: -8000 });
    await saveRate('2016-12-31', '0.25');
    await sheet.waitOnSpreadsheet();

    const november = await inspect('2016-11');
    expect(november.EUR).toMatchObject({
      rate: '0.5',
      lines: { available: 40000, budgeted: -10000, toBudget: 30000 },
      native: { available: 20000, budgeted: -5000, toBudget: 15000 },
    });
    // 120 EUR are left, worth 480 USD once 1 EUR rises to 4 USD
    const december = await inspect('2016-12');
    expect(december.EUR).toMatchObject({
      rate: '0.25',
      lines: { available: 30000, overspent: -6000, fx: 24000, toBudget: 48000 },
      native: { available: 15000, overspent: -3000, toBudget: 12000 },
    });
    expect(december.USD.lines.toBudget).toBe(0);
  });

  it('splits a shortfall from the surplus that backs it', async () => {
    const { usd, eur, foodEur } = await setup();
    const month = '2016-11';
    await spend(usd, 'income', { amount: 10000 });
    await actions.setBudget({ month, category: 'food', amount: 20000 });
    await actions.setBudget({ month, category: foodEur, amount: 15000 });
    await batchUpdateTransactions({
      added: [
        { id: 'new', account: eur, date: '2016-11-20', native_amount: -8000 },
      ],
    });
    await sheet.waitOnSpreadsheet();

    const { USD, EUR } = await inspect(month);
    expect(USD.lines.toBudget).toBe(-10000);
    expect(EUR.lines.toBudget).toBe(10000);
    expect(EUR.native.toBudget).toBe(5000);
    expect(cell(month, 'to-budget')).toBe(0);
    expect(cell(month, 'to-budget-shown')).toBe(0);
  });

  it('keeps rate gains on uncategorized money in its own currency', async () => {
    await setup();
    await batchUpdateTransactions({
      updated: [{ id: 'opening', category: null }],
    });
    await saveRate('2016-12-31', '0.25');
    await sheet.waitOnSpreadsheet();
    const { USD, EUR } = await inspect('2016-12');
    expect(USD.lines.toBudget).toBe(0);
    expect(EUR.lines).toMatchObject({ fx: 40000, toBudget: 40000 });
  });

  it('shows spending from another currency as exchanged', async () => {
    const { usd, foodEur } = await setup();
    await spend(usd, foodEur, { amount: -5000 });
    const { EUR, USD } = await inspect('2016-11');
    expect(EUR.lines.exchanged).toBe(5000);
    expect(USD.lines.exchanged).toBe(-5000);
  });

  it('still adds up when a rate is missing', async () => {
    await setup();
    const rate = await db.first<{ id: string }>(
      'SELECT id FROM exchange_rates WHERE date = 20161231',
    );
    await db.delete_('exchange_rates', rate!.id);
    await sheet.waitOnSpreadsheet();
    const { EUR } = await inspect('2016-12');
    expect(EUR.rate).toBeNull();
    expect(EUR.lines.toBudget).toBe(40000);
  });
});
