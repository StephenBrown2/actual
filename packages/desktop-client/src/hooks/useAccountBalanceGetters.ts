import { useMultiCurrencyBalance } from '@desktop-client/hooks/useMultiCurrencyBalance';

// Wrapper functions that return balance values instead of bindings for mobile AccountsPage
export function useAccountBalanceGetters() {
  const { balance: allAccountBalance } = useMultiCurrencyBalance('all');
  const { balance: onBudgetBalance } = useMultiCurrencyBalance('onbudget');
  const { balance: offBudgetBalance } = useMultiCurrencyBalance('offbudget');
  const { balance: closedBalance } = useMultiCurrencyBalance('closed');

  return {
    getAllAccountsBalance: () => ({
      name: 'accounts-balance' as const,
      value: allAccountBalance,
      query: null,
    }),
    getOnBudgetBalance: () => ({
      name: 'onbudget-accounts-balance' as const,
      value: onBudgetBalance,
      query: null,
    }),
    getOffBudgetBalance: () => ({
      name: 'offbudget-accounts-balance' as const,
      value: offBudgetBalance,
      query: null,
    }),
    getClosedAccountsBalance: () => ({
      name: 'closed-accounts-balance' as const,
      value: closedBalance,
      query: null,
    }),
  };
}
