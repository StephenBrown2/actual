# Multi-Currency Feature Implementation Guide

This document provides a step-by-step guide to implementing the multi-currency feature in Actual Budget, based on the changes in the `multi-currency` branch. The changes are broken down into discrete, sequential commits, each with a clear purpose.

---

## Step 1: Foundational Data Model and Utility Changes

### Commit: `feat: Add currency to accounts and adjust amount utils`

This commit introduces the foundational changes for multi-currency support. It adds a `currency` field to the data model for accounts and updates core utility functions to handle different currency precisions.

1. **Database Migration:**

   - Create a new database migration to add a `currency` column to the `accounts` table.
   - This column will be a `TEXT` type and can be `NULL`. The default currency of the budget will be used if it's null.
   - Example migration SQL: `ALTER TABLE accounts ADD COLUMN currency TEXT;`

2. **Update Amount Utilities:**

   - In `packages/api/utils.js`, modify `amountToInteger` and `integerToAmount` to accept an optional `decimalPlaces` argument. This allows handling currencies with different numbers of decimal places.

   ```javascript
   // packages/api/utils.js

   export function amountToInteger(n, decimalPlaces = 2) {
     const multiplier = Math.pow(10, decimalPlaces);
     return Math.round(n * multiplier);
   }

   export function integerToAmount(n, decimalPlaces = 2) {
     const divisor = Math.pow(10, decimalPlaces);
     return parseFloat((n / divisor).toFixed(decimalPlaces));
   }
   ```

3. **Update Account Creation Logic:**

   - In `packages/desktop-client/src/accounts/accountsSlice.ts`, update the `createAccount` async thunk to accept and pass a `currency` property to the backend.

   ```typescript
   // packages/desktop-client/src/accounts/accountsSlice.ts

   type CreateAccountPayload = {
     name: string;
     balance: number;
     offBudget: boolean;
     currency?: string; // Add currency field
   };

   export const createAccount = createAppAsyncThunk(
     `${sliceName}/createAccount`,
     async ({ name, balance, offBudget, currency }: CreateAccountPayload) => {
       const id = await send('account-create', {
         name,
         balance,
         offBudget,
         currency, // Pass currency to the backend
       });
       return id;
     },
   );
   ```

4. **Backend `account-create` Method:**
   - Update the corresponding `account-create` method on the backend (in `packages/loot-core/src/server/accounts.ts`, not present in the diff) to accept the `currency` parameter and store it in the database when creating a new account.

---

## Step 2: Backend Support for Currency Conversion

### Commit: `feat: Add API for currency-aware calculations`

This commit introduces a new backend API endpoint to handle calculations involving multiple currencies, ensuring that amounts are correctly converted to the user's base currency for display.

#### Implementation Details

1. **Create New API Endpoint:**

   - On the backend (in `packages/loot-core/src/server/api.ts`, not present in the diff), create a new API endpoint named `api/transactions-filtered-amount`.
   - This endpoint should accept an `accountId` (which can be an empty string for "All accounts") and a serialized AQL query string.
   - **Logic:**
     1. Parse the JSON query string.
     2. If `accountId` is provided, add a filter condition for that account to the query.
     3. Execute the query to get a list of transactions.
     4. Fetch the user's base currency and all available exchange rates.
     5. Iterate through the transactions. For each transaction, if its account's currency is different from the base currency, convert its amount using the appropriate exchange rate.
     6. Sum up all the (potentially converted) amounts.
     7. Return the final, single-value integer amount in the base currency.

2. **Update Client-Side Data Fetching:**

   - In `packages/desktop-client/src/components/accounts/Account.tsx`, modify `getFilteredAmount` to use this new endpoint. This simplifies the client-side logic by offloading conversion to the backend.
   - Create a new method `getFilteredAmountAllAccounts` for the "All accounts" view, which also uses the new endpoint.

   ```typescript
   // packages/desktop-client/src/components/accounts/Account.tsx

   // In getFilteredAmount method
   try {
     const amount = await send('api/transactions-filtered-amount', {
       accountId: this.props.accountId,
       query: JSON.stringify(this.currentQuery.serialize()),
     });
     return amount || 0;
   } catch (error) {
     console.error('getFilteredAmount error:', error);
     return 0;
   }

   // New method
   getFilteredAmountAllAccounts = async () => {
     if (!this.currentQuery) {
       return 0;
     }
     try {
       const serializedQuery = this.currentQuery?.serialize() || {};
       const queryString: string = JSON.stringify(serializedQuery) || '{}';
       const amount = await send('api/transactions-filtered-amount', {
         accountId: '', // empty string means all accounts
         query: queryString,
       });
       return typeof amount === 'number' ? amount : 0;
     } catch (error) {
       console.error('getFilteredAmountAllAccounts error:', error);
       return 0;
     }
   };

   // In updateAccounts method
   // ...
   filteredAmount: await (async () => {
     if (this.props.accountId) {
       return await this.getFilteredAmount();
     } else {
       return await this.getFilteredAmountAllAccounts();
     }
   })(),
   // ...
   ```

---

## Step 3: UI for Currency-Aware Balances

### Commit: `feat: Display currency-aware account balances`

This commit updates the UI to correctly display account balances, taking into account their currency. It introduces new components and hooks to handle formatting and multi-currency aggregation.

#### Implementation Details

1. **Create `AccountBalance` Component:**

   - Create a new file `packages/desktop-client/src/components/accounts/AccountBalance.tsx`.
   - This component will be a simple wrapper around `CellValue` that accepts a `currency` prop and passes it for formatting.

2. **Update `Balance.tsx`:**

   - In `packages/desktop-client/src/components/accounts/Balance.tsx`, make the following changes:
   - Update `DetailedBalance` to accept a `currency` prop and use the `useMultiCurrencyFormat` hook to format the balance correctly.
   - Create a new internal component `MultiCurrencyBalanceDisplay`. This component will be responsible for showing the total balance in the "All accounts" view. It uses a `useMultiCurrencyBalance` hook (which you'll need to create) to fetch the aggregated balance from the backend.
   - Update `FilteredBalance` and `MoreBalances` to be currency-aware, passing the `currency` prop to `DetailedBalance`.
   - In the main `Balances` component, replace the direct `CellValue` usage with the new `MultiCurrencyBalanceDisplay` component.

3. **Update `Header.tsx`:**
   - In `packages/desktop-client/src/components/accounts/Header.tsx`, pass the `accountId` to the `Balances` component so it can distinguish between single account and "All accounts" views.

---

## Step 4: Implement Currency Exchange Transfers

### Commit: `feat: Add currency exchange transfer functionality`

This commit introduces the ability to perform "exchanges" between accounts of different currencies. This involves updating the payee autocomplete to trigger an exchange modal.

#### Implementation Details

1. **Create `CurrencyAutocomplete` Component:**

   - Create a new file `packages/desktop-client/src/components/autocomplete/CurrencyAutocomplete.tsx`.
   - This component will provide an autocomplete input for selecting from a list of currencies currently in use in the user's budget.

2. **Update `PayeeAutocomplete.tsx`:**

   - In `packages/desktop-client/src/components/autocomplete/PayeeAutocomplete.tsx`, add the logic for initiating a currency exchange.
   - Add a new `showMakeExchange` prop and a corresponding "Make exchange" button.
   - When "Make exchange" is clicked, filter the list of transfer payees to only show accounts with a different currency from the current account.
   - Add a new `onExchange` callback prop. When a user selects a transfer payee while in exchange mode, call this function with the target account ID. This will be used to open the `ExchangeModal`.

3. **Create `ExchangeModal`:**
   - In `packages/desktop-client/src/components/Modals.tsx`, add a case for the new `exchange` modal type.
   - Create the `ExchangeModal` component (e.g., `packages/desktop-client/src/components/modals/ExchangeModal.tsx`, not present in diff).
   - This modal should:
     - Take the `from` and `to` account IDs.
     - Display the currencies of both accounts.
     - Provide inputs for the amount to be transferred from the source account and the amount to be received in the destination account.
     - Show the calculated exchange rate.
     - Allow the user to confirm the exchange, which will create two linked transactions (a withdrawal from the source account and a deposit into the destination account).

---

## Step 5: Introduce Multi-Currency Budgeting UI

### Commit: `feat: Introduce multi-currency UI for budget categories`

This is a major UI change that allows users to budget for specific categories in multiple currencies.

#### Implementation Details

1. **Create `MultiCurrencyButton`:**

   - Create `packages/desktop-client/src/components/budget/MultiCurrencyButton.tsx`.
   - This button displays a globe icon and is only visible on expense categories if multi-currency is enabled and there are multiple on-budget account currencies.
   - Clicking it will toggle the multi-currency view for that category.

2. **Integrate the Button:**

   - Add the `MultiCurrencyButton` to `packages/desktop-client/src/components/budget/SidebarCategoryButtons.tsx`.
   - Plumb the `onToggleMultiCurrency` callback up through `SidebarCategory.tsx` and `ExpenseCategory.tsx` to `BudgetCategories.jsx`.

3. **Manage Multi-Currency State in `BudgetCategories`:**

   - In `packages/desktop-client/src/components/budget/BudgetCategories.jsx`:
   - Add a state variable `multiCurrencyCategories` (a `Set`) to track which categories are in multi-currency mode.
   - Implement the `onToggleMultiCurrency` callback. When a category is toggled on, it should call a new budget action `initialize-multi-currency-budget`. This backend action (which you need to create) will copy the existing budgeted amount for that month into the new field for the default currency.
   - In the render logic, check if a category's ID is in `multiCurrencyCategories`. If so, render the new `MultiCurrencyExpenseCategory` or `MultiCurrencyIncomeCategory` component instead of the standard one.

4. **Create Multi-Currency Category Components:**
   - Create `packages/desktop-client/src/components/budget/MultiCurrencyExpenseCategory.tsx`. This component will render a "Total" row and then a sub-row for each active currency.
   - Create `packages/desktop-client/src/components/budget/MultiCurrencyIncomeCategory.tsx`. This component will do the same for income categories, but it will only show rows for currencies that have received income in that category.

---

## Step 6: Implement Currency-Specific Budget Month Views

### Commit: `feat: Implement currency-specific month components`

This commit provides the detailed month-by-month cells for the new multi-currency budget view.

#### Implementation Details

1. **Backend Spreadsheet Functions:**

   - You will need to create several new spreadsheet functions and backend methods (not in diff).
   - `budget/ensure-currency-specific-fields`: A method that, when called, ensures the necessary spreadsheet cells exist for a given category, month, and currency.
   - `budget-amount-currency`: A budget action that saves a budgeted amount for a specific category, month, and currency.
   - New spreadsheet bindings to read currency-specific budgeted amounts, spent amounts, and balances.

2. **Create Month Components:**

   - **`CurrencySpecificEnvelopeExpenseCategoryMonth.tsx`**: This component is a single month's cell for an expense category in a specific currency. It contains:
     - An editable "budgeted" amount for that currency.
     - A display of the "spent" amount in that currency.
     - A display of the remaining "balance" in that currency.
   - **`TotalExpenseCategoryMonth.tsx`**: This is a read-only component that shows the aggregated totals (budgeted, spent, balance) for a category, converted to the base currency. It uses a new `useCategoryBudgetSummary` hook to get this data from the backend.
   - **`CurrencySpecificEnvelopeIncomeCategoryMonth.tsx`**: A read-only component showing the total income received in a specific currency for an income category.

3. **Create New Hooks:**
   - `useCurrencySpecificAmount`: Fetches the total spent/received amount for a given category and currency.
   - `useCurrencySpecificBudget`: Fetches the budgeted amount for a given category and currency.
   - `useCategoryBudgetSummary`: Fetches the base-currency-converted summary for a category from the backend.

---

## Step 7: Update Budget Summary for Multi-Currency

### Commit: `feat: Update budget summary totals for multi-currency`

This commit makes the header summary of the budget page (Available Funds, etc.) aware of multiple currencies.

#### Implementation Details

1. **Backend Spreadsheet Fields:**

   - Create new spreadsheet cells/bindings on the backend to calculate summary totals broken down by currency. Examples from the diff include:
     - `available-funds-by-currency`
     - `last-month-overspent-by-currency`
     - `total-budgeted-by-currency`
     - `sum-amount-by-currency-<categoryId>`
   - These cells should hold a JSON string representing a map of currency codes to amounts, e.g., `{"USD": 50000, "EUR": 25000}`.

2. **Create New Summary Components:**

   - For each part of the summary, create a new component that can render the multi-currency value.
   - `AvailableFundsAmount.tsx`
   - `LastMonthOverspentAmount.tsx`
   - `TotalBudgetedAmount.tsx`
   - `ForNextMonthAmount.tsx`
   - These components will use `useEnvelopeSheetValue` to get the JSON string from the spreadsheet, parse it, and then format it for display (e.g., "$500.00 | €250.00").

3. **Update `BudgetSummary.tsx`:**
   - Create a new `MultiCurrencyTotalsList.tsx` component.
   - In `packages/desktop-client/src/components/budget/envelope/budgetsummary/BudgetSummary.tsx`, conditionally render `MultiCurrencyTotalsList` instead of the old `TotalsList` if the multi-currency feature is enabled.

---

## Step 8: Tooling and Build Changes

### Commit: `chore: Update tooling and build configurations`

This commit includes miscellaneous updates to the project's build tooling and dependencies to support the new code and improve compatibility.

#### Implementation Details

1. **Update Dependencies:**

   - In the root `package.json`, update the versions of `@typescript-eslint/parser` and `typescript-eslint` to the versions specified in the diff.

2. **Refactor `crdt` Package:**
   - In `packages/crdt/package.json`, add an `exports` map to define separate entry points for browser and Node.js environments.
   - Create a new file `packages/crdt/src/browser.ts`. This file will be the entry point for browsers. It exports the core CRDT functions but avoids importing the CJS protobuf bundle directly, instead accessing it from a global variable.
   - Modify `packages/crdt/src/index.ts` to be the Node.js entry point, which continues to import the protobuf definitions directly.
   - This change prevents bundlers from including Node.js-specific code in the client build.
