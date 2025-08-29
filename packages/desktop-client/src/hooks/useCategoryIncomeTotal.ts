import { useEffect, useState } from 'react';

import { send } from 'loot-core/platform/client/fetch';

/**
 * Hook to get the total income amount for a category converted to base currency
 */
export function useCategoryIncomeTotal(
  month: string,
  categoryId: string,
): {
  total: { amount: number; baseCurrency: string } | null;
  isLoading: boolean;
  error: string;
} {
  const [total, setTotal] = useState<{
    amount: number;
    baseCurrency: string;
  } | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!month || !categoryId) {
      return;
    }

    setIsLoading(true);
    setError('');

    send('api/multi-currency-get-category-income-total', { month, categoryId })
      .then((result: { amount: number; baseCurrency: string }) => {
        setTotal(result);
      })
      .catch((err: Error) => {
        console.error('useCategoryIncomeTotal: API call failed:', err);
        setError(err.message || 'Failed to fetch category income total');
        setTotal(null);
      })
      .finally(() => {
        setIsLoading(false);
      });
  }, [month, categoryId]);

  return { total, isLoading, error };
}
