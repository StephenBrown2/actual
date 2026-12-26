import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';

import { getCurrency } from '@actual-app/core/shared/currencies';
import type { AmountPrecision } from '@actual-app/core/shared/util';
import type { AccountEntity } from '@actual-app/core/types/models';

export type Account = Pick<AccountEntity, 'currency' | 'currency_precision'>;
type AccountCurrency = {
  currency: string;
  currency_precision: AmountPrecision;
};

const CurrencyContext = createContext<AccountCurrency | undefined>(undefined);

export function useAccountCurrency() {
  return useContext(CurrencyContext);
}

export function AccountCurrencyFormat({
  account,
  children,
}: {
  account?: Account;
  children: ReactNode;
}) {
  const currency = account?.currency;
  const value = currency
    ? {
        currency,
        currency_precision:
          account.currency_precision ?? getCurrency(currency).decimalPlaces,
      }
    : undefined;
  return (
    <CurrencyContext.Provider value={value}>
      {children}
    </CurrencyContext.Provider>
  );
}

export function BudgetCurrencyFormat({ children }: { children: ReactNode }) {
  return <AccountCurrencyFormat>{children}</AccountCurrencyFormat>;
}
