// @ts-strict-ignore
import { getCurrency } from '../../shared/currency';
import * as monthUtils from '../../shared/months';
import { safeNumber } from '../../shared/util';
import * as db from '../db';
import * as sheet from '../sheet';
import { resolveName } from '../spreadsheet/util';

import {
  createCategory as createCategoryFromBase,
  updateCurrencyAmounts,
} from './base';
import { number, sumAmounts, flatten2, unflatten2 } from './util';

// Helper function to get all currencies from on-budget accounts (async)
export async function getOnBudgetAccountCurrencies(): Promise<string[]> {
  const { getDefaultCurrency } = await import('../currency/prefs');
  const defaultCurrency = await getDefaultCurrency();

  const accounts = (await db.all(
    'SELECT DISTINCT currency FROM accounts WHERE offbudget = 0 AND tombstone = 0 AND closed = 0',
  )) as Array<{ currency: string | null }>;

  const currencies = new Set<string>();
  accounts.forEach(account => {
    // Use default currency if account currency is null/empty
    const currency = account.currency || defaultCurrency;
    currencies.add(currency);
  });

  return Array.from(currencies).sort((a, b) => {
    if (a === defaultCurrency && b !== defaultCurrency) return -1;
    if (a !== defaultCurrency && b === defaultCurrency) return 1;
    return a.localeCompare(b);
  });
}

// Helper function to get all currencies from on-budget accounts (sync)
function getOnBudgetAccountCurrenciesSync(): string[] {
  // Get default currency synchronously from preferences
  const defaultCurrencyRows = db.runQuery<{ value: string }>(
    'SELECT value FROM preferences WHERE id = ?',
    ['defaultCurrencyCode'],
    true,
  );
  const defaultCurrency =
    (defaultCurrencyRows[0] && defaultCurrencyRows[0].value) || 'USD';

  const accounts = db.runQuery<{ currency: string | null }>(
    'SELECT DISTINCT currency FROM accounts WHERE offbudget = 0 AND tombstone = 0 AND closed = 0',
    [],
    true,
  );

  const currencies = new Set<string>();
  accounts.forEach(account => {
    const currency = account.currency || defaultCurrency;
    currencies.add(currency);
  });

  return Array.from(currencies).sort((a, b) => {
    if (a === defaultCurrency && b !== defaultCurrency) return -1;
    if (a !== defaultCurrency && b === defaultCurrency) return 1;
    return a.localeCompare(b);
  });
}

// Per-update-cycle memoization for currency list (cache-free across cycles)
let currencyListMemo: string[] | null = null;

export function beginCurrencyUpdateCycle(): void {
  currencyListMemo = null;
}

function getOnBudgetCurrenciesForCurrentCycle(): string[] {
  if (!currencyListMemo) {
    currencyListMemo = getOnBudgetAccountCurrenciesSync();
  }
  return currencyListMemo;
}

// Function to ensure all on-budget currencies are included in result

// Function to clean up currencies that are no longer in use
// This removes currencies from the amounts object if they are not in the set of
// currently on-budget account currencies, and ensures all valid currencies exist.
function cleanupUnusedCurrencies(
  currencyAmounts: Record<string, number>,
): Record<string, number> {
  const result: Record<string, number> = {};
  const onBudgetCurrencies = getOnBudgetCurrenciesForCurrentCycle();
  const validCurrencies = new Set(onBudgetCurrencies);

  // Only keep currencies that are still valid and have non-zero values
  Object.entries(currencyAmounts).forEach(([currency, amount]) => {
    if (validCurrencies.has(currency) && amount !== 0) {
      result[currency] = amount;
    }
  });

  // Add any missing valid currencies with 0 values
  onBudgetCurrencies.forEach(currency => {
    if (!(currency in result)) {
      result[currency] = 0;
    }
  });

  return result;
}

function getBlankSheet(months) {
  const blankMonth = monthUtils.prevMonth(months[0]);
  return monthUtils.sheetForMonth(blankMonth);
}

export function createBlankCategory(cat, months) {
  if (months.length > 0) {
    const sheetName = getBlankSheet(months);
    sheet.get().createStatic(sheetName, `carryover-${cat.id}`, false);
    sheet.get().createStatic(sheetName, `leftover-${cat.id}`, 0);
    sheet.get().createStatic(sheetName, `leftover-pos-${cat.id}`, 0);
  }
}

function createBlankMonth(categories, sheetName, months) {
  sheet.get().createStatic(sheetName, 'is-blank', true);
  sheet.get().createStatic(sheetName, 'to-budget', 0);
  sheet.get().createStatic(sheetName, 'buffered', 0);

  categories.forEach(cat => createBlankCategory(cat, months));
}

export function createCategory(cat, sheetName, prevSheetName) {
  if (!cat.is_income) {
    sheet.get().createStatic(sheetName, `budget-${cat.id}`, 0);

    // This makes the app more robust by "fixing up" null budget values.
    // Those should not be allowed, but in case somehow a null value
    // ends up there, we are resilient to it. Preferrably the
    // spreadsheet would have types and be more strict about what is
    // allowed to be set.
    if (sheet.get().getCellValue(sheetName, `budget-${cat.id}`) == null) {
      sheet.get().set(resolveName(sheetName, `budget-${cat.id}`), 0);
    }

    sheet.get().createStatic(sheetName, `carryover-${cat.id}`, false);

    sheet.get().createDynamic(sheetName, `leftover-${cat.id}`, {
      initialValue: 0,
      dependencies: [
        `budget-${cat.id}`,
        `sum-amount-${cat.id}`,
        `${prevSheetName}!carryover-${cat.id}`,
        `${prevSheetName}!leftover-${cat.id}`,
        `${prevSheetName}!leftover-pos-${cat.id}`,
      ],
      run: (budgeted, spent, prevCarryover, prevLeftover, prevLeftoverPos) => {
        return safeNumber(
          number(budgeted) +
            number(spent) +
            (prevCarryover ? number(prevLeftover) : number(prevLeftoverPos)),
        );
      },
    });

    sheet.get().createDynamic(sheetName, 'leftover-pos-' + cat.id, {
      initialValue: 0,
      dependencies: [`leftover-${cat.id}`],
      run: leftover => {
        return leftover < 0 ? 0 : leftover;
      },
    });
  }
}

export function createCategoryGroup(group, sheetName) {
  sheet.get().createDynamic(sheetName, 'group-sum-amount-' + group.id, {
    initialValue: 0,
    dependencies: group.categories.map(cat => `sum-amount-${cat.id}`),
    run: sumAmounts,
  });

  if (!group.is_income) {
    sheet.get().createDynamic(sheetName, 'group-budget-' + group.id, {
      initialValue: 0,
      dependencies: group.categories.map(cat => `budget-${cat.id}`),
      run: sumAmounts,
    });

    sheet.get().createDynamic(sheetName, 'group-leftover-' + group.id, {
      initialValue: 0,
      dependencies: group.categories.map(cat => `leftover-${cat.id}`),
      run: sumAmounts,
    });
  }
}

export function createSummary(groups, categories, prevSheetName, sheetName) {
  const _incomeGroup = groups.filter(group => group.is_income)[0];
  const expenseCategories = categories.filter(cat => !cat.is_income);
  const incomeCategories = categories.filter(cat => cat.is_income);

  sheet.get().createStatic(sheetName, 'buffered', 0);

  sheet.get().createDynamic(sheetName, 'from-last-month', {
    initialValue: 0,
    dependencies: [
      `${prevSheetName}!to-budget`,
      `${prevSheetName}!buffered-selected`,
    ],
    run: (toBudget, buffered) =>
      safeNumber(number(toBudget) + number(buffered)),
  });

  // Multi-currency aware group income total for `total-income`
  // Sums all income category amounts by currency, converts to base, and sums
  sheet.get().createDynamic(sheetName, 'total-income', {
    initialValue: 0,
    dependencies: incomeCategories.map(
      cat => `sum-amount-by-currency-${cat.id}`,
    ),
    run: (...currencyJsons) => {
      // currencyJsons: each is a JSON string { [currency]: amount }
      // Note: For now, we sum in integer amounts without currency conversion
      // This should be adequate for most use cases where same currency is used
      let total = 0;
      for (const json of currencyJsons) {
        if (!json) continue;
        let currencyAmounts;
        try {
          currencyAmounts = JSON.parse(String(json));
        } catch (e) {
          continue;
        }
        for (const [_currency, amount] of Object.entries(currencyAmounts)) {
          // For now, just sum all amounts as integers
          // TODO: Implement proper currency conversion when we have cached exchange rates
          total += Number(amount);
        }
      }
      return total;
    },
  });

  sheet.get().createDynamic(sheetName, 'available-funds', {
    initialValue: 0,
    dependencies: ['total-income', 'from-last-month'],
    run: (income, fromLastMonth) =>
      safeNumber(number(income) + number(fromLastMonth)),
  });

  sheet.get().createDynamic(sheetName, 'last-month-overspent', {
    initialValue: 0,
    dependencies: flatten2(
      expenseCategories.map(cat => [
        `${prevSheetName}!leftover-${cat.id}`,
        `${prevSheetName}!carryover-${cat.id}`,
      ]),
    ),
    run: (...data) => {
      data = unflatten2(data);
      return safeNumber(
        data.reduce((total, [leftover, carryover]) => {
          if (carryover) {
            return total;
          }
          return total + Math.min(0, number(leftover));
        }, 0),
      );
    },
  });

  sheet.get().createDynamic(sheetName, 'total-budgeted', {
    initialValue: 0,
    dependencies: groups
      .filter(group => !group.is_income)
      .map(group => `group-budget-${group.id}`),
    run: (...amounts) => {
      // Negate budgeted amount
      return -sumAmounts(...amounts);
    },
  });

  sheet.get().createDynamic(sheetName, 'buffered', { initialValue: 0 });
  sheet.get().createDynamic(sheetName, 'buffered-auto', {
    initialValue: 0,
    dependencies: flatten2(
      incomeCategories.map(c => [
        `${sheetName}!sum-amount-${c.id}`,
        `${sheetName}!carryover-${c.id}`,
      ]),
    ),
    run: (...data) => {
      data = unflatten2(data);
      return safeNumber(
        data.reduce((total, [sumAmount, carryover]) => {
          if (carryover) {
            return total + sumAmount;
          }
          return total;
        }, 0),
      );
    },
  });
  sheet.get().createDynamic(sheetName, 'buffered-selected', {
    initialValue: 0,
    dependencies: [`${sheetName}!buffered`, `${sheetName}!buffered-auto`],
    run: (man, auto) => {
      if (man !== 0) {
        return man;
      }
      return auto;
    },
  });

  sheet.get().createDynamic(sheetName, 'to-budget', {
    initialValue: 0,
    dependencies: [
      'available-funds',
      'last-month-overspent',
      'total-budgeted',
      'buffered-selected',
    ],
    run: (available, lastOverspent, totalBudgeted, buffered) => {
      return safeNumber(
        number(available) +
          number(lastOverspent) +
          number(totalBudgeted) -
          number(buffered),
      );
    },
  });

  // Create the multi-currency fields and populate them
  // Initialize with calculated values when transactions change
  updateToBudgetByCurrency(sheetName, categories);
  updateAvailableFundsByCurrency(sheetName, categories);
  updateTotalBudgetedByCurrency(sheetName, categories);
  updateLastMonthOverspentByCurrency(sheetName, categories, prevSheetName);
  updateBufferedSelectedByCurrency(sheetName, categories);

  sheet.get().createDynamic(sheetName, 'total-spent', {
    initialValue: 0,
    dependencies: groups
      .filter(group => !group.is_income)
      .map(group => `group-sum-amount-${group.id}`),
    run: sumAmounts,
  });

  sheet.get().createDynamic(sheetName, 'total-leftover', {
    initialValue: 0,
    dependencies: groups
      .filter(group => !group.is_income)
      .map(group => `group-leftover-${group.id}`),
    run: sumAmounts,
  });
}

export function createBudget(meta, categories, months) {
  // The spreadsheet is now strict - so we need to fill in some
  // default values for the month before the first month. Only do this
  // if it doesn't already exist
  const blankSheet = getBlankSheet(months);
  if (meta.blankSheet !== blankSheet) {
    sheet.get().clearSheet(meta.blankSheet);
    createBlankMonth(categories, blankSheet, months);
    meta.blankSheet = blankSheet;
  }
}

export function handleCategoryChange(months, oldValue, newValue) {
  function addDeps(sheetName, groupId, catId) {
    sheet
      .get()
      .addDependencies(sheetName, `group-sum-amount-${groupId}`, [
        `sum-amount-${catId}`,
      ]);
    sheet
      .get()
      .addDependencies(sheetName, `group-budget-${groupId}`, [
        `budget-${catId}`,
      ]);
    sheet
      .get()
      .addDependencies(sheetName, `group-leftover-${groupId}`, [
        `leftover-${catId}`,
      ]);
  }

  function removeDeps(sheetName, groupId, catId) {
    sheet
      .get()
      .removeDependencies(sheetName, `group-sum-amount-${groupId}`, [
        `sum-amount-${catId}`,
      ]);
    sheet
      .get()
      .removeDependencies(sheetName, `group-budget-${groupId}`, [
        `budget-${catId}`,
      ]);
    sheet
      .get()
      .removeDependencies(sheetName, `group-leftover-${groupId}`, [
        `leftover-${catId}`,
      ]);
  }

  if (oldValue && oldValue.tombstone === 0 && newValue.tombstone === 1) {
    const id = newValue.id;
    const groupId = newValue.cat_group;

    months.forEach(month => {
      const sheetName = monthUtils.sheetForMonth(month);
      removeDeps(sheetName, groupId, id);
    });
  } else if (
    newValue.tombstone === 0 &&
    (!oldValue || oldValue.tombstone === 1)
  ) {
    createBlankCategory(newValue, months);

    months.forEach(month => {
      const prevMonth = monthUtils.prevMonth(month);
      const prevSheetName = monthUtils.sheetForMonth(prevMonth);
      const sheetName = monthUtils.sheetForMonth(month);
      const { start, end } = monthUtils.bounds(month);

      createCategoryFromBase(newValue, sheetName, prevSheetName, start, end);

      const id = newValue.id;
      const groupId = newValue.cat_group;

      sheet
        .get()
        .addDependencies(sheetName, 'last-month-overspent', [
          `${prevSheetName}!leftover-${id}`,
          `${prevSheetName}!carryover-${id}`,
        ]);

      addDeps(sheetName, groupId, id);
      if (newValue.is_income) {
        sheet
          .get()
          .addDependencies(
            sheetName,
            'buffered-auto',
            flatten2([
              `${sheetName}!sum-amount-${id}`,
              `${sheetName}!carryover-${id}`,
            ]),
          );
      }
    });

    // Update multi-currency fields when categories change
    const allCategories = db.runQuery(
      'SELECT * FROM categories WHERE tombstone = 0',
      [],
      true,
    );
    months.forEach(month => {
      const sheetName = monthUtils.sheetForMonth(month);
      updateToBudgetByCurrency(sheetName, allCategories);
      updateAvailableFundsByCurrency(sheetName, allCategories);
      updateTotalBudgetedByCurrency(sheetName, allCategories);
      updateLastMonthOverspentByCurrency(sheetName, allCategories);
      updateBufferedSelectedByCurrency(sheetName, allCategories);
    });
  } else if (oldValue && oldValue.cat_group !== newValue.cat_group) {
    // The category moved so we need to update the dependencies
    const id = newValue.id;

    months.forEach(month => {
      const sheetName = monthUtils.sheetForMonth(month);
      removeDeps(sheetName, oldValue.cat_group, id);
      addDeps(sheetName, newValue.cat_group, id);
    });

    // Update multi-currency fields when categories move
    const allCategories = db.runQuery(
      'SELECT * FROM categories WHERE tombstone = 0',
      [],
      true,
    );
    months.forEach(month => {
      const sheetName = monthUtils.sheetForMonth(month);
      updateToBudgetByCurrency(sheetName, allCategories);
      updateAvailableFundsByCurrency(sheetName, allCategories);
      updateTotalBudgetedByCurrency(sheetName, allCategories);
      updateLastMonthOverspentByCurrency(sheetName, allCategories);
      updateBufferedSelectedByCurrency(sheetName, allCategories);
    });
  } else if (
    oldValue &&
    (oldValue.is_income !== newValue.is_income ||
      oldValue.name !== newValue.name)
  ) {
    // Update multi-currency fields when categories are modified
    const allCategories = db.runQuery(
      'SELECT * FROM categories WHERE tombstone = 0',
      [],
      true,
    );
    months.forEach(month => {
      const sheetName = monthUtils.sheetForMonth(month);
      updateToBudgetByCurrency(sheetName, allCategories);
      updateAvailableFundsByCurrency(sheetName, allCategories);
      updateTotalBudgetedByCurrency(sheetName, allCategories);
      updateLastMonthOverspentByCurrency(sheetName, allCategories);
      updateBufferedSelectedByCurrency(sheetName, allCategories);
    });
  }
}

export function handleCategoryGroupChange(months, oldValue, newValue) {
  function addDeps(sheetName, groupId) {
    sheet
      .get()
      .addDependencies(sheetName, 'total-budgeted', [
        `group-budget-${groupId}`,
      ]);
    sheet
      .get()
      .addDependencies(sheetName, 'total-spent', [
        `group-sum-amount-${groupId}`,
      ]);
    sheet
      .get()
      .addDependencies(sheetName, 'total-leftover', [
        `group-leftover-${groupId}`,
      ]);
  }

  function removeDeps(sheetName, groupId) {
    sheet
      .get()
      .removeDependencies(sheetName, 'total-budgeted', [
        `group-budget-${groupId}`,
      ]);
    sheet
      .get()
      .removeDependencies(sheetName, 'total-spent', [
        `group-sum-amount-${groupId}`,
      ]);
    sheet
      .get()
      .removeDependencies(sheetName, 'total-leftover', [
        `group-leftover-${groupId}`,
      ]);
  }

  if (newValue.tombstone === 1 && oldValue && oldValue.tombstone === 0) {
    const id = newValue.id;
    months.forEach(month => {
      const sheetName = monthUtils.sheetForMonth(month);
      removeDeps(sheetName, id);
    });
  } else if (
    newValue.tombstone === 0 &&
    (!oldValue || oldValue.tombstone === 1)
  ) {
    const group = newValue;

    if (!group.is_income) {
      months.forEach(month => {
        const sheetName = monthUtils.sheetForMonth(month);

        // Dirty, dirty hack. These functions should not be async, but this is
        // OK because we're leveraging the sync nature of queries. Ideally we
        // wouldn't be querying here. But I think we have to. At least for now
        // we do
        const categories = db.runQuery(
          'SELECT * FROM categories WHERE tombstone = 0 AND cat_group = ?',
          [group.id],
          true,
        );
        createCategoryGroup({ ...group, categories }, sheetName);

        addDeps(sheetName, group.id);
      });
    }
  }
}

export async function handleAccountChange(months, oldValue, newValue) {
  // Check if this account change affects budget calculations
  // Only trigger updates for changes that actually impact the budget
  const shouldUpdate =
    // New account being added that is on-budget
    (!oldValue && newValue.offbudget === 0 && newValue.closed === 0) ||
    // Existing account's budget status changed
    (oldValue && oldValue.offbudget !== newValue.offbudget) ||
    // Existing account was closed/opened
    (oldValue && oldValue.closed !== newValue.closed) ||
    // Existing account's currency changed
    (oldValue && oldValue.currency !== newValue.currency) ||
    // Account being deleted/tombstoned
    (oldValue && oldValue.tombstone !== newValue.tombstone);

  if (shouldUpdate) {
    // Start a new memoization cycle for currency list used in this update
    beginCurrencyUpdateCycle();
    console.log('DEBUG: Account change affects budget', {
      oldValue,
      newValue,
    });

    // For new accounts being added, we only need to update Available Funds
    // since that's the only field that depends on the currency list
    if (!oldValue) {
      console.log('DEBUG: New account added, updating only Available Funds');

      // Get all categories for the update
      const allCategories = db.runQuery(
        'SELECT * FROM categories WHERE tombstone = 0',
        [],
        true,
      ) as Array<{
        id: string;
        is_income: boolean;
        tombstone: number;
        name?: string;
      }>;

      // Update only Available Funds and To Budget for all months
      months.forEach(month => {
        const sheetName = monthUtils.sheetForMonth(month);
        updateAvailableFundsByCurrency(sheetName, allCategories);
        updateToBudgetByCurrency(sheetName, allCategories);

        // Trigger recalculation of main fields
        sheet.get().recompute(resolveName(sheetName, 'available-funds'));
        sheet.get().recompute(resolveName(sheetName, 'to-budget'));
      });

      return;
    }

    // For account deletion, we need to do a full update to clean up unused currencies
    if (oldValue && newValue.tombstone === 1) {
      console.log(
        'DEBUG: Account deleted, doing full update to clean up currencies',
      );

      // Get all categories for the update
      const allCategories = db.runQuery(
        'SELECT * FROM categories WHERE tombstone = 0',
        [],
        true,
      ) as Array<{
        id: string;
        is_income: boolean;
        tombstone: number;
        name?: string;
      }>;

      // Do full update for all months to clean up unused currencies
      for (const month of months) {
        const sheetName = monthUtils.sheetForMonth(month);

        // Get all categories that had transactions in this deleted account
        const affectedCategories = db.runQuery<{ category: string }>(
          'SELECT DISTINCT category FROM transactions WHERE acct = ? AND category IS NOT NULL',
          [newValue.id],
          true,
        );

        // Update currency amounts for all affected categories
        const updatePromises = affectedCategories.map(row =>
          updateCurrencyAmounts(row.category, sheetName, month).catch(error => {
            console.error(
              `Failed to update currency amounts for category ${row.category} after account deletion:`,
              error,
            );
          }),
        );

        // Wait for currency updates to complete before updating derived fields
        await Promise.all(updatePromises);

        // Update all the envelope-specific multi-currency fields
        // This will clean up any currencies that are no longer in use
        updateTotalBudgetedByCurrency(sheetName, allCategories);
        updateLastMonthOverspentByCurrency(sheetName, allCategories);
        updateBufferedSelectedByCurrency(sheetName, allCategories);
        updateAvailableFundsByCurrency(sheetName, allCategories);
        updateToBudgetByCurrency(sheetName, allCategories);

        // Also trigger recalculation of the main budget fields
        sheet.get().recompute(resolveName(sheetName, 'available-funds'));
        sheet.get().recompute(resolveName(sheetName, 'to-budget'));
        sheet.get().recompute(resolveName(sheetName, 'total-budgeted'));
        sheet.get().recompute(resolveName(sheetName, 'last-month-overspent'));
        sheet.get().recompute(resolveName(sheetName, 'buffered-selected'));
      }

      return;
    }

    // For existing account changes, do full update
    beginCurrencyUpdateCycle();
    console.log('DEBUG: Existing account changed, doing full update');

    // Get all categories for the update
    const allCategories = db.runQuery(
      'SELECT * FROM categories WHERE tombstone = 0',
      [],
      true,
    ) as Array<{
      id: string;
      is_income: boolean;
      tombstone: number;
      name?: string;
    }>;

    // Update multi-currency fields for all affected months
    // Account changes can affect all months, so we update all created months
    for (const month of months) {
      const sheetName = monthUtils.sheetForMonth(month);

      // If the account's budget status or currency changed, we need to update
      // currency amounts for all categories that have transactions in this account
      if (
        oldValue.offbudget !== newValue.offbudget ||
        oldValue.currency !== newValue.currency ||
        oldValue.closed !== newValue.closed
      ) {
        // Get all categories that have transactions in this account
        const affectedCategories = db.runQuery<{ category: string }>(
          'SELECT DISTINCT category FROM transactions WHERE acct = ? AND category IS NOT NULL',
          [newValue.id],
          true,
        );

        // Update currency amounts for all affected categories
        const updatePromises = affectedCategories.map(row =>
          updateCurrencyAmounts(row.category, sheetName, month).catch(error => {
            console.error(
              `Failed to update currency amounts for category ${row.category} after account change:`,
              error,
            );
          }),
        );

        // Wait for currency updates to complete before updating derived fields
        await Promise.all(updatePromises);
      }

      // Update all the envelope-specific multi-currency fields
      // These must be updated in the correct order since some depend on others
      updateTotalBudgetedByCurrency(sheetName, allCategories);
      updateLastMonthOverspentByCurrency(sheetName, allCategories);
      updateBufferedSelectedByCurrency(sheetName, allCategories);
      updateAvailableFundsByCurrency(sheetName, allCategories);
      updateToBudgetByCurrency(sheetName, allCategories);

      // Also trigger recalculation of the main budget fields that the UI depends on
      // This ensures the UI reflects the updated values immediately
      sheet.get().recompute(resolveName(sheetName, 'available-funds'));
      sheet.get().recompute(resolveName(sheetName, 'to-budget'));
      sheet.get().recompute(resolveName(sheetName, 'total-budgeted'));
      sheet.get().recompute(resolveName(sheetName, 'last-month-overspent'));
      sheet.get().recompute(resolveName(sheetName, 'buffered-selected'));
    }
  } else {
    console.log(
      'DEBUG: Account change does not affect budget, skipping update',
      { oldValue, newValue },
    );
  }
}

export function handleTransactionChange(months, transaction, changedFields) {
  // Check if this transaction affects the budget calculations
  // This includes transactions with categories, deleted transactions (tombstone),
  // and transactions that had their category/amount/date changed
  if (
    changedFields &&
    (changedFields.has('amount') ||
      changedFields.has('category') ||
      changedFields.has('date') ||
      changedFields.has('tombstone'))
  ) {
    // Start a new memoization cycle for this transaction's derived updates
    beginCurrencyUpdateCycle();
    // Get all categories for the update
    const allCategories = db.runQuery(
      'SELECT * FROM categories WHERE tombstone = 0',
      [],
      true,
    ) as Array<{
      id: string;
      is_income: boolean;
      tombstone: number;
      name?: string;
    }>;

    // Update multi-currency fields for the affected month
    const month = monthUtils.monthFromDate(db.fromDateRepr(transaction.date));
    const sheetName = monthUtils.sheetForMonth(month);

    // First, ensure currency amounts are updated for all affected categories
    // This is crucial because the multi-currency calculations depend on these fields
    const categoriesToUpdate = new Set<string>();

    // Always update the transaction's category if it exists
    if (transaction.category) {
      categoriesToUpdate.add(transaction.category);
    }

    // For income transactions, we need to update all income categories
    // because available funds calculation depends on all income
    const incomeCategories = allCategories.filter(
      cat => cat.is_income && !cat.tombstone,
    );
    incomeCategories.forEach(cat => categoriesToUpdate.add(cat.id));

    // Update currency amounts for all affected categories before calculating derived values
    // We need to make this synchronous to ensure proper ordering
    const updatePromises = Array.from(categoriesToUpdate).map(categoryId =>
      updateCurrencyAmounts(categoryId, sheetName, month).catch(error => {
        console.error(
          `Failed to update currency amounts for category ${categoryId}:`,
          error,
        );
      }),
    );

    // Wait for all currency amounts to be updated before updating derived fields
    Promise.all(updatePromises)
      .then(() => {
        // Now update all the envelope-specific multi-currency fields
        // These must be updated in the correct order since some depend on others
        updateTotalBudgetedByCurrency(sheetName, allCategories);
        updateLastMonthOverspentByCurrency(sheetName, allCategories);
        updateBufferedSelectedByCurrency(sheetName, allCategories);
        updateAvailableFundsByCurrency(sheetName, allCategories);
        updateToBudgetByCurrency(sheetName, allCategories);

        // Also trigger recalculation of the main budget fields that the UI depends on
        // This ensures the UI reflects the updated values immediately
        sheet.get().recompute(resolveName(sheetName, 'available-funds'));
        sheet.get().recompute(resolveName(sheetName, 'to-budget'));
        sheet.get().recompute(resolveName(sheetName, 'total-budgeted'));
        sheet.get().recompute(resolveName(sheetName, 'last-month-overspent'));
        sheet.get().recompute(resolveName(sheetName, 'buffered-selected'));
      })
      .catch(error => {
        console.error(
          'Failed to update envelope multi-currency fields:',
          error,
        );
        // Still try to update the fields even if some currency updates failed
        updateTotalBudgetedByCurrency(sheetName, allCategories);
        updateLastMonthOverspentByCurrency(sheetName, allCategories);
        updateBufferedSelectedByCurrency(sheetName, allCategories);
        updateAvailableFundsByCurrency(sheetName, allCategories);
        updateToBudgetByCurrency(sheetName, allCategories);

        // Still trigger recalculation even if there were errors
        sheet.get().recompute(resolveName(sheetName, 'available-funds'));
        sheet.get().recompute(resolveName(sheetName, 'to-budget'));
        sheet.get().recompute(resolveName(sheetName, 'total-budgeted'));
        sheet.get().recompute(resolveName(sheetName, 'last-month-overspent'));
        sheet.get().recompute(resolveName(sheetName, 'buffered-selected'));
      });

    // Note: budget amounts and overspent amounts change less frequently with transactions
    // so we might optimize by not calling them every time
  }
}

// Function to update the to-budget-by-currency field for a given month
// Formula: Available funds - Overspent - Budgeted - For next month = To Budget
export function updateToBudgetByCurrency(sheetName, _categories) {
  // Compute based on current data; no cache required

  // Get available funds by currency
  const availableFundsFieldName = resolveName(
    sheetName,
    'available-funds-by-currency',
  );
  const availableFundsValue = sheet.get().getValue(availableFundsFieldName);

  // Get overspent amounts by currency
  const overspentFieldName = resolveName(
    sheetName,
    'last-month-overspent-by-currency',
  );
  const overspentValue = sheet.get().getValue(overspentFieldName);

  // Get budgeted amounts by currency
  const budgetedFieldName = resolveName(
    sheetName,
    'total-budgeted-by-currency',
  );
  const budgetedValue = sheet.get().getValue(budgetedFieldName);

  // Get for next month amounts by currency
  const forNextMonthFieldName = resolveName(
    sheetName,
    'buffered-selected-by-currency',
  );
  const forNextMonthValue = sheet.get().getValue(forNextMonthFieldName);

  // Parse all the currency amounts
  const availableFunds = parseMultiCurrencyValue(availableFundsValue);
  const overspent = parseMultiCurrencyValue(overspentValue);
  const budgeted = parseMultiCurrencyValue(budgetedValue);
  const forNextMonth = parseMultiCurrencyValue(forNextMonthValue);

  // Calculate To Budget = Available funds - Overspent - Budgeted - For next month
  const currencyAmounts: Record<string, number> = {};

  // Get all currencies present in any of the amounts
  const allCurrencies = new Set([
    ...Object.keys(availableFunds),
    ...Object.keys(overspent),
    ...Object.keys(budgeted),
    ...Object.keys(forNextMonth),
  ]);

  // Calculate for each currency independently
  allCurrencies.forEach(currency => {
    const available = availableFunds[currency] || 0;
    const overspentAmount = overspent[currency] || 0;
    const budgetedAmount = budgeted[currency] || 0;
    const forNextMonthAmount = forNextMonth[currency] || 0;

    // Formula: Available - Overspent - Budgeted - For next month = To Budget
    const toBudget =
      available - overspentAmount - budgetedAmount - forNextMonthAmount;

    if (toBudget !== 0) {
      currencyAmounts[currency] = toBudget;
    }
  });

  // Clean up unused currencies and ensure all valid currencies are included
  const finalCurrencyAmounts = cleanupUnusedCurrencies(currencyAmounts);

  // Set the to-budget-by-currency field
  sheet
    .get()
    .set(
      resolveName(sheetName, 'to-budget-by-currency'),
      JSON.stringify(finalCurrencyAmounts),
    );
}

// Helper function to parse multi-currency values consistently
function parseMultiCurrencyValue(value: unknown): Record<string, number> {
  if (value && typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      if (parsed && typeof parsed === 'object') {
        return parsed;
      }
    } catch (e) {
      // Ignore parsing errors
    }
  }
  return {};
}

// Function to update available-funds-by-currency field
export function updateAvailableFundsByCurrency(sheetName, categories) {
  // Compute based on current data; no cache required

  // TODO: Get actual default currency from user preferences
  // For now, assume USD as fallback - this should be configurable
  const defaultCurrency = 'USD';

  const currencyAmounts: Record<string, number> = {};

  console.log(
    'DEBUG: updateAvailableFundsByCurrency - Starting calculation for',
    sheetName,
  );
  console.log(
    'DEBUG: Income categories found:',
    categories.filter(cat => cat.is_income && !cat.tombstone).length,
  );

  // Get income amounts for current month
  categories
    .filter(cat => cat.is_income && !cat.tombstone)
    .forEach(cat => {
      const sumAmountByCurrencyFieldName = resolveName(
        sheetName,
        `sum-amount-by-currency-${cat.id}`,
      );
      const value = sheet.get().getValue(sumAmountByCurrencyFieldName);

      console.log(`DEBUG: Category ${cat.name} (${cat.id}):`, {
        field: sumAmountByCurrencyFieldName,
        value,
      });

      if (value && typeof value === 'string') {
        try {
          const categoryAmounts = JSON.parse(value);
          console.log(
            `DEBUG: Parsed amounts for ${cat.name}:`,
            categoryAmounts,
          );

          Object.entries(categoryAmounts).forEach(([currency, amount]) => {
            if (typeof amount === 'number' && amount !== 0) {
              // Convert from integer (cents) to decimal format using currency-specific decimal places
              let decimalPlaces = 2;
              try {
                const currencyInfo = getCurrency(currency);
                decimalPlaces = currencyInfo.decimalDigits;
              } catch (e) {
                console.warn(
                  `Failed to get currency info for ${currency}, using 2 decimal places`,
                );
              }

              const decimalAmount = amount / Math.pow(10, decimalPlaces);
              currencyAmounts[currency] =
                (currencyAmounts[currency] || 0) + decimalAmount;
              console.log(
                `DEBUG: Added ${decimalAmount} ${currency} from category ${cat.name} (${amount} / ${Math.pow(10, decimalPlaces)})`,
              );
            }
          });
        } catch (e) {
          console.warn(
            `Failed to parse sum-amount-by-currency for category ${cat.id}:`,
            e,
          );
        }
      }
    });

  console.log('DEBUG: Income totals before from-last-month:', currencyAmounts);

  // Add from-last-month amounts
  const fromLastMonthValue = sheet
    .get()
    .getValue(resolveName(sheetName, 'from-last-month'));
  console.log(
    'DEBUG: from-last-month value:',
    fromLastMonthValue,
    typeof fromLastMonthValue,
  );

  if (fromLastMonthValue && typeof fromLastMonthValue === 'number') {
    // from-last-month amounts are stored as integers, convert to decimal
    let decimalPlaces = 2;
    try {
      const currencyInfo = getCurrency(defaultCurrency);
      decimalPlaces = currencyInfo.decimalDigits;
    } catch (e) {
      console.warn(
        `Failed to get currency info for ${defaultCurrency}, using 2 decimal places`,
      );
    }

    const decimalFromLastMonth =
      fromLastMonthValue / Math.pow(10, decimalPlaces);
    currencyAmounts[defaultCurrency] =
      (currencyAmounts[defaultCurrency] || 0) + decimalFromLastMonth;
    console.log(
      `DEBUG: Added ${decimalFromLastMonth} ${defaultCurrency} from last month (${fromLastMonthValue} / ${Math.pow(10, decimalPlaces)})`,
    );
  }

  console.log('DEBUG: Final available funds by currency:', currencyAmounts);

  // Clean up unused currencies and ensure all valid currencies are included
  const finalCurrencyAmounts = cleanupUnusedCurrencies(currencyAmounts);
  console.log(
    'DEBUG: Final available funds with all currencies:',
    finalCurrencyAmounts,
  );

  sheet
    .get()
    .set(
      resolveName(sheetName, 'available-funds-by-currency'),
      JSON.stringify(finalCurrencyAmounts),
    );
}

// Function to update last-month-overspent-by-currency field
export function updateLastMonthOverspentByCurrency(
  sheetName,
  categories,
  prevSheetName?,
) {
  // Compute based on current data; no cache required

  // TODO: Get actual default currency from user preferences
  const defaultCurrency = 'USD';

  const currencyAmounts: Record<string, number> = {};

  // If prevSheetName is not provided, derive it from the current sheet name
  let actualPrevSheetName = prevSheetName;
  if (!actualPrevSheetName) {
    // Extract month from sheetName (format: "budget-YYYY-MM" or just "YYYY-MM")
    const monthMatch = sheetName.match(/(\d{4}-\d{2})/);
    if (monthMatch) {
      const currentMonth = monthMatch[1];
      const prevMonth = monthUtils.prevMonth(currentMonth);
      actualPrevSheetName = monthUtils.sheetForMonth(prevMonth);
    } else {
      // If we can't extract the month, skip this calculation
      const finalCurrencyAmounts = cleanupUnusedCurrencies(currencyAmounts);
      sheet
        .get()
        .set(
          resolveName(sheetName, 'last-month-overspent-by-currency'),
          JSON.stringify(finalCurrencyAmounts),
        );
      return;
    }
  }

  // Get overspent amounts from previous month for expense categories
  categories
    .filter(cat => !cat.is_income && !cat.tombstone)
    .forEach(cat => {
      // Check leftover from previous month (negative means overspent)
      const leftoverValue = sheet
        .get()
        .getValue(resolveName(actualPrevSheetName, `leftover-${cat.id}`));
      const carryoverValue = sheet
        .get()
        .getValue(resolveName(actualPrevSheetName, `carryover-${cat.id}`));

      // Only count overspent if there's no carryover
      if (
        !carryoverValue &&
        leftoverValue &&
        typeof leftoverValue === 'number' &&
        leftoverValue < 0
      ) {
        // Overspent amounts are stored as integers, convert to decimal
        let decimalPlaces = 2;
        try {
          const currencyInfo = getCurrency(defaultCurrency);
          decimalPlaces = currencyInfo.decimalDigits;
        } catch (e) {
          console.warn(
            `Failed to get currency info for ${defaultCurrency}, using 2 decimal places`,
          );
        }

        const decimalAmount =
          Math.abs(leftoverValue) / Math.pow(10, decimalPlaces);
        currencyAmounts[defaultCurrency] =
          (currencyAmounts[defaultCurrency] || 0) + decimalAmount;
      }
    });

  // Remove unused currencies from the amounts (keep only currencies with accounts or non-zero amounts)
  const finalCurrencyAmounts = cleanupUnusedCurrencies(currencyAmounts);

  sheet
    .get()
    .set(
      resolveName(sheetName, 'last-month-overspent-by-currency'),
      JSON.stringify(finalCurrencyAmounts),
    );
}

// Function to update total-budgeted-by-currency field
export function updateTotalBudgetedByCurrency(sheetName, categories) {
  // Compute based on current data; no cache required

  // TODO: Get actual default currency from user preferences
  const defaultCurrency = 'USD';

  const currencyAmounts: Record<string, number> = {};

  // Get budgeted amounts for non-income categories
  categories
    .filter(cat => !cat.is_income && !cat.tombstone)
    .forEach(cat => {
      const budgetValue = sheet
        .get()
        .getValue(resolveName(sheetName, `budget-${cat.id}`));

      if (budgetValue && typeof budgetValue === 'number') {
        // Budget amounts are stored as integers, convert to decimal
        let decimalPlaces = 2;
        try {
          const currencyInfo = getCurrency(defaultCurrency);
          decimalPlaces = currencyInfo.decimalDigits;
        } catch (e) {
          console.warn(
            `Failed to get currency info for ${defaultCurrency}, using 2 decimal places`,
          );
        }

        const decimalAmount =
          Math.abs(budgetValue) / Math.pow(10, decimalPlaces);
        currencyAmounts[defaultCurrency] =
          (currencyAmounts[defaultCurrency] || 0) + decimalAmount;
      }
    });

  // Remove unused currencies from the amounts (keep only currencies with accounts or non-zero amounts)
  const finalCurrencyAmounts = cleanupUnusedCurrencies(currencyAmounts);

  sheet
    .get()
    .set(
      resolveName(sheetName, 'total-budgeted-by-currency'),
      JSON.stringify(finalCurrencyAmounts),
    );
}

// Function to update buffered-selected-by-currency field
export function updateBufferedSelectedByCurrency(sheetName, _categories) {
  // Compute based on current data; no cache required

  // TODO: Get actual default currency from user preferences
  const defaultCurrency = 'USD';

  const currencyAmounts: Record<string, number> = {};

  // Get buffered amounts (manual and automatic)
  const bufferedManual = sheet
    .get()
    .getValue(resolveName(sheetName, 'buffered'));
  const bufferedAuto = sheet
    .get()
    .getValue(resolveName(sheetName, 'buffered-auto'));

  let bufferedAmount = 0;
  if (
    bufferedManual &&
    typeof bufferedManual === 'number' &&
    bufferedManual !== 0
  ) {
    bufferedAmount = bufferedManual;
  } else if (bufferedAuto && typeof bufferedAuto === 'number') {
    bufferedAmount = bufferedAuto;
  }

  if (bufferedAmount !== 0) {
    // Buffered amounts are stored as integers, convert to decimal
    let decimalPlaces = 2;
    try {
      const currencyInfo = getCurrency(defaultCurrency);
      decimalPlaces = currencyInfo.decimalDigits;
    } catch (e) {
      console.warn(
        `Failed to get currency info for ${defaultCurrency}, using 2 decimal places`,
      );
    }

    const decimalAmount = bufferedAmount / Math.pow(10, decimalPlaces);
    currencyAmounts[defaultCurrency] = decimalAmount;
  }

  // Remove unused currencies from the amounts (keep only currencies with accounts or non-zero amounts)
  const finalCurrencyAmounts = cleanupUnusedCurrencies(currencyAmounts);

  sheet
    .get()
    .set(
      resolveName(sheetName, 'buffered-selected-by-currency'),
      JSON.stringify(finalCurrencyAmounts),
    );
}
