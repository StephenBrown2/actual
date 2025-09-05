# Multi-Currency Implementation Guide for Actual Budget

This guide provides detailed step-by-step instructions for implementing multi-currency support in Actual Budget from scratch. The implementation is based on the comprehensive diff analysis and maintains backwards compatibility.

## Overview

The multi-currency implementation adds support for:

- Multiple currencies per budget
- Currency-specific account balances
- Exchange rate management and conversion
- Multi-currency budget calculations
- Currency exchange transactions
- Enhanced transaction table with currency columns

## Prerequisites

- Node.js and TypeScript environment
- Yarn package manager
- Access to ExchangeRate-API.com and CoinGecko API keys (optional but recommended)
- Understanding of React, TypeScript, and database schema design

## Implementation Steps

### Step 1: Database Schema Migration

**Title:** Add multi-currency support to database schema

**Description:** Create database migration to add currency fields to existing tables and create exchange rates table for rate caching.

**Files to modify:**

- `packages/loot-core/migrations/1757011200000_add_multi_currency_support.sql` (new)
- `packages/loot-core/migrations/1757011201000_add_currency_preferences.sql` (new)

**Implementation:**

1. Add `currency_code` column to `accounts` table
2. Add `currency_code` column to `zero_budgets` and `reflect_budgets` tables
3. Add multi-currency fields to `transactions` table:
   - `original_currency_code` (TEXT)
   - `fx_rate_used` (REAL)
   - `fx_source` (TEXT: 'api', 'manual', 'fixed')
   - `fx_as_of` (TEXT: ISO date)
   - `to_base` (INTEGER)
4. Create `exchange_rates` table for rate caching:
   - `from_currency` (TEXT NOT NULL)
   - `to_currency` (TEXT NOT NULL)
   - `rate` (REAL NOT NULL)
   - `date` (TEXT NOT NULL: ISO date (YYYY-MM-DD))
   - `timestamp` (TEXT NOT NULL DEFAULT NOW: ISO datetime when rate was fetched)
   - `source` (TEXT NOT NULL: 'api', 'manual')
   - `UNIQUE(from_currency, to_currency, date)`
5. Add currency preferences to preferences table

**Backwards Compatibility:** All new fields in existing tables are nullable, existing data remains functional.

---

### Step 2: Core Currency Infrastructure

**Title:** Implement core currency utilities and MonetaryUnit class

**Description:** Create the foundation currency classes and utilities that will be used throughout the application.

**Files to create/modify:**

- `packages/loot-core/src/shared/currency/getCurrency.ts` (new)
- `packages/loot-core/src/shared/currency/MonetaryUnit.ts` (new)
- `packages/loot-core/src/shared/currency/index.ts` (new)
- `packages/loot-core/src/shared/currency/MonetaryUnit.test.ts` (new)
- `packages/loot-core/src/shared/currencies.ts` (modify)

**Implementation:**

1. Define Currency interface with ISO codes, symbols, and decimal places
2. Implement MonetaryUnit class for high-precision currency calculations
3. Create currency list utilities for ISO4217 and crypto currencies
4. Add comprehensive test coverage for MonetaryUnit operations
5. Update legacy currencies.ts to use new currency module

**Key Features:**

- Support for 14 decimal places precision
- Arithmetic operations (add, subtract, multiply, divide)
- Currency conversion with exchange rates
- Proper formatting with symbols and locale support

---

### Step 3: Exchange Rate Management System

**Title:** Implement exchange rate providers and caching system

**Description:** Create a robust system for fetching and caching exchange rates from multiple providers.

**Files to create:**

- `packages/loot-core/src/server/currency/exchange-rates.ts`
- `packages/loot-core/src/server/currency/prefs.ts`

**Implementation:**

1. Create ExchangeRateProvider interface
2. Implement multiple providers:
   - Mempool.space API (free, Bitcoin-focused)
   - ExchangeRate-API.com (requires API key)
   - CoinGecko API (for crypto)
3. Add rate caching in database
4. Implement periodic rate updates
5. Add manual rate override functionality

**Configuration:**

- Add API key preferences for external services
- Configure update intervals and cache policies
- Handle rate source attribution ('api', 'manual', 'fixed')

---

### Step 4: Currency Conversion Service

**Title:** Implement currency conversion utilities and API endpoints

**Description:** Create the core conversion service that handles all currency conversions throughout the application.

**Files to create:**

- `packages/loot-core/src/server/currency/converter.ts`
- `packages/loot-core/src/server/currency/index.ts`

**Implementation:**

1. Create CurrencyConverter class with conversion methods
2. Add support for different conversion sources (API, manual, fixed)
3. Implement integer amount conversion for compatibility
4. Add transaction amount conversion with date-specific rates
5. Create API endpoints for frontend conversion requests

**API Endpoints:**

- `api/currency-convert-integer`: Convert integer amounts between currencies
- Support for historical rate conversion using transaction dates

---

### Step 5: Multi-Currency Budget Service

**Title:** Implement budget calculations with multi-currency support

**Description:** Extend the budget system to handle currency-specific budgets and calculations.

**Files to create:**

- `packages/loot-core/src/server/currency/budget-service.ts`
- `packages/loot-core/src/server/budget/actions.ts` (modify)
- `packages/loot-core/src/server/budget/app.ts` (modify)

**Implementation:**

1. Create MultiCurrencyBudgetService class
2. Add currency-specific budget setting/getting methods
3. Implement category budget summaries with currency breakdown
4. Add currency-specific transaction aggregation
5. Extend budget actions for currency support

**Key Methods:**

- `setBudgetForCategory()`: Set budget amount for specific currency
- `getBudgetedByCurrency()`: Get all currency budgets for category
- `getCategoryBudgetSummary()`: Complete budget analysis by currency
- `getUsedCurrenciesInMonth()`: Track active currencies

---

### Step 6: Backend API Extensions

**Title:** Add multi-currency API endpoints and handlers

**Description:** Extend the API layer to support multi-currency operations and data retrieval.

**Files to modify:**

- `packages/loot-core/src/server/api.ts`
- `packages/loot-core/src/types/api-handlers.ts`

**Implementation:**

1. Add multi-currency balance calculation endpoints:
   - `api/all-accounts-balance`
   - `api/onbudget-accounts-balance`
   - `api/offbudget-accounts-balance`
   - `api/closed-accounts-balance`
2. Add currency-specific budget endpoints
3. Add transaction filtering with currency conversion
4. Add currency list and preference endpoints

**Balance Calculation Logic:**

- Query transactions with account currencies
- Convert amounts to base currency using exchange rates
- Handle conversion failures gracefully
- Support both on-budget and off-budget calculations

---

### Step 7: Spreadsheet Engine Extensions

**Title:** Extend spreadsheet system for currency-specific calculations

**Description:** Add currency-specific fields and calculations to the spreadsheet engine.

**Files to modify:**

- `packages/loot-core/src/server/budget/base.ts`
- `packages/loot-core/src/server/budget/envelope.ts`
- `packages/desktop-client/src/spreadsheet/bindings.ts`
- `packages/desktop-client/src/spreadsheet/index.ts`

**Implementation:**

1. Add currency-specific amount fields:
   - `sum-amount-by-currency-{currency}-{categoryId}`
   - `budget-by-currency-{currency}-{categoryId}`
2. Create currency-specific budget fields
3. Implement currency aggregation functions
4. Add currency-specific summary calculations

**Key Features:**

- Dynamic field creation for each currency-category combination
- Currency-specific budget tracking
- Multi-currency available funds calculation
- Currency-specific overspent tracking

---

### Step 8: Frontend Currency Hooks

**Title:** Create React hooks for multi-currency functionality

**Description:** Implement custom hooks to provide multi-currency functionality to React components.

**Files to create:**

- `packages/desktop-client/src/hooks/useMultiCurrency.ts`
- `packages/desktop-client/src/hooks/useMultiCurrencyFormat.ts`
- `packages/desktop-client/src/hooks/useMultiCurrencyBalance.ts`
- `packages/desktop-client/src/hooks/useOnBudgetCurrencies.ts`
- `packages/desktop-client/src/hooks/useUsedCurrencies.ts`
- `packages/desktop-client/src/hooks/useCurrencySpecificAmount.ts`
- `packages/desktop-client/src/hooks/useCurrencySpecificBudget.ts`

**Implementation:**

1. `useMultiCurrency()`: Check if multi-currency is enabled
2. `useMultiCurrencyFormat()`: Format amounts with currency symbols
3. `useMultiCurrencyBalance()`: Get account balances by type
4. `useOnBudgetCurrencies()`: Get list of currencies used in on-budget accounts
5. `useCurrencySpecificAmount()`: Get category amounts by currency
6. `useCurrencySpecificBudget()`: Get budget amounts by currency

**Key Features:**

- Reactive updates when currencies change
- Error handling and loading states
- Integration with existing preference system

---

### Step 9: Multi-Currency UI Components

**Title:** Create UI components for multi-currency display and interaction

**Description:** Implement React components for displaying and managing multi-currency data.

**Files to create/modify:**

- `packages/desktop-client/src/components/budget/MultiCurrencyExpenseCategory.tsx`
- `packages/desktop-client/src/components/budget/MultiCurrencyIncomeCategory.tsx`
- `packages/desktop-client/src/components/budget/CurrencySpecificEnvelopeExpenseCategoryMonth.tsx`
- `packages/desktop-client/src/components/MultiCurrencyButton.tsx`
- `packages/desktop-client/src/modals/ExchangeModal.tsx`

**Implementation:**

1. Multi-currency category components with currency breakdown
2. Currency-specific budget input components
3. Exchange modal for currency exchange transactions
4. Multi-currency button for toggling currency views

**Key Features:**

- Currency-specific amount display
- Budget input with currency selection
- Exchange transaction creation
- Responsive design for multiple currencies

---

### Step 10: Transaction Table Enhancements

**Title:** Add currency columns and functionality to transaction table

**Description:** Extend the transaction table to display currency information and support multi-currency operations.

**Files to modify:**

- `packages/desktop-client/src/components/transactions/TransactionTable.jsx`
- `packages/desktop-client/src/components/transactions/TransactionList.jsx`

**Implementation:**

1. Add currency column to transaction display
2. Show original currency and converted amounts
3. Add currency exchange indicators
4. Support currency-specific filtering and sorting

**Display Logic:**

- Show original currency for foreign currency transactions
- Display exchange rate information
- Indicate conversion source (API, manual, fixed)

---

### Step 11: Account Management Updates

**Title:** Add currency selection to account creation and management

**Description:** Update account forms and management to support currency assignment.

**Files to modify:**

- `packages/desktop-client/src/components/accounts/AccountForm.jsx`
- `packages/desktop-client/src/components/accounts/AccountList.jsx`
- `packages/loot-core/src/server/accounts/app.ts`

**Implementation:**

1. Add currency selection to account creation form
2. Display account currencies in account list
3. Update account balance calculations for multi-currency
4. Handle currency changes for existing accounts

**Key Features:**

- Default to base currency for new accounts
- Currency validation and conversion
- Account balance display in account currency

---

### Step 12: Budget UI Updates

**Title:** Update budget components to support multi-currency display

**Description:** Modify budget display components to show currency-specific information.

**Files to modify:**

- `packages/desktop-client/src/components/budget/BudgetCategories.jsx`
- `packages/desktop-client/src/components/budget/BudgetSummary.jsx`
- `packages/desktop-client/src/components/budget/ExpenseCategoryMonth.jsx`

**Implementation:**

1. Add currency breakdown to category displays
2. Show multi-currency budget summaries
3. Update budget input forms for currency selection
4. Add currency-specific progress indicators

**Display Features:**

- Currency-specific budget vs actual comparisons
- Multi-currency available funds display
- Currency exchange rate indicators

---

### Step 13: Settings and Preferences

**Title:** Add multi-currency settings to application preferences

**Description:** Create settings UI for multi-currency configuration and API key management.

**Files to modify:**

- `packages/desktop-client/src/components/settings/index.js`
- `packages/desktop-client/src/components/settings/CurrencySettings.jsx` (new)

**Implementation:**

1. Add multi-currency feature toggle
2. API key configuration for exchange rate providers
3. Default currency selection
4. Currency display preferences (symbols, formatting)

**Settings Options:**

- Enable/disable multi-currency feature
- Set default/base currency
- Configure API keys for rate providers
- Currency display format preferences

---

### Step 14: Feature Flag Integration

**Title:** Integrate multi-currency behind feature flags

**Description:** Add feature flag support to control multi-currency availability.

**Files to modify:**

- `packages/desktop-client/src/hooks/useFeatureFlag.js`
- `packages/loot-core/src/server/main.ts`

**Implementation:**

1. Add 'currency' feature flag
2. Check feature flag in multi-currency hooks
3. Graceful degradation when feature is disabled
4. Feature flag synchronization across clients

**Flag Logic:**

- Feature flag + user preference determines availability
- Default to disabled for backwards compatibility
- Allow per-user enablement

---

### Step 15: Testing and Validation

**Title:** Add comprehensive tests for multi-currency functionality

**Description:** Create unit and integration tests to validate multi-currency implementation.

**Files to create:**

- `packages/loot-core/src/shared/currency/MonetaryUnit.test.ts`
- `packages/loot-core/src/server/currency/converter.test.ts`
- `packages/desktop-client/src/hooks/useMultiCurrency.test.ts`

**Implementation:**

1. Unit tests for MonetaryUnit operations
2. Integration tests for currency conversion
3. Component tests for multi-currency UI
4. End-to-end tests for complete workflows

**Test Coverage:**

- Currency arithmetic operations
- Exchange rate fetching and caching
- Multi-currency budget calculations
- UI component interactions

---

### Step 16: Documentation and Migration

**Title:** Create documentation and migration guides

**Description:** Document the multi-currency feature and provide migration guidance.

**Files to create:**

- `MULTI_CURRENCY_IMPLEMENTATION_GROK.md` (this file)
- `packages/desktop-client/README_MULTI_CURRENCY.md`
- Migration guides for existing users

**Implementation:**

1. User documentation for multi-currency features
2. Developer documentation for API usage
3. Migration guide for existing budgets
4. Troubleshooting and FAQ

---

## Backwards Compatibility Strategy

1. **Database Fields:** All new fields are nullable, existing data works unchanged
2. **API Endpoints:** New endpoints don't break existing functionality
3. **UI Components:** Feature-flagged, disabled by default
4. **Calculations:** Fall back to single-currency logic when multi-currency disabled
5. **Preferences:** Default to existing behavior

## Performance Considerations

1. **Exchange Rate Caching:** Cache rates to minimize API calls
2. **Lazy Loading:** Load currency data only when needed
3. **Batch Operations:** Group currency conversions for efficiency
4. **Memory Management:** Clean up unused currency-specific fields

## Security Considerations

1. **API Keys:** Secure storage of exchange rate API keys
2. **Rate Limiting:** Implement rate limiting for external API calls
3. **Data Validation:** Validate currency codes and amounts
4. **Error Handling:** Graceful handling of conversion failures

## Deployment Strategy

1. **Database Migration:** Run schema migrations before deployment
2. **Feature Flag:** Deploy with feature disabled, enable gradually
3. **API Keys:** Configure API keys in production environment
4. **Monitoring:** Monitor exchange rate API usage and performance
5. **Rollback Plan:** Ability to disable feature if issues arise

## Future Enhancements

1. **Historical Rates:** Enhanced support for historical exchange rates
2. **Currency Alerts:** Notifications for favorable exchange rates
3. **Advanced Reporting:** Multi-currency financial reports
4. **Mobile Support:** Multi-currency features for mobile clients
5. **Integration APIs:** Third-party integration for additional rate providers

This implementation provides a comprehensive multi-currency solution that maintains backwards compatibility while adding powerful new functionality to Actual Budget.
