import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';

import type { CategoryEntity } from '@actual-app/core/types/models';

import type { Binding, SheetFields, SheetNames } from '#spreadsheet';

import { AccountCurrencyFormat } from './currencyFormatContext';
import { useCategory } from './useCategory';
import { useMulticurrencyAvailable } from './useMulticurrencyAvailable';
import { useOnBudgetAccounts } from './useOnBudgetAccounts';
import { useSyncedPref } from './useSyncedPref';

const NativeCategoryContext = createContext<CategoryEntity['id'] | undefined>(
  undefined,
);

// Inside, amounts are formatted in the category's currency and its own cells
// resolve to their native companions. Other categories' cells don't.
export function CategoryCurrencyFormat({
  categoryId,
  children,
}: {
  categoryId?: CategoryEntity['id'];
  children: ReactNode;
}) {
  const { data: category } = useCategory(categoryId);
  return (
    <NativeCategoryContext.Provider
      value={category?.currency ? category.id : undefined}
    >
      <AccountCurrencyFormat account={category}>
        {children}
      </AccountCurrencyFormat>
    </NativeCategoryContext.Provider>
  );
}

// A category can only use a currency that an open on-budget account holds
export function useCategoryCurrencies() {
  const isAvailable = useMulticurrencyAvailable();
  const [budgetCurrency] = useSyncedPref('defaultCurrencyCode');
  const { data: accounts = [] } = useOnBudgetAccounts();
  return isAvailable
    ? accounts.flatMap(({ currency }) =>
        currency && currency !== budgetCurrency ? [currency] : [],
      )
    : [];
}

export function useCanAddCategoryCurrency(category?: CategoryEntity) {
  const hasCurrencies = useCategoryCurrencies().length > 0;
  return (
    hasCurrencies && !!category && !category.is_income && !category.currency
  );
}

export function useCategoryBinding<
  SheetName extends SheetNames,
  FieldName extends SheetFields<SheetName>,
>(binding: Binding<SheetName, FieldName>): Binding<SheetName, FieldName> {
  const id = useContext(NativeCategoryContext);
  const isNative =
    id &&
    typeof binding === 'string' &&
    [`budget-${id}`, `sum-amount-${id}`, `leftover-${id}`].includes(binding);
  return isNative ? (`${binding}-native` as typeof binding) : binding;
}
