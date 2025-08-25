import { MonetaryUnit, getCurrency } from '../../shared/currency';
import * as monthUtils from '../../shared/months';
import { CurrencyBudgetEntity } from '../../types/models/currency';
import * as db from '../db';

import { currencyConverter } from ".";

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
    const monthInt = dbMonth(month);
    const id = `${monthInt}-${categoryId}-${currency}`;

    const existing = await db.first<CurrencyBudgetEntity>(
      'SELECT id FROM currency_budgets WHERE month = ? AND category = ? AND currency = ?',
      [monthInt, categoryId, currency],
    );

    if (existing) {
      await db.update('currency_budgets', {
        id: existing.id,
        amount,
      });
    } else {
      await db.insert('currency_budgets', {
        id,
        month: monthInt,
        category: categoryId,
        currency,
        amount,
      });
    }
  }

  async getBudgetForCategory(
    month: string,
    categoryId: string,
    currency?: string,
  ): Promise<MultiCurrencyBudgetAmount[]> {
    const monthInt = dbMonth(month);

    let query =
      'SELECT * FROM currency_budgets WHERE month = ? AND category = ?';
    const params: any[] = [monthInt, categoryId];

    if (currency) {
      query += ' AND currency = ?';
      params.push(currency);
    }

    const budgets = await db.runQuery<CurrencyBudgetEntity>(
      query,
      params,
      true,
    );

    return budgets.map(budget => ({
      currency: budget.currency,
      amount: budget.amount,
      displayAmount: new MonetaryUnit(budget.amount, budget.currency),
    }));
  }

  async getSpentForCategory(
    month: string,
    categoryId: string,
  ): Promise<MultiCurrencyBudgetAmount[]> {
    const { start, end } = monthUtils.bounds(month);
    const { getDefaultCurrency } = await import('../currency/prefs');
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

  async getCategoryBudgetSummary(
    month: string,
    categoryId: string,
  ): Promise<CategoryBudgetSummary> {
    const budgetedByCurrency = await this.getBudgetForCategory(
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

    // Convert spent amounts to base currency
    for (const spent of spentByCurrency) {
      const conversion = await currencyConverter.convertIntegerAmount(
        spent.amount,
        spent.currency,
        baseCurrency,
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
      'SELECT DISTINCT category FROM currency_budgets WHERE month = ?',
      [monthInt],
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
    const fromBudgets = await this.getBudgetForCategory(
      month,
      fromCategoryId,
      currency,
    );
    const toBudgets = await this.getBudgetForCategory(
      month,
      toCategoryId,
      currency,
    );

    const fromAmount =
      fromBudgets.find(b => b.currency === currency)?.amount || 0;
    const toAmount = toBudgets.find(b => b.currency === currency)?.amount || 0;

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
    const monthInt = dbMonth(month);
    const { start, end } = monthUtils.bounds(month);
    const { getDefaultCurrency } = await import('../currency/prefs');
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

    const currencies = new Set([
      ...spentCurrencies.map(c => c.currency),
    ]);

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
   * Ensures that currency-specific spreadsheet fields exist for the given currencies and categories.
   * This should be called when multi-currency income categories are displayed to ensure
   * the spreadsheet fields are available for computation.
   */
  async ensureCurrencySpecificFields(
    month: string,
    categoryIds: string[],
    currencies: string[]
  ): Promise<void> {
    const { ensureCurrencySpecificFields } = await import('../budget/base');
    const sheetName = monthUtils.sheetForMonth(month);
    const { start, end } = monthUtils.bounds(month);

    for (const categoryId of categoryIds) {
      ensureCurrencySpecificFields(currencies, categoryId, sheetName, start, end);
    }
  }
}

export const multiCurrencyBudgetService = new MultiCurrencyBudgetService();
