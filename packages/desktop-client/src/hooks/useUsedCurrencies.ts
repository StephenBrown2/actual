import { useCallback, useEffect, useState } from 'react';

import { send } from 'loot-core/platform/client/fetch';

/**
 * Hook to get currencies used in a specific month from the multi-currency budget service
 */
export function useUsedCurrencies(month: string): {
  currencies: string[];
  isLoading: boolean;
  error: string;
} {
  console.log('useUsedCurrencies hook called with month:', month);

  const [currencies, setCurrencies] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!month) {
      console.log('useUsedCurrencies: No month provided, skipping API call');
      return;
    }

    console.log('useUsedCurrencies: Making API call for month:', month);
    setIsLoading(true);
    setError('');

    send('api/multi-currency-get-used-currencies-in-month', { month })
      .then((result: string[]) => {
        console.log('useUsedCurrencies: API call successful, result:', result);
        setCurrencies(result || []);
      })
      .catch((err: any) => {
        console.error('useUsedCurrencies: API call failed:', err);
        setError(err.message || 'Failed to fetch currencies');
        setCurrencies([]);
      })
      .finally(() => {
        setIsLoading(false);
      });
  }, [month]);

  console.log('useUsedCurrencies: Returning state:', {
    currencies,
    isLoading,
    error,
  });
  return { currencies, isLoading, error };
}
