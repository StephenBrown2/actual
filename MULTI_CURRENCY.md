# Multi-Currency Support Pull Request

This pull request introduces support for multiple currencies in Actual Budget.

## Summary of Changes

This pull request introduces comprehensive support for multiple currencies within Actual Budget. The changes span the database schema, core logic, and frontend components, enabling users to manage accounts and transactions in different currencies seamlessly. The implementation is designed to be backward-compatible, with multi-currency features being optional and enabled via a feature flag and user preference.

## Detailed Changes

### Database Schema

The database schema has been updated to support multiple currencies. The following changes have been made:

- **`accounts` table:**
  - A `currency` column has been added to store the currency of the account.
- **`zero_budgets` and `reflect_budgets` tables:**
  - A `currency` column has been added.
- **`transactions` table:**
  - `original_currency`: Stores the currency of the transaction if it's different from the account's currency.
  - `fx_rate_used`: The exchange rate used for the conversion.
  - `fx_source`: The source of the exchange rate (e.g., 'api', 'manual').
  - `fx_as_of`: The date the exchange rate was fetched.
- **`exchange_rates` table:**
  - A new table to cache exchange rates. It includes columns for `from_currency`, `to_currency`, `rate`, `date`, `timestamp`, and `source`.
- **`preferences` table:**
  - `displayCurrencySymbol`: A boolean to control the display of the currency symbol.
  - `enableMultiCurrency`: A boolean to enable or disable multi-currency features.

```mermaid
graph TD
    subgraph "Schema Changes"
        A[accounts] -- "add currency" --> A
        B[transactions] -- "add original_currency, fx_rate_used, fx_source, fx_as_of" --> B
        C[exchange_rates] -- "new table" --> C
        D[preferences] -- "add baseCurrency, displayCurrencySymbol, enableMultiCurrency" --> D
    end
```

### Core Logic

The core logic has been updated to handle multiple currencies.

- **`loot-core/src/shared/currency`**: A new module for handling currencies.
  - `MonetaryUnit.ts`: A new class to represent monetary values, handling arithmetic operations and formatting. It uses `BigInt` for high-precision calculations.
  - `getCurrency.ts`: Provides functions to get currency information.
  - `index.ts`: Exports the currency utilities.
- **`loot-core/src/server/currency`**: New server-side modules for currency-related operations.
  - `exchange-rates.ts`: Manages fetching and caching of exchange rates.
  - `converter.ts`: Handles currency conversions.
  - `budget-service.ts`: Provides currency-aware budget calculations.
- **Backward Compatibility**:
  - The old `loot-core/src/shared/currencies.ts` now re-exports from the new currency module to ensure backward compatibility.

```mermaid
graph TD
    subgraph "Core Logic"
        A[MonetaryUnit] -- "Handles amounts" --> B(Arithmetic & Formatting)
        C[getCurrency] -- "Provides currency data" --> A
        D[exchange-rates] -- "Fetches & caches rates" --> E(converter)
        E -- "Converts amounts" --> F(budget-service)
        F -- "Calculates budget in multiple currencies" --> G(API)
    end
```

### Frontend

The frontend has been updated to support multi-currency features. This includes new components, hooks, and modifications to existing components.

- **New Hooks**:

  - `useMultiCurrency`: Checks if multi-currency is enabled.
  - `useMultiCurrencyFormat`: Provides functions for formatting and parsing currency values.
  - `useMultiCurrencyBalance`: Calculates account balances in multiple currencies.
  - `useCategoryIncomeTotal`: Calculates total income for a category across multiple currencies.
  - `useOnBudgetCurrencies`: Provides a list of currencies used in on-budget accounts.
  - `useUsedCurrencies`: Provides a list of all currencies used in the budget.

- **New Components**:

  - `MultiCurrencyButton`: A button to open a multi-currency input popover.
  - `MultiCurrencyInput`: An input field for allocating funds in multiple currencies.
  - `CurrencyAutocomplete`: An autocomplete component for selecting currencies.
  - `AccountBalance`: Displays the balance of an account, with support for multiple currencies.
  - `ExchangeModal`: A modal for manual exchange rate entry.

- **Updated Components**:
  - Many components have been updated to use the new hooks and components, including `Account`, `Budget`, `TransactionList`, and various input fields.
  - The settings page now includes an option to enable multi-currency support.

```mermaid
graph TD
    subgraph "Frontend Architecture"
        A[useMultiCurrency] --> B{Multi-Currency Enabled?}
        B -- Yes --> C[useMultiCurrencyFormat]
        C --> D[Formatting & Parsing]
        B -- Yes --> E[useMultiCurrencyBalance]
        E --> F[Account Balances]
        G[MultiCurrencyInput] -- "Uses" --> D
        H[Account Components] -- "Use" --> F
    end
```

## Component Replacement Analysis

Several components have been replaced or augmented with new multi-currency-aware versions.

- **`Balance` vs. `AccountBalance`**:

  - `Balance` was a simple component that displayed a single numerical value.
  - `AccountBalance` is a new component that can display balances in multiple currencies. It uses the `useMultiCurrencyBalance` hook to fetch and format the balances.
  - **Backporting**: The logic from `AccountBalance` could be backported to `Balance` by having it accept a `CurrencyAmountMap` instead of a number. The component could then conditionally render either a single currency or a multi-currency display.

- **`Input` vs. `MultiCurrencyInput`**:

  - The standard `Input` component handles simple text or number inputs.
  - `MultiCurrencyInput` is a more complex component that allows users to allocate funds across multiple currencies.
  - **Backporting**: It would be difficult to backport this functionality directly into the existing `Input` component. A better approach would be to use `MultiCurrencyInput` where needed and keep the standard `Input` for simpler cases.

- **`ExpenseCategory` vs. `MultiCurrencyExpenseCategory`**:
  - `ExpenseCategory` displays budget information for a single category in the base currency.
  - `MultiCurrencyExpenseCategory` is a wrapper that can display budget information for a category in multiple currencies.
  - **Backporting**: The functionality of `MultiCurrencyExpenseCategory` could be integrated into `ExpenseCategory`. The component could detect if a category has amounts in multiple currencies and render the appropriate display.

## Areas for Improvement

- **Exchange Rate Service**: The current implementation relies on a hardcoded exchange rate provider. This should be made configurable to allow users to choose their preferred provider.
- **UI/UX**: The UI for multi-currency features is still experimental. Further refinement is needed to make it more intuitive and user-friendly.
- **Performance**: The extensive use of hooks and re-renders could lead to performance issues, especially in large budgets. Performance profiling and optimization are needed.

## Future Work

While the foundational multi-currency support is in place, several areas require further implementation to provide a complete and robust experience.

### Core Functionality

- **Reports**: The reporting infrastructure does not yet fully support multiple currencies. This includes:
  - **Cash Flow Report**: Needs to be updated to aggregate data from multiple currencies correctly.
  - **Custom Reports**: Need to be adapted to handle multi-currency data, including currency selection and conversion.
- **Net Worth**: The net worth calculation currently only considers the base currency. It needs to be updated to convert and aggregate assets from all currencies.
- **Goals**: The goal-setting and tracking feature is not yet currency-aware. This will require:
  - Allowing goals to be set in any currency.
  - Tracking progress towards goals in their specified currency.
  - Converting goal amounts to the base currency for summary views.

### Exchange Rates

- **Historical Rates for Reporting**: While the database can store historical rates, the reporting feature does not yet utilize them. Reports should use the exchange rate from the date of the transaction for accurate historical reporting.
- **Background Updates**: A mechanism for automatically updating exchange rates in the background is needed. This would involve a scheduled service that periodically fetches the latest rates.
- **Configurable Exchange Rate Provider**: The exchange rate provider is currently hardcoded. This should be made configurable to allow users to choose their preferred service (e.g., European Central Bank, Open Exchange Rates).

### User Experience

- **Currency-Specific Formatting**: While the `useMultiCurrencyFormat` hook provides some formatting options, a dedicated UI for managing currency-specific settings is needed. This would allow users to configure:
  - Default formatting for each currency (e.g., symbol, decimal places).
  - Preferred display options for different currencies.
- **Improved Error Handling**: Better error handling is needed for exchange rate fetching and currency conversions.
- **Onboarding**: A better onboarding experience is needed for users enabling multi-currency for the first time. This could include a wizard to set up their base currency and initial exchange rates.
