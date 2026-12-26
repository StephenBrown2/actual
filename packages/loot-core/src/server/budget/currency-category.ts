// A currency category's usual cells hold the budget currency, so totals and
// reports read them unchanged. Its `-native` cells hold what the tables store.
import * as db from '#server/db';
import * as sheet from '#server/sheet';
import { resolveName } from '#server/spreadsheet/util';
import { toBase, toNative } from '#shared/fx';
import * as monthUtils from '#shared/months';
import {
  getBudgetPrecision,
  readAmountPrecision,
  safeNumber,
} from '#shared/util';

import { number } from './util';

type CategoryCurrency = { currency: string; currency_precision: number };
type CurrencyCategory = CategoryCurrency & Pick<db.DbCategory, 'id'>;

function precisionOf(category: CategoryCurrency) {
  return readAmountPrecision(String(category.currency_precision));
}

export function getCategoryCurrency(id: string): CategoryCurrency | null {
  return db.firstSync<CategoryCurrency>(
    db.cache(
      'SELECT currency, currency_precision FROM categories WHERE id = ? AND currency IS NOT NULL',
    ),
    [id],
  );
}

// The cell holding the amounts a user edits for this category.
export function editableCell(
  kind: 'budget' | 'sum-amount' | 'leftover',
  id: string,
) {
  return `${kind}-${id}${getCategoryCurrency(id) ? '-native' : ''}`;
}

// Spending from an account in the category's currency counts exactly.
// Anything else is converted at `rate`.
export function sumSpending(
  category: CurrencyCategory,
  start: number,
  end: number,
  rate: string,
) {
  const { id, currency } = category;
  const precision = precisionOf(category);
  const matches =
    'a.currency = ? AND a.currency_precision = ? AND t.native_amount IS NOT NULL';
  const [row] = db.runQuery<{ native: number | null; base: number | null }>(
    `SELECT SUM(CASE WHEN ${matches} THEN t.native_amount ELSE 0 END) AS native,
            SUM(CASE WHEN ${matches} THEN 0 ELSE t.amount END) AS base
       FROM v_transactions_internal_alive t
       LEFT JOIN accounts a ON a.id = t.account
      WHERE t.date >= ? AND t.date <= ?
        AND t.category = ? AND a.offbudget = 0`,
    [currency, precision, currency, precision, start, end, id],
    true,
  );
  return safeNumber(
    (row.native || 0) +
      (rate && row.base
        ? toNative(row.base, getBudgetPrecision(), precision, rate)
        : 0),
  );
}

export function createCurrencyCategory(
  category: CurrencyCategory,
  {
    sheetName,
    prevSheetName,
    start,
    end,
    dropsOverspending,
  }: {
    sheetName: string;
    prevSheetName: string;
    start: number;
    end: number;
    dropsOverspending: boolean;
  },
) {
  const { id } = category;
  const precision = precisionOf(category);
  const basePrecision = getBudgetPrecision();
  const rollover = (carryover: unknown, leftover: unknown) => {
    if (carryover) return number(leftover);
    return dropsOverspending ? Math.max(0, number(leftover)) : 0;
  };
  const inBase = (amount: unknown, rate: string) =>
    rate ? toBase(number(amount), precision, basePrecision, rate) : 0;

  sheet.get().createStatic(sheetName, `rate-${id}`, 0);
  sheet.get().createStatic(sheetName, `budget-${id}-native`, 0);

  sheet.get().createDynamic(sheetName, `sum-amount-${id}-native`, {
    initialValue: 0,
    dependencies: [`rate-${id}`],
    run: (rate: string) => sumSpending(category, start, end, rate),
  });

  sheet.get().createDynamic(sheetName, `leftover-${id}-native`, {
    initialValue: 0,
    dependencies: [
      `budget-${id}-native`,
      `sum-amount-${id}-native`,
      `${prevSheetName}!carryover-${id}`,
      `${prevSheetName}!leftover-${id}-native`,
    ],
    run: (
      budgeted: unknown,
      spent: unknown,
      carryover: unknown,
      previous: unknown,
    ) =>
      safeNumber(
        number(budgeted) + number(spent) + rollover(carryover, previous),
      ),
  });

  for (const kind of ['budget', 'leftover']) {
    sheet.get().createDynamic(sheetName, `${kind}-${id}`, {
      initialValue: 0,
      dependencies: [`${kind}-${id}-native`, `rate-${id}`],
      run: inBase,
    });
  }

  // The month's exchange rate change on this category's own balance, which
  // stays in the category instead of reaching To Budget.
  sheet.get().createDynamic(sheetName, `fx-${id}`, {
    initialValue: 0,
    dependencies: [
      `leftover-${id}`,
      `budget-${id}`,
      `sum-amount-${id}`,
      `${prevSheetName}!carryover-${id}`,
      `${prevSheetName}!leftover-${id}`,
    ],
    run: (
      leftover: unknown,
      budgeted: unknown,
      spent: unknown,
      carryover: unknown,
      previous: unknown,
    ) =>
      safeNumber(
        number(leftover) -
          number(budgeted) -
          number(spent) -
          rollover(carryover, previous),
      ),
  });
}

// The first month a category holds or moves money, so months before it don't
// ask for exchange rates.
function firstUse(id: string) {
  return db.firstSync<{ month: number | null }>(
    `SELECT MIN(month) AS month FROM (
       SELECT month FROM zero_budgets WHERE category = ? AND amount != 0
       UNION ALL
       SELECT month FROM reflect_budgets WHERE category = ? AND amount != 0
       UNION ALL
       SELECT date / 100 AS month FROM v_transactions_internal_alive
        WHERE category = ?)`,
    [id, id, id],
  )?.month;
}

// Sets each category's rate cells, keeping the last known rate when a month
// has none. Returns the months that need a rate of their own and lack it.
export function resolveCategoryRates(
  months: string[],
  today: string,
  rateFor: (month: string, currency: string, needed: boolean) => string | null,
  setRate?: (month: string, id: string, rate: string) => void,
) {
  const categories = db.runQuery<CurrencyCategory>(
    'SELECT id, currency, currency_precision FROM categories WHERE tombstone = 0 AND currency IS NOT NULL',
    [],
    true,
  );
  const incomplete = new Set<string>();
  const sorted = [...months].sort();
  const currentMonth = parseInt(today.slice(0, 7).replace('-', ''));

  for (const { id, currency } of categories) {
    // An unused category still needs this month's rate to receive money.
    const neededFrom = Math.min(firstUse(id) ?? currentMonth, currentMonth);
    let lastRate = '';
    for (const month of sorted) {
      const needed = parseInt(month.replace('-', '')) >= neededFrom;
      const rate = rateFor(month, currency, needed);
      if (rate) {
        lastRate = rate;
      } else if (needed) {
        incomplete.add(month);
      }
      setRate?.(month, id, lastRate);
    }
  }
  return incomplete;
}

export function categoryRate(month: string, id: string) {
  const { value } = sheet.getCell(
    monthUtils.sheetForMonth(month),
    `rate-${id}`,
  );
  return value ? String(value) : '';
}

// Converts an amount between two categories' currencies at the month's rate.
// Ids without a currency, such as To Budget, use the budget currency.
export function convertBetweenCategories(
  month: string,
  amount: number,
  from: string,
  to: string,
) {
  const source = getCategoryCurrency(from);
  const target = getCategoryCurrency(to);
  if (
    amount === 0 ||
    (source?.currency === target?.currency &&
      source?.currency_precision === target?.currency_precision)
  ) {
    return amount;
  }

  const rateOf = (id: string) => {
    const rate = categoryRate(month, id);
    if (!rate) throw new Error('rate-unavailable');
    return rate;
  };
  const basePrecision = getBudgetPrecision();
  const base = source
    ? toBase(amount, precisionOf(source), basePrecision, rateOf(from))
    : amount;
  return target
    ? toNative(base, basePrecision, precisionOf(target), rateOf(to))
    : base;
}

// Converts available money to a category's currency, rounding down so
// budgeting all of it never takes more than there is.
export function affordable(month: string, amount: number, id: string) {
  const native = convertBetweenCategories(month, amount, 'to-budget', id);
  return convertBetweenCategories(month, native, id, 'to-budget') > amount
    ? native - 1
    : native;
}

export function recomputeSpending(sheetName: string, id: string) {
  const name = resolveName(sheetName, `sum-amount-${id}`);
  sheet.get().recompute(name);
  if (sheet.get().hasCell(`${name}-native`)) {
    sheet.get().recompute(`${name}-native`);
  }
}
