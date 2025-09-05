# Multi-currency implementation guide (commit-style, reproducible)

This document breaks the multi-currency changes into discrete, sequential, backward-compatible commits. Each segment includes a 72-char (or fewer) subject line and a detailed body with concrete steps an LLM or junior developer can follow to reproduce the implementation from a clean baseline.

## Assumptions and goals

- Maintain backwards compatibility when multi-currency is disabled (default behavior unchanged).
- Use existing preferences (synced) to store default/base currency.
- Store account currency at account-level; categories can be budgeted in multiple currencies but remain a single logical category.
- Support currency-aware formatting and integer storage of amounts (minor units), with variable decimal places per currency.
- Provide UI affordances for currency exchange between accounts with different currencies.
- Provide multi-currency aware balances in Accounts and Budget screens; show total (in base currency) and per-currency views where appropriate.
- Add server-side endpoints and spreadsheet dynamic bindings to power the UI.

## Legend

- Paths refer to the Actual monorepo layout in this workspace.
- “Add” means create a new file; “Update” means modify existing.
- When a step references new hooks/endpoints/bindings not yet present, implement them in that step.

## 1. Bump lint tooling to unblock TS rules for new patterns

Subject: chore: bump typescript-eslint deps for lint stability

Body:

- Update devDependencies in package.json:
  - @typescript-eslint/parser: ^8.40.0
  - typescript-eslint: ^8.40.0

Why:

- Newer code patterns and TS types introduced by multi-currency require current parser and plugin to avoid spurious lint failures.

Files:

- Update: package.json (devDependencies only)

## 2. Generalize amount <-> integer helpers for variable decimals

Subject: feat(api): support variable decimal places in money utils

Body:

- Update money conversion helpers to handle currencies with non-2 decimals.
- Add decimalPlaces param with default = 2 to keep backward compatibility.

Implementation:

- Update: packages/api/utils.js
  - amountToInteger(n, decimalPlaces = 2) -> Math.round(n \* 10^decimalPlaces)
  - integerToAmount(n, decimalPlaces = 2) -> (n / 10^decimalPlaces).toFixed(decimalPlaces)

Notes:

- Later, currency-aware callers will pass a currency-specific decimal count.
- The default behavior preserves existing 2-decimal logic.

## 3. Fix Input to forward onKeyDown to consumers

Subject: fix(component-lib): forward onKeyDown to Input props

Body:

- Forward onKeyDown through Input to ensure key handling works in new editors.
- Keeps existing onKeyUp behavior.

Implementation:

- Update: packages/component-library/src/Input.tsx
  - Add onKeyDown={e => props.onKeyDown?.(e)} next to onKeyUp.

## 4. Add crdt browser entry to avoid require() in browser

Subject: feat(crdt): add browser entry avoiding CJS protobuf import

Body:

- In the crdt package, add an exports map with a browser entry that does not import the CJS-generated sync_pb.js, preventing "require is not defined" in browsers.
- Keep Node (default) entry importing protobufs for side effects.

Implementation:

- Update: packages/crdt/package.json
  - Add exports map for "." with browser/import/require/types.
- Add: packages/crdt/src/browser.ts
  - Re-export crdt utilities; expose proto shapes from globalThis.proto softly (undefined in browser).
- Update: packages/crdt/src/index.ts
  - Clarify it is the Node entry importing ./proto/sync_pb.js.

Back-compat:

- Node flows unchanged; browser builds now avoid require errors.

## 5. Add currency to account creation and plumbing

Subject: feat(accounts): add optional currency on account create

Body:

- Extend account creation workflow to carry a currency code (e.g. "USD").
- Maintain BWC: if not provided, default to base currency preference.

Implementation:

- Update: packages/desktop-client/src/accounts/accountsSlice.ts
  - Extend CreateAccountPayload with optional currency?: string.
  - Pass currency through send('account-create', ...).
- Server (not shown in diff):
  - Extend 'account-create' handler to accept and store currency.
  - Migrate DB (if needed) to add currency column (nullable) on accounts.
  - Default currency for existing and new accounts when omitted = defaultCurrencyCode pref.

## 6. Introduce global multi-currency hooks and prefs

Subject: feat(hooks): add multi-currency prefs and formatting

Body:

- Implement core hooks used throughout UI (referenced later):
  - useMultiCurrency(): { isMultiCurrencyEnabled: boolean }
  - useMultiCurrencyFormat(): helpers
    - formatFromIntegerAmount(value: number, currency: string, opts?)
    - formatSingleCurrency(value: MonetaryUnit|number, currency, opts?)
    - formatMultiCurrency(amounts: {currency, amount, isBaseCurrency?}[], opts?)
    - getAvailableCurrencies(): { [code]: { isoCode, currencySymbol, decimals } }
  - useOnBudgetCurrencies(): { currencies: string[], isLoading, error }
  - useUsedCurrencies(month): { currencies: string[], isLoading, error }
  - useSyncedPref('defaultCurrencyCode'): [string, set]

Implementation notes:

- Place hooks under packages/desktop-client/src/hooks/ (as in repo conventions).
- Formatting should use integer minor units -> string with proper decimals and symbol.
- Base currency comes from 'defaultCurrencyCode' synced pref.
- Derive useOnBudgetCurrencies from on-budget accounts' currencies (non-closed).

Back-compat:

- Keep legacy format hooks intact; multi-currency wrappers call them as needed.

## 7. Add CurrencyInput and MultiCurrencyAllocation components

Subject: feat(ui): currency input and multi-currency allocation

Body:

- Add reusable components for entering amounts with currency selection and splitting an amount across multiple currencies.
- Backed by MonetaryUnit helper for parsing/normalization.

Implementation:

- Add: packages/desktop-client/src/components/budget/MultiCurrencyInput.tsx
  - CurrencyInput: text input + currency selector, emits MonetaryUnit
  - MultiCurrencyAllocation: manages array of { currency, amount: MonetaryUnit }

Usage:

- To be leveraged in exchange modal and future flows.

## 8. Accounts header: multi-currency aware balances

Subject: feat(accounts): multi-currency balances for all accounts

Body:

- All-accounts view should display total balance converted to base currency.
- Individual accounts continue to display in account currency.

Implementation:

- Update: packages/desktop-client/src/components/accounts/Balance.tsx
  - Add optional currency parameter
  - Add MultiCurrencyBalanceDisplay for the headline balance:
    - For all accounts: use useMultiCurrencyBalance('all') and defaultCurrencyCode for formatting.
    - For single account: fall back to CellValue with currency awareness.
  - Thread currency into DetailedBalance, MoreBalances, SelectedBalance, FilteredBalance.
- Update: packages/desktop-client/src/components/accounts/Header.tsx
  - Pass accountId into Balances for per-account logic.

Dependencies:

- Implement useMultiCurrencyBalance(scope) hook:
  - scope==='all' returns base-currency total across all accounts (conversion applied server-side or in hook via rates).

Back-compat:

- When multi-currency disabled or only one currency exists, behavior matches legacy.

## 9. CommandBar: multi-currency aware balances

Subject: feat(api): add multi-currency aware balances to Command Bar

Body:

- Updates allAccountBalance to compute the sum of all accounts transactions, converting from each account's currency to base currency.
- Updates BalanceRow to be currency-aware, displaying the amount in the proper formatting for the given currency code

Implementation:

- Update: packages/desktop-client/src/components/CommandBar.tsx
  - Extend BalanceRow to accept an optional currency?: string prop and thread it into formatting:
    - <CellValue ... type="financial" currency={currency}> and pass currency to <CellValueText ... /> so values format using the provided currency code.
  - Import and use base currency pref: const [defaultCurrencyCode] = useSyncedPref('defaultCurrencyCode').
  - Navigation → “All Accounts” item:
    - Pass currency={defaultCurrencyCode} to BalanceRow so the headline total formats in base currency.
  - Accounts section:
    - “On Budget” and “Off Budget” rows: pass currency={defaultCurrencyCode}.
    - Per-account rows: pass currency={account.currency || defaultCurrencyCode} so each account balance displays in its own currency when available.
- Update: packages/desktop-client/src/spreadsheet/bindings.ts
  - Make the three aggregate helpers multi-currency aware by computing totals in the base currency when MC is enabled:
    - allAccountBalance(): sum all non-closed accounts’ transactions converted to base currency.
    - onBudgetAccountBalance(): sum non-closed, on-budget accounts converted to base currency.
    - offBudgetAccountBalance(): sum non-closed, off-budget accounts converted to base currency.

Back-compat:

- Fallback to 0 on errors; previous AQL path remains for non-multi-currency code paths if needed.

## 10. Add CurrencyAutocomplete for currency lists

Subject: feat(autocomplete): currencies from on-budget accounts

Body:

- Provide a simple autocomplete for currency codes, powered by in-use account currencies.

Implementation:

- Add: packages/desktop-client/src/components/autocomplete/CurrencyAutocomplete.tsx
  - Derive suggestions from useAccounts() filtering non-closed with currency.
  - Single and multi modes.
  - Option to filter on-budget only, vs open only, vs all accounts.

## 11. Enable make-exchange flow in PayeeAutocomplete

Subject: feat(payees): add Make exchange and filtering rules

Body:

- Add a “Make exchange” button (when multi-currency enabled and accounts contain different currencies) alongside “Make transfer”.
- In exchange mode, suggest only payees that are transfer accounts with a different currency from the current account.
- Exclude the current account from both transfer and exchange suggestions.
- If a payee is selected that is an account that has a different currency (exchange mode),
  - Add exchange fields (destination amount, exchange rate) in second row shown while adding transaction when on desktop.
  - When the "Add" button is clicked, invoke onExchange(targetAccountId) instead of normal onAdd.

Implementation:

- Update: packages/desktop-client/src/components/autocomplete/PayeeAutocomplete.tsx
  - Add props: showMakeExchange, currentAccountId, onExchange.
  - Add useMultiCurrency and useSyncedPref('defaultCurrencyCode').
  - Add filterExchangePayees() that checks account.currency_code vs current.
  - Wire buttons and focus state for exchange vs transfer.

Back-compat:

- When multi-currency disabled or there’s only one currency, exchange button is hidden.

## 12. Add ExchangeModal and wire into global Modals

Subject: feat(modal): add ExchangeModal for cross-currency transfers

Body:

- Implement an ExchangeModal for creating a currency exchange between two accounts with different currencies.
- The modal should:
  - Let users select source and target accounts (pre-filled when invoked from payee autocomplete selection).
  - Capture amounts in both currencies and the implied exchange rate.
  - Create the necessary paired transactions, link them, and store the rate.
  - Be idempotent/cancellable.

Implementation:

- Add: packages/desktop-client/src/components/modals/ExchangeModal.tsx
  - Use CurrencyInput/MultiCurrencyAllocation or dual amount fields.
  - Use send('transaction-exchange-create', payload) to server.
- Update: packages/desktop-client/src/components/Modals.tsx
  - Add case 'exchange' that renders <ExchangeModal {...modal.options} />.

Server:

- Add transaction-exchange-create endpoint to create two linked transactions with accurate signs, accountId pairs, memo “Currency exchange”, and exchange rate metadata.

Back-compat:

- Feature is dormant/hidden until multi-currency is enabled and multiple currencies are present.
- Normal fix/find transfer logic should not adjust amounts for linked transactions with exchange rate details.

## 13. Budget UI: toggle multi-currency view per category

Subject: feat(budget): add multi-currency toggle per category row

Body:

- Add a globe button on expense categories to toggle expanded multi-currency rows.
- When expanding for the first time, initialize the default currency category budgeted line with existing single-currency budget (copy-forward) for expense categories only.

Implementation:

- Add: packages/desktop-client/src/components/budget/MultiCurrencyButton.tsx
  - Show when multi-currency enabled and >1 on-budget currencies exist; hide for income categories.
- Update: packages/desktop-client/src/components/budget/SidebarCategoryButtons.tsx
  - Render <MultiCurrencyButton ... onToggleMultiCurrency/>.
- Update: packages/desktop-client/src/components/budget/SidebarCategory.tsx
  - Support currencyLabel and onToggleMultiCurrency; hide menu on per-currency rows; show “(USD)”, “(Total)”.
- Update: packages/desktop-client/src/components/budget/ExpenseCategory.tsx
  - Thread onToggleMultiCurrency prop to SidebarCategory.
- Update: packages/desktop-client/src/components/budget/BudgetCategories.jsx
  - Maintain a local Set of expanded categoryIds.
  - onToggleMultiCurrency toggles expansion; on expand for expense category, call onBudgetAction(currentMonth, 'initialize-multi-currency-budget', { category, defaultCurrency }).
  - Render MultiCurrencyExpenseCategory (expense) / MultiCurrencyIncomeCategory (income) when enabled; otherwise original components.

Server:

- Implement budget action 'initialize-multi-currency-budget' to create the default-currency budget row with the existing monthly budget amount for that category/month.

## 14. Budget UI: currency-specific expense month rows and total

Subject: feat(budget): add currency rows and base-currency totals

Body:

- Render a read-only Total row (base currency) and one editable row per on-budget currency for each expanded expense category.
- Currency rows:
  - Edit budget amount in that currency for the month.
  - Show spent and balance in that currency.
- Total row:
  - Show budgeted, spent, and balance converted to base currency, read-only.
  - Budgeted is calculated using the latest exchange rate, Spent is calculated using each transaction's date exchange rate, Balance is the difference between Budgeted and Spent.

Implementation:

- Add: packages/desktop-client/src/components/budget/MultiCurrencyExpenseCategory.tsx
  - Renders TotalRow + CurrencySpecificRow for each currency.
  - Uses CurrencySpecificEnvelopeExpenseCategoryMonth (envelope budget type).
  - Uses TotalExpenseCategoryMonth for base-currency aggregates.
- Add: packages/desktop-client/src/components/budget/envelope/CurrencySpecificEnvelopeExpenseCategoryMonth.tsx
  - Ensures fields via send('budget/ensure-currency-specific-fields', { month, categoryId, currency }).
  - Budget cell saves via onBudgetAction(month, 'budget-amount-currency', { category, currency, amount }).
  - Spent/balance from hooks useCurrencySpecificAmount/useCurrencySpecificBudget.
- Add: packages/desktop-client/src/components/budget/envelope/TotalExpenseCategoryMonth.tsx
  - Uses useCategoryBudgetSummary(month, categoryId) to fetch { totalBudgetedInBase, totalSpentInBase, totalBalanceInBase, baseCurrency } and formats with base currency.

Spreadsheet/bindings:

- Implement dynamic sheet bindings used by these components (see step 17):
  - budget-by-currency-${currency}-${categoryId}

Server:

- Implement budget action 'budget-amount-currency' to upsert per-currency budget line items for a category/month.
- Implement 'budget/ensure-currency-specific-fields' to ensure sheet cache or DB rows for currency-specific budgeting exist.

## 15. Budget UI: income category multi-currency breakdown

Subject: feat(budget): multi-currency income totals and per-currency rows

Body:

- Show a Total row for income categories (converted to base currency) and per-currency rows only when that currency has non-zero income.
- Clicking a currency row navigates to accounts filtered by category, month, and account currency.

Implementation:

- Add: packages/desktop-client/src/components/budget/MultiCurrencyIncomeCategory.tsx
  - TotalRow uses useCategoryIncomeTotal(currentMonth, categoryId) -> { amount, baseCurrency }.
  - CurrencySpecificRow uses useCurrencySpecificAmount(categoryId, currency) and hides if 0.
  - SimpleCurrencyIncomeCategoryMonth shows formatted currency amount and navigates with filter { category, month, account.currency }.
- Update: packages/desktop-client/src/components/budget/envelope/EnvelopeBudgetComponents.tsx
  - Export EnvelopeSheetCell for reuse.
  - Add MultiCurrencyIncomeDisplay in IncomeCategoryMonth: binds 'sum-amount-by-currency-${categoryId}' via useSpreadsheet.bind and displays multi-currency formatted string; fallback to BalanceWithCarryover when single-currency.

Hooks to implement:

- useCategoryIncomeTotal(month, categoryId)
- useCurrencySpecificAmount(categoryId, currency)

## 16. Budget Summary: multi-currency totals (Available, Overspent, etc.)

Subject: feat(budget): multi-currency Budget Summary totals

Body:

- Replace TotalsList with MultiCurrencyTotalsList that renders:
  - AvailableFundsAmount: shows multi-currency view via dynamic 'available-funds-by-currency', falls back to single-currency envelopeBudget.incomeAvailable.
  - LastMonthOverspentAmount: shows multi-currency via 'last-month-overspent-by-currency'.
  - TotalBudgetedAmount: can use existing single-currency binding or a new multi-currency aggregate (implement if needed).
  - ForNextMonthAmount: shows multi-currency via 'buffered-selected-by-currency' with +/- sign conventions.

Implementation:

- Add: packages/desktop-client/src/components/budget/envelope/budgetsummary/AvailableFundsAmount.tsx
- Add: packages/desktop-client/src/components/budget/envelope/budgetsummary/LastMonthOverspentAmount.tsx
- Add: packages/desktop-client/src/components/budget/envelope/budgetsummary/ForNextMonthAmount.tsx
- Add: packages/desktop-client/src/components/budget/envelope/budgetsummary/MultiCurrencyTotalsList.tsx
- Update: packages/desktop-client/src/components/budget/envelope/budgetsummary/BudgetSummary.tsx
  - Swap TotalsList for MultiCurrencyTotalsList.

Spreadsheet/bindings (step 17) must provide these dynamic values as JSON strings mapping currency->integer amount.

## 17. Spreadsheet engine: dynamic multi-currency fields

Subject: feat(spreadsheet): add dynamic multi-currency bindings

Body:

- Expose per-currency and aggregate values via sheet bindings consumed by components:
  - budget-by-currency-${currency}-${categoryId}: integer budget for a category/month in a specific currency.
  - sum-amount-by-currency-${categoryId}: JSON string: { USD: 1234, EUR: 5678, ... } of income amounts.
  - available-funds-by-currency: JSON { code: amount } of current month available funds.
  - last-month-overspent-by-currency: JSON { code: amount }.
  - buffered-selected-by-currency: JSON { code: amount } for “for next month”.

Implementation:

- In the envelope budget sheet provider:
  - Add handlers to compute the above by querying transactions and budget tables joined with account currencies.
  - Return integers in minor units per currency; for aggregates (Total rows) also provide converted base-currency fields via dedicated hooks (e.g., useCategoryBudgetSummary).

Conversion policy:

- Use transaction-date exchange rate if available; fallback to current rate or 1:1. Store rates for determinism.

Back-compat:

- When multi-currency disabled or data absent, return empty/zero values; existing single-currency bindings remain authoritative.

## 18. Budget actions and server endpoints for multi-currency

Subject: feat(server): budget actions for currency amounts & init

Body:

- Implement/extend budget action handlers:
  - 'budget-amount-currency': upsert per-currency budget for category+month.
  - 'initialize-multi-currency-budget': copy existing single-currency budget into default currency row for that month/category (expense only).
  - 'budget/ensure-currency-specific-fields': ensure per-currency records exist for UI bindings (no-op if present).

Data model:

- Add/extend a budget_per_currency table keyed by (month, categoryId, currency) storing integer amount; migrate idempotently.

Back-compat:

- Legacy single budget field per category/month still works; multi-currency augments it.

## 19. Navigation and filtering for currency-aware activity

Subject: feat(navigation): filter activity by account currency

Body:

- When clicking currency-specific amounts in Budget, navigate to Accounts with filters:
  - `{ field: 'category', op: 'is', value: CATEGORY_ID }`
  - `{ field: 'date', op: 'is', value: MONTH, options: { month: true } }`
  - `{ field: 'account.currency', op: 'is', value: CURRENCY }`

Implementation:

- Done inside SimpleCurrencyIncomeCategoryMonth and currency-specific expense components.

## 20. Wire Modals to include ExchangeModal

Subject: chore(ui): register ExchangeModal in Modals switch

Body:

- Update Modals.tsx to handle 'exchange' modal type and render <ExchangeModal /> with provided options.
- Update Modals.tsx to handle 'exchange' modal type and render the ExchangeModal component with provided options.

Implementation:

- Update: packages/desktop-client/src/components/Modals.tsx (add case 'exchange')

## 21. QA and compatibility checks

Subject: chore: validate typecheck, lint, and basic flows

Body:

- Run:
  - yarn typecheck
  - yarn lint
  - yarn workspaces foreach -A -v run build
- Verify:
  - Accounts: Creating accounts with/without currency.
  - Accounts: All-accounts balance totals reflect conversions.
  - Payees: Make transfer and Make exchange buttons behave per rules.
  - ExchangeModal: Creates linked transactions with rates.
  - Budget: Toggle multi-currency on categories; edit currency-specific budgets; totals reflect base currency.
  - Budget Summary: Multi-currency totals display correctly.
  - Spreadsheet bindings supply values; UI falls back to single-currency if absent.

Back-compat acceptance:

- With multi-currency disabled and all accounts in base currency, UI and data match legacy behavior.

## Appendix: Contract stubs for referenced hooks and endpoints

Hooks (typescript signatures):

- useMultiCurrency(): { isMultiCurrencyEnabled: boolean }
- useMultiCurrencyFormat(): {
  formatFromIntegerAmount: (value: number, currency: string, opts?: { showSymbol?: boolean }) => string,
  formatSingleCurrency: (value: number|MonetaryUnit, currency?: string, opts?: { showSymbol?: boolean }) => string,
  formatMultiCurrency: (parts: {currency: string, amount: number, isBaseCurrency?: boolean}[], opts?: { combineDisplay?: boolean, sortBaseCurrencyFirst?: boolean }) => string,
  getAvailableCurrencies: () => Record<string, { isoCode: string, currencySymbol: string, decimals: number }>
  }
- useOnBudgetCurrencies(): { currencies: string[], isLoading: boolean, error?: string }
- useUsedCurrencies(month: string): { currencies: string[], isLoading: boolean, error?: string }
- useMultiCurrencyBalance(scope: 'all'|'budget'|string): { balance: number, loading: boolean }
- useCurrencySpecificAmount(categoryId: string, currency: string): number
- useCurrencySpecificBudget(categoryId: string, currency: string): number
- useCategoryIncomeTotal(month: string, categoryId: string): { total?: { amount: number, baseCurrency: string }, isLoading: boolean, error?: string }
- useCategoryBudgetSummary(month: string, categoryId: string): { summary?: { totalBudgetedInBase: number, totalSpentInBase: number, totalBalanceInBase: number, baseCurrency: string }, isLoading: boolean, error?: string }

Server endpoints/actions:

- POST api/transactions-filtered-amount: { accountId: string, query: string } -> number (base currency integer)
- POST budget/ensure-currency-specific-fields: { month: string, categoryId: string, currency: string }
- Budget actions dispatched from UI:
  - 'budget-amount-currency': { category: string, currency: string, amount: number }
  - 'initialize-multi-currency-budget': { category: string, defaultCurrency: string }
  - (existing) 'copy-single-last', 'set-single-3-avg' etc continue to work (single-currency only).

## Requirements coverage

- Describe changes in multi-currency-changes.diff: Covered commit-by-commit across UI, hooks, API, spreadsheet, and server wiring.
- Sequential, backwards-compatible steps: Each step maintains legacy defaults and hides new UI unless enabled.
- Git commit message format used: Yes, subject <= 72 chars with detailed body.
