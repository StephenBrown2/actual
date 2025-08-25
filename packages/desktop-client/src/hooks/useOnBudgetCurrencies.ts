import { useEffect, useState } from 'react';

import { send } from 'loot-core/platform/client/fetch';

/**
 * Hook to get all currencies from on-budget accounts
 */
export function useOnBudgetCurrencies(): {
  currencies: string[];
  isLoading: boolean;
  error: string;
} {
  // console.log('useOnBudgetCurrencies hook called');

  const [currencies, setCurrencies] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    console.log('useOnBudgetCurrencies: Making API call...');
    setIsLoading(true);
    setError('');

    send('api/multi-currency-get-on-budget-currencies')
      .then((result: string[]) => {
        console.log(
          'useOnBudgetCurrencies: API call successful, result:',
          result,
        );
        setCurrencies(result || []);
      })
      .catch((err: unknown) => {
        console.error('useOnBudgetCurrencies: API call failed:', err);
        const errorMessage =
          err instanceof Error
            ? err.message
            : 'Failed to fetch on-budget currencies';
        setError(errorMessage);
        setCurrencies([]);
      })
      .finally(() => {
        setIsLoading(false);
      });
  }, []);

  // console.log('useOnBudgetCurrencies: Returning state:', {
  //   currencies,
  //   isLoading,
  //   error,
  // });
  return { currencies, isLoading, error };
}
