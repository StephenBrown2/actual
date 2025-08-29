import { useEffect, useState } from 'react';

import { send } from 'loot-core/platform/client/fetch';

/**
 * Hook to get currencies used in a specific month from the multi-currency budget service
 */
export function useUsedCurrencies(month: string): {
  currencies: string[];
  isLoading: boolean;
  error: string;
} {
  const [currencies, setCurrencies] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!month) {
      return;
    }

    setIsLoading(true);
    setError('');

    send('api/multi-currency-get-used-currencies-in-month', { month })
      .then((result: string[]) => {
        setCurrencies(result || []);
      })
      .catch((err: Error) => {
        setError(err.message || 'Failed to fetch currencies');
        setCurrencies([]);
      })
      .finally(() => {
        setIsLoading(false);
      });
  }, [month]);

  return { currencies, isLoading, error };
}
