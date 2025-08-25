// @ts-strict-ignore
import { getCurrency } from '../../shared/currency';
import * as monthUtils from '../../shared/months';
import { safeNumber } from '../../shared/util';
import * as db from '../db';
import * as sheet from '../sheet';
import { resolveName } from '../spreadsheet/util';

import { createCategory as createCategoryFromBase } from './base';
import { number, sumAmounts, flatten2, unflatten2 } from './util';

// Cache for on-budget account currencies to avoid repeated database queries
let onBudgetCurrenciesCache: string[] | null = null;

// Helper function to get all currencies from on-budget accounts
export async function getOnBudgetAccountCurrencies(): Promise<string[]> {
  if (onBudgetCurrenciesCache) {
    console.log(
      'DEBUG: Using cached on-budget currencies:',
      onBudgetCurrenciesCache,
    );
    return onBudgetCurrenciesCache;
  }

  console.log('DEBUG: Fetching on-budget account currencies from database...');
  const { getDefaultCurrency } = await import('../currency/prefs');
  const defaultCurrency = await getDefaultCurrency();

  const accounts = (await db.all(
    'SELECT DISTINCT currency FROM accounts WHERE offbudget = 0 AND tombstone = 0 AND closed = 0',
  )) as Array<{ currency: string | null }>;

  console.log('DEBUG: Found on-budget accounts with currencies:', accounts);

  const currencies = new Set<string>();
  accounts.forEach(account => {
    // Use default currency if account currency is null/empty
    const currency = account.currency || defaultCurrency;
    currencies.add(currency);
  });

  onBudgetCurrenciesCache = Array.from(currencies).sort((a, b) => {
    if (a === defaultCurrency && b !== defaultCurrency) return -1;
    if (a !== defaultCurrency && b === defaultCurrency) return 1;
    return a.localeCompare(b);
  });
  console.log(
    'DEBUG: Final on-budget currencies cache:',
    onBudgetCurrenciesCache,
  );
  return onBudgetCurrenciesCache;
}

// Function to ensure all on-budget currencies are included in result
function ensureAllCurrencies(
  currencyAmounts: Record<string, number>,
): Record<string, number> {
  // If cache is not populated, try to populate it synchronously
  if (!onBudgetCurrenciesCache) {
    // For now, just return what we have - the cache will be populated on next call
    console.log(
      'DEBUG: On-budget currencies cache not yet populated, using existing amounts',
    );
    return currencyAmounts;
  }

  const result = { ...currencyAmounts };
  onBudgetCurrenciesCache.forEach(currency => {
    if (!(currency in result)) {
      result[currency] = 0;
    }
  });

  console.log(
    'DEBUG: ensureAllCurrencies - input:',
    currencyAmounts,
    'output:',
    result,
  );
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
    run: async (...currencyJsons) => {
      // currencyJsons: each is a JSON string { [currency]: amount }
      const { currencyConverter } = await import('../currency');
      const { getBaseCurrency } = await import('../currency/prefs');
      const baseCurrency = await getBaseCurrency();
      let total = 0;
      for (const json of currencyJsons) {
        if (!json) continue;
        let currencyAmounts;
        try {
          currencyAmounts = JSON.parse(String(json));
        } catch (e) {
          continue;
        }
        for (const [currency, amount] of Object.entries(currencyAmounts)) {
          if (currency === baseCurrency) {
            total += Number(amount);
          } else {
            // Convert to base currency using currencyConverter
            try {
              const result = await currencyConverter.convertIntegerAmount(
                Number(amount),
                currency,
                baseCurrency,
              );
              if (result && typeof result.convertedAmount === 'number') {
                total += result.convertedAmount;
              } else {
                // fallback: add as-is
                total += Number(amount);
              }
            } catch (e) {
              total += Number(amount);
            }
          }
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
  // Initialize on-budget currencies cache
  getOnBudgetAccountCurrencies().catch(e => {
    console.warn('Failed to initialize on-budget currencies cache:', e);
  });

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

export function handleTransactionChange(months, transaction, changedFields) {
  // Check if this transaction affects any categories
  if (
    transaction.category &&
    changedFields &&
    (changedFields.has('amount') ||
      changedFields.has('category') ||
      changedFields.has('date') ||
      changedFields.has('tombstone'))
  ) {
    // Get all categories for the update
    const allCategories = db.runQuery(
      'SELECT * FROM categories WHERE tombstone = 0',
      [],
      true,
    );

    // Update multi-currency fields for the affected month
    const month = monthUtils.monthFromDate(db.fromDateRepr(transaction.date));
    const sheetName = monthUtils.sheetForMonth(month);
    updateToBudgetByCurrency(sheetName, allCategories);
    updateAvailableFundsByCurrency(sheetName, allCategories);
    // Note: budget amounts and overspent amounts change less frequently with transactions
    // so we might optimize by not calling them every time
  }
}

// Function to update the to-budget-by-currency field for a given month
// Formula: Available funds - Overspent - Budgeted - For next month = To Budget
export function updateToBudgetByCurrency(sheetName, _categories) {
  // Ensure cache is populated (async, non-blocking)
  if (!onBudgetCurrenciesCache) {
    console.log(
      'DEBUG: Cache not populated, triggering population in updateToBudgetByCurrency',
    );
    getOnBudgetAccountCurrencies().catch(e => {
      console.warn('Failed to populate on-budget currencies cache:', e);
    });
  }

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

  // Ensure all on-budget currencies are included (with 0 values if not present)
  const finalCurrencyAmounts = ensureAllCurrencies(currencyAmounts);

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
  // Ensure cache is populated (async, non-blocking)
  if (!onBudgetCurrenciesCache) {
    getOnBudgetAccountCurrencies().catch(e => {
      console.warn('Failed to populate on-budget currencies cache:', e);
    });
  }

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

  // Ensure all on-budget currencies are included (with 0 values if not present)
  const finalCurrencyAmounts = ensureAllCurrencies(currencyAmounts);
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
  // Ensure cache is populated (async, non-blocking)
  if (!onBudgetCurrenciesCache) {
    getOnBudgetAccountCurrencies().catch(e => {
      console.warn('Failed to populate on-budget currencies cache:', e);
    });
  }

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
      const finalCurrencyAmounts = ensureAllCurrencies(currencyAmounts);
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

  // Ensure all on-budget currencies are included (with 0 values if not present)
  const finalCurrencyAmounts = ensureAllCurrencies(currencyAmounts);

  sheet
    .get()
    .set(
      resolveName(sheetName, 'last-month-overspent-by-currency'),
      JSON.stringify(finalCurrencyAmounts),
    );
}

// Function to update total-budgeted-by-currency field
export function updateTotalBudgetedByCurrency(sheetName, categories) {
  // Ensure cache is populated (async, non-blocking)
  if (!onBudgetCurrenciesCache) {
    getOnBudgetAccountCurrencies().catch(e => {
      console.warn('Failed to populate on-budget currencies cache:', e);
    });
  }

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

  // Ensure all on-budget currencies are included (with 0 values if not present)
  const finalCurrencyAmounts = ensureAllCurrencies(currencyAmounts);

  sheet
    .get()
    .set(
      resolveName(sheetName, 'total-budgeted-by-currency'),
      JSON.stringify(finalCurrencyAmounts),
    );
}

// Function to update buffered-selected-by-currency field
export function updateBufferedSelectedByCurrency(sheetName, _categories) {
  // Ensure cache is populated (async, non-blocking)
  if (!onBudgetCurrenciesCache) {
    getOnBudgetAccountCurrencies().catch(e => {
      console.warn('Failed to populate on-budget currencies cache:', e);
    });
  }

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

  // Ensure all on-budget currencies are included (with 0 values if not present)
  const finalCurrencyAmounts = ensureAllCurrencies(currencyAmounts);

  sheet
    .get()
    .set(
      resolveName(sheetName, 'buffered-selected-by-currency'),
      JSON.stringify(finalCurrencyAmounts),
    );
}
