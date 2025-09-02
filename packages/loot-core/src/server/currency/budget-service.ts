import { MonetaryUnit } from '../../shared/currency';
import * as monthUtils from '../../shared/months';
import { isReflectBudget } from '../budget/actions';
import * as db from '../db';
import { fromDateRepr } from '../models';

import { currencyConverter } from '.';

function dbMonth(month: string): number {
  return parseInt(month.replace('-', ''));
}

export interface MultiCurrencyBudgetAmount {
  currency: string;
  amount: number; // Integer amount in currency's precision
  displayAmount?: MonetaryUnit; // For display purposes
}

export interface CategoryBudgetSummary {
  categoryId: string;
  budgetedByCurrency: MultiCurrencyBudgetAmount[];
  spentByCurrency: MultiCurrencyBudgetAmount[];
  balanceByCurrency: MultiCurrencyBudgetAmount[];
  totalBudgetedInBase: number;
  totalSpentInBase: number;
  totalBalanceInBase: number;
  baseCurrency: string;
}

export class MultiCurrencyBudgetService {
  async setBudgetForCategory(
    month: string,
    categoryId: string,
    currency: string,
    amount: number,
  ): Promise<void> {
    const { setBudgetCurrency } = await import('../budget/actions');
    await setBudgetCurrency({
      category: categoryId,
      month,
      currency,
      amount,
    });
  }

  async getBudgetedByCurrency(
    month: string,
    categoryId: string,
  ): Promise<MultiCurrencyBudgetAmount[]> {
    const monthInt = dbMonth(month);
    const table = isReflectBudget() ? 'reflect_budgets' : 'zero_budgets';
    const { getDefaultCurrency } = await import('./prefs');
    const defaultCurrency = await getDefaultCurrency();

    const results = await db.all<{ currency: string | null; amount: number }>(
      `SELECT currency, amount FROM ${table} WHERE month = ? AND category = ?`,
      [monthInt, categoryId],
    );

    // Group amounts by currency, consolidating NULL and default currency entries
    const currencyAmounts = new Map<string, number>();

    for (const row of results) {
      const currency = row.currency || defaultCurrency;
      const currentAmount = currencyAmounts.get(currency) || 0;
      currencyAmounts.set(currency, currentAmount + (row.amount || 0));
    }

    return Array.from(currencyAmounts.entries()).map(([currency, amount]) => ({
      currency,
      amount,
    }));
  }

  async getBudgetForCategory(
    month: string,
    categoryId: string,
    currency: string,
  ): Promise<number> {
    const { getBudgetCurrency } = await import('../budget/actions');
    const result = await getBudgetCurrency({
      category: categoryId,
      month,
      currency,
    });
    return result || 0;
  }

  async getSpentForCategory(
    month: string,
    categoryId: string,
  ): Promise<MultiCurrencyBudgetAmount[]> {
    const { start, end } = monthUtils.bounds(month);
    const { getDefaultCurrency } = await import('./prefs');
    const defaultCurrency = await getDefaultCurrency();

    // Get transactions grouped by original currency
    const transactions = await db.runQuery<{
      original_currency: string | null;
      currency: string;
      total_amount: number;
    }>(
      `SELECT
         COALESCE(t.original_currency, a.currency, ?) as currency,
         t.original_currency,
         SUM(t.amount) as total_amount
       FROM transactions t
       JOIN accounts a ON a.id = t.acct
       WHERE t.date >= ? AND t.date <= ?
         AND t.category = ?
         AND t.tombstone = 0
         AND a.offbudget = 0
       GROUP BY COALESCE(t.original_currency, a.currency, ?)`,
      [defaultCurrency, start, end, categoryId, defaultCurrency],
      true,
    );

    return transactions.map(tx => ({
      currency: tx.currency,
      amount: tx.total_amount,
      displayAmount: MonetaryUnit.fromIntegerAmount(
        tx.total_amount,
        tx.currency,
      ),
    }));
  }

  /**
   * Gets individual transactions for a category with their dates for proper currency conversion
   */
  async getTransactionsForCategoryConversion(
    month: string,
    categoryId: string,
  ): Promise<
    Array<{
      amount: number;
      currency: string;
      date: string;
    }>
  > {
    const { start, end } = monthUtils.bounds(month);
    const { getDefaultCurrency } = await import('./prefs');
    const defaultCurrency = await getDefaultCurrency();

    // Get individual transactions with their dates for proper conversion
    const transactions = await db.runQuery<{
      amount: number;
      currency: string;
      date: number; // Date as integer
    }>(
      `SELECT
         t.amount,
         COALESCE(t.original_currency, a.currency, ?) as currency,
         t.date
       FROM transactions t
       JOIN accounts a ON a.id = t.acct
       WHERE t.date >= ? AND t.date <= ?
         AND t.category = ?
         AND t.tombstone = 0
         AND a.offbudget = 0`,
      [defaultCurrency, start, end, categoryId],
      true,
    );

    return transactions.map(tx => ({
      amount: tx.amount,
      currency: tx.currency,
      date: monthUtils.dayFromDate(fromDateRepr(tx.date)), // Convert to ISO date string
    }));
  }

  async getCategoryBudgetSummary(
    month: string,
    categoryId: string,
  ): Promise<CategoryBudgetSummary> {
    const budgetedByCurrency = await this.getBudgetedByCurrency(
      month,
      categoryId,
    );
    const spentByCurrency = await this.getSpentForCategory(month, categoryId);

    const baseCurrency = await currencyConverter.getBaseCurrency();

    // Calculate totals in base currency
    let totalBudgetedInBase = 0;
    let totalSpentInBase = 0;

    // Convert budgeted amounts to base currency
    for (const budget of budgetedByCurrency) {
      const conversion = await currencyConverter.convertIntegerAmount(
        budget.amount,
        budget.currency,
        baseCurrency,
      );
      if (conversion) {
        totalBudgetedInBase += conversion.convertedAmount;
      }
    }

    // Convert spent amounts to base currency using transaction-date exchange rates
    const transactionsWithConversion =
      await this.getTransactionsForCategoryConversion(month, categoryId);

    for (const tx of transactionsWithConversion) {
      const conversion = await currencyConverter.convertIntegerAmount(
        tx.amount,
        tx.currency,
        baseCurrency,
        tx.date, // Use transaction date for exchange rate
      );
      if (conversion) {
        totalSpentInBase += conversion.convertedAmount;
      }
    }

    // Calculate balances by currency
    const balanceByCurrency: MultiCurrencyBudgetAmount[] = [];
    const allCurrencies = new Set([
      ...budgetedByCurrency.map(b => b.currency),
      ...spentByCurrency.map(s => s.currency),
    ]);

    for (const currency of allCurrencies) {
      const budgeted =
        budgetedByCurrency.find(b => b.currency === currency)?.amount || 0;
      const spent =
        spentByCurrency.find(s => s.currency === currency)?.amount || 0;
      const balance = budgeted + spent; // spent is negative

      balanceByCurrency.push({
        currency,
        amount: balance,
        displayAmount: MonetaryUnit.fromIntegerAmount(balance, currency),
      });
    }

    return {
      categoryId,
      budgetedByCurrency,
      spentByCurrency,
      balanceByCurrency,
      totalBudgetedInBase,
      totalSpentInBase,
      totalBalanceInBase: totalBudgetedInBase + totalSpentInBase,
      baseCurrency,
    };
  }

  async getMonthBudgetSummary(month: string): Promise<{
    categorySummaries: CategoryBudgetSummary[];
    totalBudgetedInBase: number;
    totalSpentInBase: number;
    totalBalanceInBase: number;
    baseCurrency: string;
  }> {
    // Get all categories that have budgets or spending in this month
    const monthInt = dbMonth(month);
    const { start, end } = monthUtils.bounds(month);

    const categoriesWithBudgets = await db.runQuery<{ category: string }>(
      `SELECT DISTINCT category FROM zero_budgets WHERE month = ? AND currency IS NOT NULL
       UNION
       SELECT DISTINCT category FROM reflect_budgets WHERE month = ? AND currency IS NOT NULL`,
      [monthInt, monthInt],
      true,
    );

    const categoriesWithSpending = await db.runQuery<{ category: string }>(
      `SELECT DISTINCT t.category
       FROM transactions t
       JOIN accounts a ON a.id = t.acct
       WHERE t.date >= ? AND t.date <= ?
         AND t.category IS NOT NULL
         AND t.tombstone = 0
         AND a.offbudget = 0`,
      [start, end],
      true,
    );

    const allCategories = new Set([
      ...categoriesWithBudgets.map(c => c.category),
      ...categoriesWithSpending.map(c => c.category),
    ]);

    const categorySummaries: CategoryBudgetSummary[] = [];
    let totalBudgetedInBase = 0;
    let totalSpentInBase = 0;

    for (const categoryId of allCategories) {
      const summary = await this.getCategoryBudgetSummary(month, categoryId);
      categorySummaries.push(summary);
      totalBudgetedInBase += summary.totalBudgetedInBase;
      totalSpentInBase += summary.totalSpentInBase;
    }

    const baseCurrency = await currencyConverter.getBaseCurrency();

    return {
      categorySummaries,
      totalBudgetedInBase,
      totalSpentInBase,
      totalBalanceInBase: totalBudgetedInBase + totalSpentInBase,
      baseCurrency,
    };
  }

  async transferBetweenCategories(
    month: string,
    fromCategoryId: string,
    toCategoryId: string,
    amount: number,
    currency: string,
  ): Promise<void> {
    // Get current budgets
    const fromAmount = await this.getBudgetForCategory(
      month,
      fromCategoryId,
      currency,
    );
    const toAmount = await this.getBudgetForCategory(
      month,
      toCategoryId,
      currency,
    );

    // Transfer the amount
    await this.setBudgetForCategory(
      month,
      fromCategoryId,
      currency,
      fromAmount - amount,
    );
    await this.setBudgetForCategory(
      month,
      toCategoryId,
      currency,
      toAmount + amount,
    );
  }

  // Helper method to get all currencies used in a month
  async getUsedCurrenciesInMonth(month: string): Promise<string[]> {
    const { start, end } = monthUtils.bounds(month);
    const { getDefaultCurrency } = await import('./prefs');
    const defaultCurrency = await getDefaultCurrency();

    // Only get currencies that have actual transactions (spent amounts)
    // This will hide currency rows that have no transactions
    const spentCurrencies = await db.runQuery<{ currency: string }>(
      `SELECT DISTINCT COALESCE(t.original_currency, a.currency, ?) as currency
       FROM v_transactions t
       JOIN accounts a ON a.id = t.account
       WHERE t.date >= ? AND t.date <= ?
         AND t.tombstone = 0
         AND a.offbudget = 0`,
      [defaultCurrency, start, end],
      true,
    );

    const currencies = new Set([...spentCurrencies.map(c => c.currency)]);

    return Array.from(currencies);
  }

  /**
   * Gets the total income amounts for a category in a specific month, converted to base currency
   */
  async getCategoryIncomeTotal(
    month: string,
    categoryId: string,
  ): Promise<{ amount: number; baseCurrency: string }> {
    const spentByCurrency = await this.getSpentForCategory(month, categoryId);
    const baseCurrency = await currencyConverter.getBaseCurrency();

    let totalInBase = 0;

    // Convert all currency amounts to base currency
    for (const spent of spentByCurrency) {
      const conversion = await currencyConverter.convertIntegerAmount(
        spent.amount,
        spent.currency,
        baseCurrency,
      );
      if (conversion) {
        totalInBase += conversion.convertedAmount;
      } else {
        // If conversion fails, add the amount as-is (assuming same currency)
        totalInBase += spent.amount;
      }
    }

    return {
      amount: totalInBase,
      baseCurrency,
    };
  }

  /**
   * Gets the total expense amounts for a category in a specific month, converted to base currency
   */
  async getCategoryExpenseTotal(
    month: string,
    categoryId: string,
  ): Promise<{ amount: number; baseCurrency: string }> {
    const spentByCurrency = await this.getSpentForCategory(month, categoryId);
    const baseCurrency = await currencyConverter.getBaseCurrency();

    let totalInBase = 0;

    // Convert all currency amounts to base currency
    for (const spent of spentByCurrency) {
      const conversion = await currencyConverter.convertIntegerAmount(
        spent.amount,
        spent.currency,
        baseCurrency,
      );
      if (conversion) {
        totalInBase += conversion.convertedAmount;
      } else {
        // If conversion fails, add the amount as-is (assuming same currency)
        totalInBase += spent.amount;
      }
    }

    return {
      amount: totalInBase,
      baseCurrency,
    };
  }

  /**
   * Ensures that currency-specific spreadsheet fields exist for the given currencies and categories.
   * This should be called when multi-currency income categories are displayed to ensure
   * the spreadsheet fields are available for computation.
   */
  async ensureCurrencySpecificFields(
    month: string,
    categoryIds: string[],
    currencies: string[],
  ): Promise<void> {
    const { ensureCurrencySpecificFields } = await import('../budget/base');
    const sheetName = monthUtils.sheetForMonth(month);
    const { start, end } = monthUtils.bounds(month);

    for (const categoryId of categoryIds) {
      await ensureCurrencySpecificFields(
        currencies,
        categoryId,
        sheetName,
        start,
        end,
      );
    }
  }
}

export const multiCurrencyBudgetService = new MultiCurrencyBudgetService();
