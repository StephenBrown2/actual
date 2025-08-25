import { useMultiCurrencyBalance } from './useMultiCurrencyBalance';

import type { Binding } from '@desktop-client/spreadsheet';

// Wrapper functions that return balance values instead of bindings for mobile AccountsPage
export function useAccountBalanceGetters() {
  const { balance: allAccountBalance } = useMultiCurrencyBalance('all');
  const { balance: onBudgetBalance } = useMultiCurrencyBalance('onbudget');
  const { balance: offBudgetBalance } = useMultiCurrencyBalance('offbudget');
  const { balance: closedBalance } = useMultiCurrencyBalance('closed');

  return {
    getAllAccountsBalance: (): Binding<
      'account',
      'accounts-balance'
    > => ({
      name: 'accounts-balance' as const,
      value: allAccountBalance,
      query: undefined,
    }),
    getOnBudgetBalance: (): Binding<
      'account',
      'onbudget-accounts-balance'
    > => ({
      name: 'onbudget-accounts-balance' as const,
      value: onBudgetBalance,
      query: undefined,
    }),
    getOffBudgetBalance: (): Binding<
      'account',
      'offbudget-accounts-balance'
    > => ({
      name: 'offbudget-accounts-balance' as const,
      value: offBudgetBalance,
      query: undefined,
    }),
    getClosedAccountsBalance: (): Binding<
      'account',
      'closed-accounts-balance'
    > => ({
      name: 'closed-accounts-balance' as const,
      value: closedBalance,
      query: undefined,
    }),
  };
}
