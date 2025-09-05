# Multi-Currency Implementation Cleanup

This document outli1. **Production Logging**: The detailed logging in `integerToCurrency` is useful for debugging but might be too verbose for a production environment. It would be better to have this logging behind a feature flag or to use a proper logging library that allows for different log levels.es areas for improvement in the multi-currency implementation.

## `packages/desktop-client/src/components/accounts/Account.tsx`

### Summary of Changes

The `Account.tsx` component has been heavily modified to support multi-currency functionality, especially in the calculation of filtered amounts. The key changes include:

- A new method `getFilteredAmountAllAccounts` has been added to calculate the total amount for all accounts when a filter is applied.
- The existing `getFilteredAmount` method has been updated to handle both single-account and all-accounts scenarios.
- A new API endpoint `api/transactions-filtered-amount` is now used to perform the amount calculation on the server-side, which is better for performance and consistency.
- Extensive `console.log` statements have been added for debugging purposes.

### Areas for Improvement

1. **Remove Debugging Logs**: The code is littered with `console.log` statements. These were likely added for debugging during development and should be removed before merging to production.
2. **Simplify Amount Calculation Logic**: The logic in `getFilteredAmount` and `getFilteredAmountAllAccounts` is a bit complex and could be simplified. For example, the `getFilteredAmount` method now has a nested async IIFE, which makes the code harder to read. This could be refactored into a simpler structure.
3. **Consolidate Amount Calculation**: The two methods `getFilteredAmount` and `getFilteredAmountAllAccounts` have similar logic. It might be possible to consolidate them into a single method that takes the account ID as a parameter (or `null` for all accounts).

## `packages/desktop-client/src/components/util/AmountInput.tsx`

### Summary of Changes

The `AmountInput.tsx` component has been refactored to improve the handling of currency formatting and editing. The changes include:

- The component now uses a `format` object for currency formatting, which centralizes the formatting logic.
- The direct use of `evalArithmetic`, `amountToInteger`, and `appendDecimals` has been removed, which simplifies the component.
- The state management has been updated to better handle the display value when the input is focused or blurred.

### Areas for Improvement

1. **State Management**: The `useEffect` hook that updates the value is a bit complex. It might be possible to simplify this by using a single source of truth for the amount.
2. **Code Duplication**: There is some code duplication in the `onFocus` and `onBlur` handlers. This could be refactored into a shared function.

## `packages/loot-core/src/server/main.ts`

### Summary of Changes

The `main.ts` file in the server has been updated to initialize the new currency services.

- A new call to `initializeCurrencyServices` has been added to the app initialization process.
- The `make-filters-from-conditions` handler now `await`s the result of `rules.conditionsToAQL`, indicating that this function is now asynchronous.

### Areas for Improvement

1. **Error Handling**: The error handling for `initializeCurrencyServices` is basic. It simply logs the error to the console. It might be better to have a more robust error handling mechanism, such as retrying the initialization or gracefully degrading the functionality.

## `packages/loot-core/src/shared/util.ts`

### Summary of Changes

The `util.ts` file has been updated with improvements to currency formatting and parsing.

- The `integerToCurrency` function now includes detailed logging for invalid input values.
- The `currencyToAmount` function now handles Unicode directional formatting characters, making it more robust.

### Areas for Improvement

1. **Production Logging**: The detailed logging in `integerToCurrency` is useful for debugging but might be too verbose for a production environment. It would be better to have this logging behind a feature flag or to use a proper logging library that allows for different log levels.

## `packages/api/utils.js`

### Summary of Changes

The `amountToInteger` and `integerToAmount` functions have been updated to support a variable number of decimal places. This is a good improvement for flexibility, but it's not clear if this is used by the multi-currency feature.

### Areas for Improvement

1. **Usage**: It would be good to verify if this new functionality is actually used. If not, it might be dead code.

## `packages/crdt/*`

### Summary of Changes

A new browser-specific entry point has been created for the `@actual-app/crdt` package. This is a good practice to avoid shipping server-side dependencies (like protobufs) to the browser.

### Areas for Improvement

1. **Clarity**: The use of `globalThis` to access the protobufs is a bit of a hack. It might be better to use a more explicit dependency injection mechanism.

## `packages/desktop-client/src/accounts/accountsSlice.ts`

### Summary of Changes

The `createAccount` async thunk now accepts a `currency` parameter. This is a necessary change for multi-currency support.

### Areas for Improvement

None. This is a straightforward and necessary change.

## `packages/desktop-client/src/components/Modals.tsx`

### Summary of Changes

A new `ExchangeModal` has been added to the list of modals. This is a key part of the multi-currency feature.

### Areas for Improvement

None. This is a necessary change.

## `packages/desktop-client/src/components/accounts/Balance.tsx` and `Header.tsx`

### Summary of Changes

These components have been significantly refactored to support multi-currency balances. The new `MultiCurrencyBalanceDisplay` component is a good addition, as it centralizes the logic for displaying balances in different currencies.

### Areas for Improvement

1. **Consolidation**: The logic in `MultiCurrencyBalanceDisplay` could be simplified. It currently has separate logic for "All accounts" and single accounts. It might be possible to consolidate this into a single, more generic component.

## `packages/desktop-client/src/components/autocomplete/PayeeAutocomplete.tsx`

### Summary of Changes

The `PayeeAutocomplete` component now has a "Make exchange" feature. This is a major piece of new functionality and is well-implemented.

### Areas for Improvement

1. **Complexity**: The logic for filtering exchange payees is a bit complex. It might be possible to simplify this by using a more declarative approach.

## Budget Components

The budget components have seen the most significant changes.

### Summary of Changes

- **`BudgetCategories.jsx`**: This component now has logic to render the new `MultiCurrencyExpenseCategory` and `MultiCurrencyIncomeCategory` components.
- **`ExpenseCategory.tsx`**: A new `onToggleMultiCurrency` callback has been added.
- **`SidebarCategory.tsx` and `SidebarCategoryButtons.tsx`**: These components now support a `currencyLabel` and a `MultiCurrencyButton`.
- **New Components**: A number of new components have been added to support multi-currency budgeting:
  - `MultiCurrencyExpenseCategory.tsx`
  - `MultiCurrencyIncomeCategory.tsx`
  - `CurrencySpecificEnvelopeExpenseCategoryMonth.tsx`
  - `CurrencySpecificEnvelopeIncomeCategoryMonth.tsx`
  - `MultiCurrencyTotalsList.tsx`
  - `AvailableFundsAmount.tsx`
  - `ForNextMonthAmount.tsx`
  - `LastMonthOverspentAmount.tsx`
  - `TotalBudgetedAmount.tsx`
- **`EnvelopeBudgetComponents.tsx`**: A new `MultiCurrencyIncomeDisplay` component has been added.
- **Budget Summary**: The budget summary components (`BudgetSummary.tsx`, `ToBudget.tsx`, `ToBudgetAmount.tsx`) have been updated to use the new multi-currency components.

### Areas for Improvement

1. **Complexity**: The new multi-currency budget components are very complex. It would be beneficial to add more comments to the code to explain the logic.
2. **Code Duplication**: There is some code duplication between the single-currency and multi-currency components. It might be possible to refactor this into a more generic structure.
3. **Dead Code**: The `CurrencySpecificRowWrapper` in `MultiCurrencyExpenseCategory.tsx` seems to be a simple wrapper. It might be possible to remove this and simplify the code.
4. **Read-only Components**: The `TotalRow` in `MultiCurrencyExpenseCategory.tsx` is read-only. This is good, but it's not immediately obvious from the code. It would be good to add a comment to this effect.

## New Components

### `CurrencyAutocomplete.tsx`

A new autocomplete component for currencies has been added. This is a good addition and is well-implemented.

### `AccountBalance.tsx`

A new component for displaying account balances has been added. This is a good, reusable component.
