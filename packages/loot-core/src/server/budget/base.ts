// @ts-strict-ignore
import * as monthUtils from '../../shared/months';
import { q } from '../../shared/query';
import { getChangedValues } from '../../shared/util';
import { CategoryGroupEntity } from '../../types/models';
import { aqlQuery } from '../aql';
import * as db from '../db';
import * as sheet from '../sheet';
import { resolveName } from '../spreadsheet/util';

import * as budgetActions from './actions';
import * as envelopeBudget from './envelope';
import * as report from './report';

export function getBudgetType() {
  const meta = sheet.get().meta();
  return meta.budgetType || 'envelope';
}

export function getBudgetRange(start: string, end: string) {
  start = monthUtils.getMonth(start);
  end = monthUtils.getMonth(end);

  // The start date should never be after the end date. If that
  // happened, the month range might be a valid range and weird
  // things happen
  if (start > end) {
    start = end;
  }

  // Budgets should exist 3 months before the earliest needed date
  // (either the oldest transaction or the current month if no
  // transactions yet), and a year from the current date. There's no
  // need to ever have budgets outside that range.
  start = monthUtils.subMonths(start, 3);
  end = monthUtils.addMonths(end, 12);

  return { start, end, range: monthUtils.rangeInclusive(start, end) };
}

export async function createCategory(
  cat,
  sheetName,
  prevSheetName,
  start,
  end,
) {
  sheet.get().createDynamic(sheetName, 'sum-amount-' + cat.id, {
    initialValue: 0,
    run: () => {
      // Making this sync is faster!
      const rows = db.runQuery<{ amount: number }>(
        `SELECT SUM(amount) as amount FROM v_transactions_internal_alive t
           LEFT JOIN accounts a ON a.id = t.account
         WHERE t.date >= ${start} AND t.date <= ${end}
           AND category = '${cat.id}' AND a.offbudget = 0`,
        [],
        true,
      );
      const row = rows[0];
      const amount = row ? row.amount : 0;
      return amount || 0;
    },
  });

  // Create sum-amount-by-currency field by updating it manually
  // Since the spreadsheet system doesn't support dynamic string fields,
  // we'll compute this value and set it directly
  const computeCurrencyAmounts = async () => {
    // Get the user's default currency and compute grouped amounts
    const { getDefaultCurrency } = await import('../currency/prefs');
    const defaultCurrency = await getDefaultCurrency();

    const rows = db.runQuery<{
      currency: string | null;
      amount: number;
    }>(
      `SELECT
         COALESCE(t.original_currency, a.currency, '${defaultCurrency}') as currency,
         SUM(t.amount) as amount
       FROM v_transactions_internal_alive t
         LEFT JOIN accounts a ON a.id = t.account
       WHERE t.date >= ${start} AND t.date <= ${end}
         AND category = '${cat.id}' AND a.offbudget = 0
       GROUP BY COALESCE(t.original_currency, a.currency, '${defaultCurrency}')`,
      [],
      true,
    );

    // Convert to JSON object { currency: amount }
    const currencyAmounts: Record<string, number> = {};
    rows.forEach(row => {
      if (row.currency) {
        // include zeros as 0 to ensure stable keys
        currencyAmounts[row.currency] = row.amount || 0;
      }
    });

    return JSON.stringify(currencyAmounts);
  };

  // Set initial value and create a way to update it
  const initialCurrencyValue = await computeCurrencyAmounts();
  sheet
    .get()
    .create(
      `${sheetName}!sum-amount-by-currency-${cat.id}`,
      initialCurrencyValue,
    );

  if (getBudgetType() === 'envelope') {
    envelopeBudget.createCategory(cat, sheetName, prevSheetName);
  } else {
    report.createCategory(cat, sheetName, prevSheetName);
  }
}

// New function to create currency-specific amount fields
export async function createCurrencySpecificAmountField(
  currency,
  categoryId,
  sheetName,
  start,
  end,
) {
  const fieldName = `sum-amount-by-currency-${currency}-${categoryId}`;
  const { getDefaultCurrency } = await import('../currency/prefs');
  const defaultCurrency = await getDefaultCurrency();

  sheet.get().createDynamic(sheetName, fieldName, {
    initialValue: 0,
    run: () => {
      const rows = db.runQuery<{ amount: number }>(
        `SELECT SUM(amount) as amount FROM v_transactions_internal_alive t
           LEFT JOIN accounts a ON a.id = t.account
         WHERE t.date >= ${start} AND t.date <= ${end}
           AND category = '${categoryId}' AND a.offbudget = 0
           AND COALESCE(t.original_currency, a.currency, '${defaultCurrency}') = '${currency}'`,
        [],
        true,
      );
      const row = rows[0];
      const amount = row ? row.amount : 0;
      return amount || 0;
    },
  });
}

// New function to create currency-specific budget fields
export async function createCurrencySpecificBudgetField(
  currency,
  categoryId,
  sheetName,
  month,
) {
  const fieldName = `budget-by-currency-${currency}-${categoryId}`;

  sheet.get().createDynamic(sheetName, fieldName, {
    initialValue: 0,
    run: () => {
      // Parse month to integer format for database query
      const monthInt = parseInt(month.replace('-', ''));

      // Determine which budget table to use based on budget type
      const budgetType = getBudgetType();
      const table =
        budgetType === 'tracking' ? 'reflect_budgets' : 'zero_budgets';

      const rows = db.runQuery<{ amount: number }>(
        `SELECT amount FROM ${table}
         WHERE month = ? AND category = ? AND currency = ?`,
        [monthInt, categoryId, currency],
        true,
      );
      const row = rows[0];
      const amount = row ? row.amount : 0;
      return amount || 0;
    },
  });
}

// Function to ensure currency-specific fields exist for a category
export async function ensureCurrencySpecificFields(
  currencies,
  categoryId,
  sheetName,
  start,
  end,
) {
  console.log('ensureCurrencySpecificFields called with:', {
    currencies,
    categoryId,
    sheetName,
    start,
    end,
  });

  // Validate required parameters
  if (!sheetName) {
    console.error('sheetName is required but was undefined');
    return;
  }

  if (!categoryId) {
    console.error('categoryId is required but was undefined');
    return;
  }

  if (!Array.isArray(currencies)) {
    console.error(
      'currencies must be an array but was:',
      typeof currencies,
      currencies,
    );
    return;
  }

  // Extract month from sheetName for budget fields
  const monthMatch = sheetName.match(/(\d{4}-\d{2})/);
  const month = monthMatch ? monthMatch[1] : null;

  for (const currency of currencies) {
    // Create currency-specific amount field (for transactions)
    const amountFieldName = `sum-amount-by-currency-${currency}-${categoryId}`;
    const amountFullName = `${sheetName}!${amountFieldName}`;
    console.log('Checking amount field:', amountFullName);
    const hasAmountField = sheet.get().hasCell(amountFullName);
    console.log('Amount field exists:', hasAmountField);
    if (!hasAmountField) {
      console.log('Creating currency-specific amount field:', amountFullName);
      await createCurrencySpecificAmountField(
        currency,
        categoryId,
        sheetName,
        start,
        end,
      );
    }

    // Create currency-specific budget field (for budget amounts)
    if (month) {
      const budgetFieldName = `budget-by-currency-${currency}-${categoryId}`;
      const budgetFullName = `${sheetName}!${budgetFieldName}`;
      console.log('Checking budget field:', budgetFullName);
      const hasBudgetField = sheet.get().hasCell(budgetFullName);
      console.log('Budget field exists:', hasBudgetField);
      if (!hasBudgetField) {
        console.log('Creating currency-specific budget field:', budgetFullName);
        await createCurrencySpecificBudgetField(
          currency,
          categoryId,
          sheetName,
          month,
        );
      }
    }
  }
}

// Function to update all existing currency-specific fields for a category
function updateCurrencySpecificFields(categoryId, sheetName) {
  // Find all currency-specific fields for this category by checking the spreadsheet nodes
  const allNodes = sheet.get().getNodes();
  const currencyFieldPattern = new RegExp(
    `^${sheetName}!sum-amount-by-currency-(.+)-${categoryId}$`,
  );

  for (const [nodeName] of allNodes) {
    const match = nodeName.match(currencyFieldPattern);
    if (match) {
      // Recompute this currency-specific field
      sheet.get().recompute(nodeName);
    }
  }
}

async function handleAccountChange(months, oldValue, newValue) {
  if (!oldValue || oldValue.offbudget !== newValue.offbudget) {
    const rows = db.runQuery<Pick<db.DbTransaction, 'category'>>(
      `
        SELECT DISTINCT(category) as category FROM transactions
        WHERE acct = ?
      `,
      [newValue.id],
      true,
    );

    months.forEach(month => {
      const sheetName = monthUtils.sheetForMonth(month);

      rows.forEach(row => {
        sheet
          .get()
          .recompute(resolveName(sheetName, 'sum-amount-' + row.category));
      });
    });
  }
}

// Update currency amounts for a category in a given month
export async function updateCurrencyAmounts(
  categoryId: string,
  sheetName: string,
  month: string,
) {
  const { start, end } = monthUtils.bounds(month);

  // Get the user's default currency
  const { getDefaultCurrency } = await import('../currency/prefs');
  const defaultCurrency = await getDefaultCurrency();

  // Query transactions grouped by currency for this category and month
  const rows = db.runQuery<{
    currency: string | null;
    amount: number;
  }>(
    `SELECT
       COALESCE(t.original_currency, a.currency, '${defaultCurrency}') as currency,
       SUM(t.amount) as amount
     FROM v_transactions_internal_alive t
       LEFT JOIN accounts a ON a.id = t.account
     WHERE t.date >= ${start} AND t.date <= ${end}
       AND category = '${categoryId}' AND a.offbudget = 0
     GROUP BY COALESCE(t.original_currency, a.currency, '${defaultCurrency}')`,
    [],
    true,
  );

  // Convert to JSON object { currency: amount }
  const currencyAmounts: Record<string, number> = {};
  rows.forEach(row => {
    if (row.currency && row.amount !== 0) {
      currencyAmounts[row.currency] = row.amount;
    }
  });

  // Update the spreadsheet value
  const cellName = `sum-amount-by-currency-${categoryId}`;
  sheet
    .get()
    .set(resolveName(sheetName, cellName), JSON.stringify(currencyAmounts));
}

function handleTransactionChange(transaction, changedFields) {
  if (
    (changedFields.has('date') ||
      changedFields.has('acct') ||
      changedFields.has('amount') ||
      changedFields.has('category') ||
      changedFields.has('tombstone') ||
      changedFields.has('isParent')) &&
    transaction.date &&
    transaction.category
  ) {
    const month = monthUtils.monthFromDate(db.fromDateRepr(transaction.date));
    const sheetName = monthUtils.sheetForMonth(month);

    sheet
      .get()
      .recompute(resolveName(sheetName, 'sum-amount-' + transaction.category));

    // Also update the currency amounts for multi-currency support
    updateCurrencyAmounts(transaction.category, sheetName, month).catch(
      error => {
        console.error('Failed to update currency amounts:', error);
      },
    );

    // Update individual currency-specific fields if they exist
    updateCurrencySpecificFields(transaction.category, sheetName);
  }
}

function handleCategoryMappingChange(months, oldValue, newValue) {
  months.forEach(month => {
    const sheetName = monthUtils.sheetForMonth(month);
    if (oldValue) {
      sheet
        .get()
        .recompute(resolveName(sheetName, 'sum-amount-' + oldValue.transferId));
    }
    sheet
      .get()
      .recompute(resolveName(sheetName, 'sum-amount-' + newValue.transferId));
  });
}

function handleBudgetMonthChange(budget) {
  const sheetName = monthUtils.sheetForMonth(budget.id);
  sheet.get().set(`${sheetName}!buffered`, budget.buffered);
}

function handleBudgetChange(budget) {
  if (budget.category) {
    const sheetName = monthUtils.sheetForMonth(budget.month.toString());
    sheet
      .get()
      .set(`${sheetName}!budget-${budget.category}`, budget.amount || 0);
    sheet
      .get()
      .set(
        `${sheetName}!carryover-${budget.category}`,
        budget.carryover === 1 ? true : false,
      );
    sheet.get().set(`${sheetName}!goal-${budget.category}`, budget.goal);
    sheet
      .get()
      .set(`${sheetName}!long-goal-${budget.category}`, budget.long_goal);
  }
}

export async function triggerBudgetChanges(oldValues, newValues) {
  const { createdMonths = new Set() } = sheet.get().meta();
  const budgetType = getBudgetType();
  sheet.startTransaction();

  try {
    for (const [table, items] of newValues) {
      const old = oldValues.get(table);
      type RowValue = { id: string };
      const iterator: Iterable<RowValue> =
        items instanceof Map
          ? (items.values() as Iterable<RowValue>)
          : (items as RowValue[]);

      for (const newValue of iterator) {
        const oldValue = old && old.get(newValue.id);

        if (table === 'zero_budget_months') {
          handleBudgetMonthChange(newValue);
        } else if (table === 'zero_budgets' || table === 'reflect_budgets') {
          handleBudgetChange(newValue);
        } else if (table === 'transactions') {
          const changed = new Set(
            Object.keys(getChangedValues(oldValue || {}, newValue) || {}),
          );

          if (oldValue) {
            handleTransactionChange(oldValue, changed);
          }
          handleTransactionChange(newValue, changed);

          // Additional envelope-specific transaction handling
          if (budgetType === 'envelope') {
            if (oldValue) {
              envelopeBudget.handleTransactionChange(
                createdMonths,
                oldValue,
                changed,
              );
            }
            envelopeBudget.handleTransactionChange(
              createdMonths,
              newValue,
              changed,
            );
          }
        } else if (table === 'category_mapping') {
          handleCategoryMappingChange(createdMonths, oldValue, newValue);
        } else if (table === 'categories') {
          if (budgetType === 'envelope') {
            envelopeBudget.handleCategoryChange(
              createdMonths,
              oldValue,
              newValue,
            );
          } else {
            report.handleCategoryChange(createdMonths, oldValue, newValue);
          }
        } else if (table === 'category_groups') {
          if (budgetType === 'envelope') {
            envelopeBudget.handleCategoryGroupChange(
              createdMonths,
              oldValue,
              newValue,
            );
          } else {
            report.handleCategoryGroupChange(createdMonths, oldValue, newValue);
          }
        } else if (table === 'accounts') {
          await handleAccountChange(createdMonths, oldValue, newValue);

          // Additional envelope-specific account handling
          if (budgetType === 'envelope') {
            await envelopeBudget.handleAccountChange(
              createdMonths,
              oldValue,
              newValue,
            );
          }
        }
      }
    }
  } finally {
    sheet.endTransaction();
  }
}

export async function doTransfer(categoryIds, transferId) {
  const { createdMonths: months } = sheet.get().meta();

  [...months].forEach(month => {
    const totalValue = categoryIds
      .map(id => {
        return budgetActions.getBudget({ month, category: id });
      })
      .reduce((total, value) => total + value, 0);

    const transferValue = budgetActions.getBudget({
      month,
      category: transferId,
    });

    budgetActions.setBudget({
      month,
      category: transferId,
      amount: totalValue + transferValue,
    });
  });
}

export async function createBudget(months) {
  const { data: groups }: { data: CategoryGroupEntity[] } = await aqlQuery(
    q('category_groups').select('*'),
  );
  const categories = groups.flatMap(group => group.categories);

  sheet.startTransaction();
  const meta = sheet.get().meta();
  meta.createdMonths = meta.createdMonths || new Set();

  const budgetType = getBudgetType();

  if (budgetType === 'envelope') {
    envelopeBudget.createBudget(meta, categories, months);
  }

  for (const month of months) {
    if (!meta.createdMonths.has(month)) {
      const prevMonth = monthUtils.prevMonth(month);
      const { start, end } = monthUtils.bounds(month);
      const sheetName = monthUtils.sheetForMonth(month);
      const prevSheetName = monthUtils.sheetForMonth(prevMonth);

      for (const cat of categories) {
        await createCategory(cat, sheetName, prevSheetName, start, end);
      }
      groups.forEach(group => {
        if (budgetType === 'envelope') {
          envelopeBudget.createCategoryGroup(group, sheetName);
        } else {
          report.createCategoryGroup(group, sheetName);
        }
      });

      if (budgetType === 'envelope') {
        envelopeBudget.createSummary(
          groups,
          categories,
          prevSheetName,
          sheetName,
        );
      } else {
        report.createSummary(groups, sheetName);
      }

      meta.createdMonths.add(month);
    }
  }

  sheet.get().setMeta(meta);
  sheet.endTransaction();

  // Wait for the spreadsheet to finish computing. Normally this won't
  // do anything (as values are cached) but on first run this need to
  // show the loading screen while it initially sets up.
  await sheet.waitOnSpreadsheet();
}

export async function createAllBudgets() {
  const earliestTransaction = await db.first<db.DbTransaction>(
    'SELECT * FROM transactions WHERE isChild=0 AND date IS NOT NULL ORDER BY date ASC LIMIT 1',
  );
  const earliestDate =
    earliestTransaction && db.fromDateRepr(earliestTransaction.date);
  const currentMonth = monthUtils.currentMonth();

  // Get the range based off of the earliest transaction and the
  // current month. If no transactions currently exist the current
  // month is also used as the starting month
  const { start, end, range } = getBudgetRange(
    earliestDate || currentMonth,
    currentMonth,
  );

  const meta = sheet.get().meta();
  const createdMonths = meta.createdMonths || new Set();
  const newMonths = range.filter(m => !createdMonths.has(m));

  if (newMonths.length > 0) {
    await createBudget(range);
  }

  return { start, end };
}

export async function setType(type) {
  const meta = sheet.get().meta();
  if (type === meta.budgetType) {
    return;
  }

  meta.budgetType = type;
  meta.createdMonths = new Set();

  // Go through and force all the cells to be recomputed
  const nodes = sheet.get().getNodes();
  db.transaction(() => {
    for (const name of nodes.keys()) {
      const [sheetName, cellName] = name.split('!');
      if (sheetName.match(/^budget\d+/)) {
        sheet.get().deleteCell(sheetName, cellName);
      }
    }
  });

  sheet.get().startCacheBarrier();
  sheet.loadUserBudgets(db);
  const bounds = await createAllBudgets();
  sheet.get().endCacheBarrier();

  return bounds;
}
