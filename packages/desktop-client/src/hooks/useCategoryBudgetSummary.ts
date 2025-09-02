import { useState, useEffect } from 'react';

import { send } from 'loot-core/platform/client/fetch';

// Define the types locally since they're not exported from loot-core/types
type MultiCurrencyBudgetAmount = {
  currency: string;
  amount: number;
  displayAmount?: unknown; // MonetaryUnit is not available in desktop-client
};

type CategoryBudgetSummary = {
  categoryId: string;
  budgetedByCurrency: MultiCurrencyBudgetAmount[];
  spentByCurrency: MultiCurrencyBudgetAmount[];
  balanceByCurrency: MultiCurrencyBudgetAmount[];
  totalBudgetedInBase: number;
  totalSpentInBase: number;
  totalBalanceInBase: number;
  baseCurrency: string;
};

/**
 * Hook to get the complete budget summary for a category including budgeted,
 * spent, and balance amounts by currency and converted totals in base currency
 */
export function useCategoryBudgetSummary(
  month: string,
  categoryId: string,
): {
  summary: CategoryBudgetSummary | null;
  isLoading: boolean;
  error: string;
} {
  const [summary, setSummary] = useState<CategoryBudgetSummary | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!month || !categoryId) {
      setSummary(null);
      return;
    }

    setIsLoading(true);
    setError('');

    send('api/multi-currency-get-category-budget-summary', {
      month,
      categoryId,
    })
      .then((result: CategoryBudgetSummary) => {
        setSummary(result);
      })
      .catch((err: Error) => {
        console.error('useCategoryBudgetSummary: API call failed:', err);
        setError(err.message || 'Failed to fetch category budget summary');
        setSummary(null);
      })
      .finally(() => {
        setIsLoading(false);
      });
  }, [month, categoryId]);

  return { summary, isLoading, error };
}
