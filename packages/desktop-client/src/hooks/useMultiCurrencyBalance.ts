import { useEffect, useState } from 'react';

import { send } from 'loot-core/platform/client/fetch';
import type { ApiHandlers } from 'loot-core/types/api-handlers';

type BalanceType = 'all' | 'onbudget' | 'offbudget' | 'closed';

export function useMultiCurrencyBalance(type: BalanceType) {
  const [balance, setBalance] = useState<number>(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;

    async function fetchBalance() {
      try {
        setLoading(true);
        let apiEndpoint:
          | 'api/all-accounts-balance'
          | 'api/onbudget-accounts-balance'
          | 'api/offbudget-accounts-balance'
          | 'api/closed-accounts-balance';

        switch (type) {
          case 'all':
            apiEndpoint = 'api/all-accounts-balance';
            break;
          case 'onbudget':
            apiEndpoint = 'api/onbudget-accounts-balance';
            break;
          case 'offbudget':
            apiEndpoint = 'api/offbudget-accounts-balance';
            break;
          case 'closed':
            apiEndpoint = 'api/closed-accounts-balance';
            break;
          default:
            throw new Error(`Unknown balance type: ${type}`);
        }

        console.log(
          `DEBUG: Fetching balance for type: ${type}, endpoint: ${apiEndpoint}`,
        );
        const result = await send(apiEndpoint as keyof ApiHandlers);
        console.log(`DEBUG: Received balance for ${type}:`, result);

        if (mounted) {
          setBalance((result as number) || 0);
        }
      } catch (error) {
        console.error(`Error fetching ${type} balance:`, error);
        if (mounted) {
          setBalance(0);
        }
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    }

    fetchBalance();

    return () => {
      mounted = false;
    };
  }, [type]);

  return { balance, loading };
}

// Convenience hooks for specific balance types
export function useAllAccountsBalance() {
  return useMultiCurrencyBalance('all');
}

export function useOnBudgetAccountsBalance() {
  return useMultiCurrencyBalance('onbudget');
}

export function useOffBudgetAccountsBalance() {
  return useMultiCurrencyBalance('offbudget');
}

export function useClosedAccountsBalance() {
  return useMultiCurrencyBalance('closed');
}
