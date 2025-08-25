import { useEffect, useState } from 'react';

import { listen, send } from 'loot-core/platform/client/fetch';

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
    let isMounted = true;

    const fetchCurrencies = () => {
      console.log('useOnBudgetCurrencies: Making API call...');
      setIsLoading(true);
      setError('');

      send('api/multi-currency-get-on-budget-currencies')
        .then((result: string[]) => {
          console.log(
            'useOnBudgetCurrencies: API call successful, result:',
            result,
          );
          if (isMounted) {
            setCurrencies(result || []);
          }
        })
        .catch((err: unknown) => {
          console.error('useOnBudgetCurrencies: API call failed:', err);
          const errorMessage =
            err instanceof Error
              ? err.message
              : 'Failed to fetch on-budget currencies';
          if (isMounted) {
            setError(errorMessage);
            setCurrencies([]);
          }
        })
        .finally(() => {
          if (isMounted) {
            setIsLoading(false);
          }
        });
    };

    // Initial fetch
    fetchCurrencies();

    // Refetch when accounts or prefs change (affects available/sorted currencies)
    const unlistenSync = listen('sync-event', event => {
      try {
        if (
          (event.type === 'success' || event.type === 'applied') &&
          Array.isArray(event.tables) &&
          (event.tables.includes('accounts') || event.tables.includes('prefs'))
        ) {
          fetchCurrencies();
        }
      } catch {
        // best-effort; ignore malformed events
      }
    });

    // Also react to explicit prefs updates (default currency changes)
    const unlistenPrefs = listen('prefs-updated', () => {
      fetchCurrencies();
    });

    return () => {
      isMounted = false;
      unlistenSync();
      unlistenPrefs();
    };
  }, []);

  // console.log('useOnBudgetCurrencies: Returning state:', {
  //   currencies,
  //   isLoading,
  //   error,
  // });
  return { currencies, isLoading, error };
}
