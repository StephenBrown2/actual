# Multi-Currency Branch Reconciliation Analysis

## Executive Summary

This document analyzes the divergence between two multi-currency implementation branches:

- **`multi-currency-full`**: A comprehensive implementation with advanced budgeting features
- **`multi-currency/tip`**: A cleaner, incremental implementation structure (6 stacked commits)

**Recommendation**: Continue development from `multi-currency/tip` as the foundation, selectively incorporating features from `multi-currency-full`.

---

## 1. Branch Overview

### Common Ancestor

```
Commit: 25a0c67f58c504d8d976beec8c17fb28106e25ba
```

### multi-currency/tip (6 commits)

A well-organized, incremental implementation:

| Branch                     | Description                                        |
|----------------------------|----------------------------------------------------|
| `01-enable-multi-currency` | Adds multi-currency support preferences            |
| `02-exchange-rates`        | Adds exchange rate providers and settings          |
| `03-formatted-amount`      | Updates currency amount types for clarity          |
| `04-account-currencies`    | Adds currency code to accounts                     |
| `05-fx-transfers`          | Adds foreign exchange rate support to transactions |
| `06-currency-definitions`  | Updates currency symbols and decimal places        |

### multi-currency-full (48 commits)

A feature-complete but more complex implementation including:

- Multi-currency budgeting by category
- Exchange modal for FX transfers
- Currency-specific budget components
- Sat formatting for Bitcoin
- Extended exchange rate providers (MempoolSpace enhancements)
- Fee handling for exchange transactions

---

## 2. Feature-by-Feature Comparison

### 2.1 Database Schema

| Feature                | multi-currency/tip  | multi-currency-full                                          |
|------------------------|---------------------|--------------------------------------------------------------|
| Account currency field | `currency_code`     | `currency`                                                   |
| Transaction FX fields  | `fx_rate`           | `original_currency`, `fx_rate_used`, `fx_source`, `fx_as_of` |
| Budget table currency  | Not present         | `currency` column in `zero_budgets`/`reflect_budgets`        |
| Exchange rates table   | Present             | Present                                                      |
| Migration approach     | Multiple .sql files | Single .js migration                                         |

**Key Difference**:

- **tip** uses `fx_rate` on transactions (simple approach)
- **full** uses more comprehensive fields tracking currency, rate used, source, and timestamp

### 2.2 Transaction Model

**multi-currency/tip (`TransactionEntity`)**:

```typescript
fx_rate?: number;
```

**multi-currency-full (`TransactionEntity`)**:

```typescript
original_currency?: string;
fx_rate_used?: number;
fx_source?: 'api' | 'manual' | 'fixed';
fx_as_of?: string; // ISO date when rate was fetched
```

### 2.3 Account Model

**multi-currency/tip**:

```typescript
currency_code: string | null;
```

**multi-currency-full**:

```typescript
currency?: string;
```

### 2.4 Preferences

| Preference                    | tip  |  full |
|-------------------------------|------|-------|
| `defaultCurrencyCode`         | ✅   | ❌    |
| `enableMultiCurrency`         | ✅   | ✅    |
| `enableMultiCurrencyOnBudget` | ✅   | ❌    |
| `baseCurrency`                | ❌   | ✅    |
| `displayCurrencySymbol`       | ❌   | ✅    |
| `mempoolSpaceBaseUrl`         | ✅   | ✅    |
| `openExchangeRatesAppId`      | ✅   | ✅    |

### 2.5 Transfer Logic

**multi-currency/tip** (`transfer.ts`):

- Simple FX rate handling with `hasForeignExchangeRate()` helper
- Calculates transfer amount using `fx_rate`
- Sets inverse rate on the counterpart transaction

**multi-currency-full** (`transfer.ts`):

- Checks for exchange transactions via `fx_rate_used`, `fx_source`, `fx_as_of`
- Preserves existing amounts on linked transactions for exchanges
- More complex flow handling existing exchange relationships

### 2.6 Exchange Rate Service

Both branches have similar `ExchangeRateService` implementations with:

- `OpenExchangeRatesProvider`
- `MempoolSpaceProvider`
- Periodic updates
- Rate caching

**multi-currency-full enhancements**:

- Better historical rate support
- Provider-specific timestamps

### 2.7 Budget Components

**multi-currency/tip**: No budget-specific multi-currency components

**multi-currency-full** adds:

- `MultiCurrencyBudgetService` (budget-service.ts)
- `MultiCurrencyExpenseCategory.tsx`
- `MultiCurrencyIncomeCategory.tsx`
- `MultiCurrencyInput.tsx`
- `MultiCurrencyButton.tsx`
- `CurrencySpecificEnvelopeExpenseCategoryMonth.tsx`
- `CurrencySpecificEnvelopeIncomeCategoryMonth.tsx`
- `TotalExpenseCategoryMonth.tsx`
- `MultiCurrencyTotalsList.tsx`
- Various summary amount components

### 2.8 Currency Formatting

**multi-currency/tip**:

- `Currency` type with comprehensive metadata
- Number formats defined per currency
- `symbolFirst` property

**multi-currency-full** adds:

- `MonetaryUnit` class for currency operations
- `isCrypto` property on currencies
- Sat formatting for Bitcoin (`sat-comma` format)
- `useMultiCurrencyFormat` hook
- `formatFromIntegerAmount` helper

### 2.9 UI Components

**Files only in multi-currency-full**:

- `ExchangeModal.tsx` - Full modal for exchange transactions
- `CurrencyAutocomplete.tsx`
- `AutoSizedBlock.tsx`
- `CurrencyFilter.tsx`
- `AccountBalance.tsx`

**Files deleted in full** (present in tip):

- `ConvertedBalanceTooltip.tsx`
- `CurrencySelect.tsx`
- `useConvertedAccountBalance.ts`
- `useFormat.test.tsx`

---

## 3. Key Architectural Divergences

### 3.1 Transaction FX Approach

| Aspect           | tip                                  | full                                           |
|------------------|--------------------------------------|------------------------------------------------|
| Storage          | Single `fx_rate` field               | Multiple fields (currency, rate, source, date) |
| Rate direction   | Rate stored on source side           | Rate stored with metadata                      |
| Inverse handling | Calculated and stored on counterpart | Preserves original amounts                     |

### 3.2 Budget Integration

| Aspect                  | tip               | full                               |
|-------------------------|-------------------|------------------------------------|
| Multi-currency budgets  | Feature flag only | Full implementation                |
| Category-level currency | Not implemented   | `currency` column in budget tables |
| Budget summaries        | Standard          | Multi-currency totals lists        |

### 3.3 Currency Definitions

Both branches have comprehensive currency lists (170+ currencies), but differ in:

- **tip**: Uses specific symbols (e.g., `AED: 'د.إ.‏'`)
- **full**: Some different symbols and locale comments
- **full**: Adds `isCrypto` flag

---

## 4. Risks and Trade-offs

### multi-currency/tip Advantages

1. ✅ Clean, incremental commit structure
2. ✅ Simpler transaction model
3. ✅ Easier to review and merge upstream
4. ✅ Fewer database schema changes
5. ✅ Less UI complexity

### multi-currency/tip Disadvantages

1. ❌ No multi-currency budgeting
2. ❌ Limited FX metadata (no source/timestamp tracking)
3. ❌ No exchange fee handling

### multi-currency-full Advantages

1. ✅ Complete multi-currency budgeting
2. ✅ Rich FX metadata for audit trail
3. ✅ Exchange modal with fee support
4. ✅ Sat formatting for Bitcoin users
5. ✅ `MonetaryUnit` abstraction

### multi-currency-full Disadvantages

1. ❌ 48 commits (harder to review)
2. ❌ More complex database schema
3. ❌ Heavy UI changes to budget components
4. ❌ Documentation files in repo root

---

## 5. Reconciliation Recommendations

### Foundation Branch

**Use `multi-currency/tip` as the foundation** because:

1. Clean commit structure aligns with upstream contribution guidelines
2. Simpler model allows incremental feature addition
3. Already organized for step-by-step review

### Proposed Reconciliation Sequence

#### Phase 1: Foundation (multi-currency/tip as-is)

Already complete:

- ✅ Multi-currency preferences
- ✅ Exchange rate providers
- ✅ Account currencies
- ✅ Basic FX transfers
- ✅ Currency definitions

#### Phase 2: Enhanced Transaction Metadata

**From multi-currency-full, incorporate:**

- [ ] Extended transaction fields (`original_currency`, `fx_rate_used`, `fx_source`, `fx_as_of`)
- [ ] Updated transfer logic from `transfer.ts`

**Implementation Guide:**

1. Add migration for new transaction columns
2. Update `TransactionEntity` type
3. Modify transfer creation/update logic
4. Update import handlers to preserve currency info

#### Phase 3: Exchange Modal

**From multi-currency-full, incorporate:**

- [ ] `ExchangeModal.tsx`
- [ ] Fee handling via split transactions

**Implementation Guide:**

1. Add the modal component
2. Register modal in `Modals.tsx`
3. Add context menu integration
4. Wire up fee split transaction creation

#### Phase 4: MonetaryUnit Abstraction (Optional)

**Consider incorporating:**

- [ ] `MonetaryUnit.ts` class
- [ ] `useMultiCurrencyFormat` hook

**Note:** Evaluate if this abstraction adds value over inline formatting

#### Phase 5: Multi-Currency Budgeting (Deferred)

**Large feature, recommend deferring:**

- Budget table currency column
- `MultiCurrencyBudgetService`
- All `MultiCurrency*` budget components
- Budget summary components

**Rationale:** This is a significant feature that changes budgeting fundamentals. Better to stabilize core FX transfers first.

---

## 6. Specific Files to Evaluate

### High Priority (merge into tip)

1. `packages/loot-core/src/types/models/transaction.ts` - Extended FX fields
2. `packages/loot-core/src/server/transactions/transfer.ts` - Exchange handling
3. `packages/desktop-client/src/components/modals/ExchangeModal.tsx` - Exchange UI

### Medium Priority (consider merging)

1. `packages/loot-core/src/shared/currency/MonetaryUnit.ts` - Currency abstraction
2. `packages/desktop-client/src/hooks/useMultiCurrencyFormat.ts` - Formatting hook
3. `packages/loot-core/src/shared/currencies.ts` - `isCrypto` flag

### Low Priority (defer or skip)

1. Multi-currency budget components (entire folder structure)
2. `packages/loot-core/src/server/currency/budget-service.ts`
3. Documentation files in repo root (`MULTI_CURRENCY*.md`)
4. `.github/copilot/` instruction files

### Skip (not needed)

1. `CLEANUP.md` - Development artifact
2. `packages/crdt/src/browser.ts` - Unclear purpose
3. Test file deletions (evaluate case-by-case)

---

## 7. Migration Safety

### Database Migrations

- **tip approach**: Multiple `.sql` files for each feature
- **full approach**: Single `.js` migration with `columnExists` checks

**Recommendation**: Adopt the `.js` migration approach for idempotency

### Backward Compatibility

1. All new transaction fields should be nullable
2. Exchange rate storage is additive (no breaking changes)
3. Account currency defaults to base currency if null

### Feature Flags

Existing flags to preserve:

- `enableMultiCurrency` - Gate all multi-currency features
- `enableMultiCurrencyOnBudget` - Gate budget features (future)

---

## 8. User Preferences (Resolved)

### Decision Summary

| Topic | Decision | Rationale |
|-------|----------|-----------|
| **Migrations** | Separate `.sql` files (tip approach) | Simpler, migrations never run backwards |
| **Preferences** | Use `defaultCurrencyCode` from master | Avoid breaking changes |
| **Transaction Fields** | Add only `fx_currency_code` | fx_rate_used == fx_rate, fx_source unimportant, fx_as_of = transaction date |
| **Transfer Logic** | Preserve existing amounts, calculate FX rate | More accurate for user-entered amounts |
| **Account Field** | `currency_code` | Clearer naming |
| **Exchange UI** | Inline on desktop, modal on mobile | Better UX per platform |
| **Components** | Integrate into existing, not separate MultiCurrency* | Less code duplication |
| **Currency Selection** | Include CurrencyAutocomplete | Better UX with 170+ currencies |
| **Multi-Currency Budgeting** | Include (end goal) | Core feature |
| **Sat Formatting** | Already in base, keep as-is | No `isCrypto` flag, no `useMultiCurrencyFormat` |
| **MonetaryUnit** | TBD - needs comparison | See analysis below |

### Detailed Decisions

#### 1. Transaction Model

**Decision**: Add only `fx_currency_code` field to transactions.

- `fx_rate` already exists in tip for storing exchange rates
- `fx_rate_used` would be redundant (equals `fx_rate`)
- `fx_source` ('api'/'manual'/'fixed') is unimportant for audit
- `fx_as_of` is redundant with transaction date

**Migration needed**:

```sql
ALTER TABLE transactions ADD COLUMN fx_currency_code TEXT;
```

#### 2. Transfer/Exchange Logic

**Decision**: Preserve existing amounts on linked transactions; calculate exchange rate from the amounts rather than applying a rate to calculate amounts.

This is the approach in `multi-currency-full`. When users enter amounts on both sides of a transfer, the system should:

1. Preserve both entered amounts exactly
2. Calculate and store the implied `fx_rate = from_amount / to_amount`

#### 3. Exchange UI

**Decision**:

- Desktop: Inline exchange details in transaction table/form
- Mobile: ExchangeModal (limited screen space)

This means we do NOT need the ExchangeModal for desktop, but will include it for mobile views only.

#### 4. Currency Selection Components

**Decision**: Evaluate and consolidate the three approaches:

| Component | Source | Purpose |
|-----------|--------|---------|
| `CurrencySelect` | tip | Dropdown with all currencies |
| `CurrencyAutocomplete` | full | Type-ahead from currencies in use |
| `CurrencyFilter` | full | Filter by account currencies |

**Analysis**:

- `CurrencySelect`: Uses hardcoded translation map, shows all 170+ currencies
- `CurrencyAutocomplete`: Only shows currencies currently in use (from accounts)
- `CurrencyFilter`: Similar to Autocomplete, for filtering contexts

**Recommendation**:

- Keep `CurrencySelect` for settings/account creation (need full list)
- Add type-ahead filtering via `enableTypeAhead` prop on `Select` component (from full branch)
- Use `CurrencyFilter` for report/transaction filters

#### 5. Multi-Currency Budgeting

**Decision**: Include - this is the end goal of the project.

Will need to integrate into existing budget components rather than creating separate `MultiCurrency*` components.

---

## 9. MonetaryUnit vs CurrencyAmount Analysis

You asked for a comparison between the `MonetaryUnit` class abstraction and a simpler `CurrencyAmount` type.

### Current State (tip branch)

The tip branch already defines `CurrencyAmount` in `util.ts`:

```typescript
export type IntegerAmount = number;

export type CurrencyAmount = {
  currency: Currency;
  amount: IntegerAmount;
};
```

### MonetaryUnit Class (full branch)

The `MonetaryUnit` class provides:

```typescript
class MonetaryUnit {
  private amount: bigint;           // High-precision internal storage (10^14)
  public readonly currency: Currency;
  
  // Construction
  constructor(amount: number | bigint | string, currencyCode?: string)
  static fromIntegerAmount(integerAmount: number, currencyCode?: string): MonetaryUnit
  
  // Conversion
  toNumber(): number
  toIntegerAmount(targetDecimalPlaces?: number): number
  toString(format?: MonetaryUnitDisplayFormat): string
  convertTo(targetCurrency: Currency | string, exchangeRate: number): MonetaryUnit
  
  // Arithmetic
  add(other: MonetaryUnit): MonetaryUnit
  subtract(other: MonetaryUnit): MonetaryUnit
  multiply(factor: number): MonetaryUnit
  divide(divisor: number): MonetaryUnit
  
  // Comparison
  equals(other: MonetaryUnit): boolean
  isPositive(): boolean
  isNegative(): boolean
  isZero(): boolean
  abs(): MonetaryUnit
  negate(): MonetaryUnit
}
```

### Comparison Table

| Aspect              | `CurrencyAmount` (type)      | `MonetaryUnit` (class)       |
|---------------------|------------------------------|------------------------------|
| **Complexity**      | Simple data structure        | Full OOP abstraction         |
| **Memory**          | ~16 bytes                    | ~100+ bytes (class overhead) |
| **Serialization**   | Direct JSON serialization    | Needs custom serialization   |
| **Precision**       | Integer (10^2 to 10^8)       | BigInt (10^14)               |
| **Type Safety**     | Currency checked at runtime  | Currency checked at runtime  |
| **Arithmetic**      | Use existing util functions  | Built-in methods             |
| **Formatting**      | Use existing formatters      | Built-in toString()          |
| **Immutability**    | Mutable by nature            | Methods return new instances |
| **Database Compat** | Direct storage               | Needs conversion             |
| **Project Style**   | Matches functional style ✅  | Introduces classes ❌        |

### Pros and Cons

#### CurrencyAmount Type

**Pros**:

- ✅ Simple, lightweight
- ✅ Matches project's functional style (no classes per AGENTS.md)
- ✅ Direct JSON serialization
- ✅ Works with existing `integerToFormatted`, `amountToInteger` functions
- ✅ No migration needed - already defined in tip

**Cons**:

- ❌ No built-in arithmetic (must use util functions)
- ❌ Currency validation happens at call sites
- ❌ Less precision than MonetaryUnit's BigInt

#### MonetaryUnit Class

**Pros**:

- ✅ Self-contained arithmetic operations
- ✅ Prevents cross-currency operations (throws on add/subtract different currencies)
- ✅ Very high precision (10^14)
- ✅ Fluent API for chaining operations

**Cons**:

- ❌ Violates project coding style (no classes)
- ❌ Class overhead for each instance
- ❌ Needs serialization/deserialization for storage
- ❌ Duplicates existing formatting logic
- ❌ BigInt precision is overkill (no currency needs 14 decimal places)
- ❌ Internal conversion between BigInt and Number adds complexity

### Recommendation

**Use the existing `CurrencyAmount` type** from tip branch.

Rationale:

1. **Project Style**: AGENTS.md explicitly states "Functional and declarative programming patterns - avoid classes"
2. **Already Exists**: `CurrencyAmount` is already defined and fits the need
3. **Compatibility**: Works directly with existing formatting functions
4. **Simplicity**: No serialization concerns
5. **Sufficient Precision**: Integer storage with currency-appropriate decimal places is enough

If stronger type safety for arithmetic is desired, we can add utility functions:

```typescript
// Optional: type-safe arithmetic functions
export function addCurrencyAmounts(a: CurrencyAmount, b: CurrencyAmount): CurrencyAmount {
  if (a.currency.code !== b.currency.code) {
    throw new Error(`Cannot add ${a.currency.code} and ${b.currency.code}`);
  }
  return { currency: a.currency, amount: a.amount + b.amount };
}
```

---

## 10. Clarification Questions

Based on your answers, I have a few follow-up questions:

### Q1: Transfer Amount Preservation

When preserving amounts on linked transactions, should we:

- A) Always preserve both sides exactly as entered by the user
- B) Preserve the "primary" side (where user is editing) and calculate the other side if user changes the amount

Currently the full branch checks if it's an "exchange" transaction and only then preserves amounts. Otherwise it uses `-transaction.amount`. Should regular transfers (same currency) still mirror amounts?

### Q2: Mobile Exchange Modal

For the mobile ExchangeModal:

- Should it include fee handling (split transactions for fees)?
- Or keep it simple (just FX rate entry)?

### Q3: Currency Selection Context

For `CurrencyAutocomplete` (shows only currencies in use):

- When should this be used vs `CurrencySelect` (full list)?
- Suggested: CurrencySelect for account creation (need full list), CurrencyAutocomplete for filters/reports

### Q4: Multi-Currency Budget Integration

Rather than separate `MultiCurrency*` components, the plan is to:

1. Add currency awareness to existing `ExpenseCategory`, `IncomeCategory`, etc.
2. Add optional currency column to budget table
3. Modify budget summary to show per-currency totals when enabled

Is this the right approach? Any specific existing components that should NOT be modified?

### Q5: Type-Ahead for Currency Select

The full branch adds `enableTypeAhead` to the `Select` component. Should we:

- A) Merge this enhancement into the base `Select` component
- B) Create a separate `CurrencySelect` with built-in type-ahead
- C) Leave type-ahead for `CurrencyAutocomplete` only

---

## 11. Next Steps (Pending Clarifications)

Once the above questions are answered, I will produce:

1. **Detailed Implementation Plan** - Phase-by-phase with specific commits
2. **File Change List** - What to add/modify/remove from tip
3. **Migration Scripts** - SQL migrations in the tip approach style
4. **Test Plans** - How to verify each feature atomically

Please provide your answers and any additional clarifications!

---

## 12. Final Implementation Plan

### Phase 1: Enhanced Transaction Model (From tip + minimal full)

#### 1.1 Database Schema Changes

**Files to create/modify:**

- `packages/loot-core/migrations/1757011200000_add_original_currency_to_transactions.sql`

**Migration:**

```sql
ALTER TABLE transactions ADD COLUMN original_currency TEXT;
```

#### 1.2 Transaction Model Updates

**Files to modify:**

- `packages/loot-core/src/types/models/transaction.ts` - Add `original_currency?: string`
- `packages/loot-core/src/server/transactions/transfer.ts` - Update logic per Q1

**Transfer Logic Changes:**

- For new transfers: Store fx_rate based on initial amounts
- For updates: If primary amount changes, recalculate other side using fx_rate
- Regular same-currency transfers: Still use `-transaction.amount`

#### 1.3 CurrencyAmount Arithmetic Functions

**Files to create/modify:**

- `packages/loot-core/src/shared/util.ts` - Add type-safe arithmetic functions

```typescript
export function addCurrencyAmounts(
  a: CurrencyAmount, 
  b: CurrencyAmount, 
  exchangeRate?: number
): CurrencyAmount {
  if (a.currency.code === b.currency.code) {
    return { currency: a.currency, amount: a.amount + b.amount };
  }
  
  if (!exchangeRate) {
    throw new Error(`Cannot add ${a.currency.code} and ${b.currency.code} without exchange rate`);
  }
  
  // Convert b to a's currency and add
  const convertedAmount = Math.round(b.amount * exchangeRate);
  return { currency: a.currency, amount: a.amount + convertedAmount };
}

// Similar functions for subtract, multiply, divide
```

### Phase 2: Enhanced UI Components

#### 2.1 Select Component Enhancement

**Files to modify:**

- `packages/component-library/src/Select.tsx` - Add `enableTypeAhead` prop
- `packages/desktop-client/src/components/select/CurrencySelect.tsx` - Enable type-ahead

#### 2.2 Currency Selection Components

**Files to evaluate/merge:**

- `packages/desktop-client/src/components/autocomplete/CurrencyAutocomplete.tsx` - For filters/reports
- `packages/desktop-client/src/components/filters/CurrencyFilter.tsx` - For filtering contexts

**Decision**: Keep CurrencySelect for full list, use CurrencyAutocomplete/Filter for limited contexts.

#### 2.3 Mobile Exchange Modal

**Files to merge:**

- `packages/desktop-client/src/components/modals/ExchangeModal.tsx` - Include fee handling
- Mobile-specific integration (show modal on mobile, inline on desktop)

### Phase 3: Multi-Currency Budgeting

#### 3.1 Database Schema

**Files to create:**

- `packages/loot-core/migrations/1757011201000_add_currency_to_budget_tables.sql`

**Migration:**

```sql
ALTER TABLE zero_budgets ADD COLUMN currency TEXT;
ALTER TABLE reflect_budgets ADD COLUMN currency TEXT;
```

#### 3.2 Budget Service

**Files to create:**

- `packages/loot-core/src/server/currency/budget-service.ts` (simplified from full)

#### 3.3 Budget Components Integration

**Files to modify:**

- `packages/desktop-client/src/components/budget/ExpenseCategory.tsx` - Add currency awareness
- `packages/desktop-client/src/components/budget/IncomeCategory.tsx` - Add currency awareness
- `packages/desktop-client/src/components/budget/BudgetSummaries.tsx` - Per-currency totals
- `packages/desktop-client/src/components/budget/BudgetTable.tsx` - Currency column

**Approach**: Add optional currency prop to existing components, defaulting to base currency.

### Phase 4: Integration and Testing

#### 4.1 Feature Flags

**Files to verify:**

- `packages/loot-core/src/types/prefs.ts` - Ensure `enableMultiCurrency` and `enableMultiCurrencyOnBudget`
- Settings UI integration

#### 4.2 Type Checking and Linting

**Commands to run:**

```bash
yarn typecheck
yarn lint:fix
```

#### 4.3 Testing

**Test files to create/update:**

- Unit tests for CurrencyAmount arithmetic
- E2E tests for multi-currency transfers
- E2E tests for multi-currency budgeting

---

## 13. File Change Summary

### Files to Add (from full, modified)

- `packages/loot-core/migrations/1757011200000_add_original_currency_to_transactions.sql`
- `packages/loot-core/migrations/1757011201000_add_currency_to_budget_tables.sql`
- `packages/loot-core/src/server/currency/budget-service.ts` (simplified)
- `packages/desktop-client/src/components/modals/ExchangeModal.tsx`
- `packages/desktop-client/src/components/autocomplete/CurrencyAutocomplete.tsx`
- `packages/desktop-client/src/components/filters/CurrencyFilter.tsx`

### Files to Modify (existing tip files)

- `packages/loot-core/src/types/models/transaction.ts`
- `packages/loot-core/src/server/transactions/transfer.ts`
- `packages/loot-core/src/shared/util.ts` (add CurrencyAmount arithmetic)
- `packages/loot-core/src/server/sql/init.sql`
- `packages/component-library/src/Select.tsx` (add enableTypeAhead)
- `packages/desktop-client/src/components/select/CurrencySelect.tsx`
- `packages/desktop-client/src/components/budget/ExpenseCategory.tsx`
- `packages/desktop-client/src/components/budget/IncomeCategory.tsx`
- `packages/desktop-client/src/components/budget/BudgetSummaries.tsx`
- `packages/desktop-client/src/components/budget/BudgetTable.tsx`

### Files to Skip (not needed)

- All `MultiCurrency*` specific components
- `MonetaryUnit.ts` class
- `useMultiCurrencyFormat` hook
- `isCrypto` property on currencies
- Documentation files in repo root
- `.github/copilot/` files

---

## 14. Implementation Order

1. **Phase 1**: Transaction model enhancements (original_currency field, transfer logic)
2. **Phase 2**: UI enhancements (Select type-ahead, currency components)
3. **Phase 3**: Budgeting (currency column, component integration)
4. **Phase 4**: Testing and integration

Each phase should be independently testable and mergeable.

---

## 15. Version Control Workflow

This repository uses **Jujutsu (jj)** for version control, which provides a more flexible approach to tracking changes through revisions rather than traditional Git commits.

### Phase-Level Workflow

**Before starting each phase:**

1. Create a new empty revision on top of the `multi-currency/tip` bookmark and switch working copy to it:

   ```bash
   jj new multi-currency/tip
   ```

2. Create a bookmark for this phase in the established naming convention:

   ```bash
   jj bookmark create multi-currency/07-enhanced-transaction-model  # Phase 1
   jj bookmark create multi-currency/08-enhanced-ui-components      # Phase 2
   jj bookmark create multi-currency/09-multi-currency-budgeting    # Phase 3
   jj bookmark create multi-currency/10-integration-testing         # Phase 4
   ```

### Change-Level Workflow

**After each modification:**

1. Stage and commit the specific change:

   ```bash
   jj commit -m "Add original_currency field to TransactionEntity"
   jj commit -m "Update transfer logic to preserve amounts for exchanges"
   jj commit -m "Add CurrencyAmount arithmetic functions to util.ts"
   ```

2. Follow the **prompt-edit-commit flow** with the user for iterative refinement

### Phase Completion Workflow

**When a phase is fully completed:**

1. Review all changes in the current revision:

   ```bash
   jj diff
   jj log --no-graph
   ```

2. Squash all phase changes into a single commit on the bookmark:

   ```bash
   jj squash
   ```

3. Update the commit message with a comprehensive description:

   ```bash
   jj describe -m "Phase 1: Enhanced Transaction Model
   
   - Add original_currency field to transactions table
   - Update transfer logic to preserve amounts for currency exchanges
   - Add type-safe CurrencyAmount arithmetic functions
   - Maintain backward compatibility with existing transfers
   
   Database changes:
   - ALTER TABLE transactions ADD COLUMN original_currency TEXT;
   
   Files modified:
   - packages/loot-core/src/types/models/transaction.ts
   - packages/loot-core/src/server/transactions/transfer.ts
   - packages/loot-core/src/shared/util.ts
   - packages/loot-core/migrations/1757011200000_add_original_currency_to_transactions.sql"
   ```

4. Push the completed bookmark:

   ```bash
   jj git push --bookmark multi-currency/07-enhanced-transaction-model
   ```

5. Start the next phase by creating a new empty revision on the previous bookmark:

   ```bash
   jj new multi-currency/07-enhanced-transaction-model
   jj bookmark create multi-currency/08-enhanced-ui-components
   ```

### Key Jujutsu Concepts

- **Revisions**: Jujutsu tracks changes as revisions, not commits. Each `jj commit` creates a new revision.
- **Squashing**: Use `jj squash` to combine multiple revisions into one before finalizing a phase.
- **Bookmarks**: Like Git branches, but more flexible. Bookmarks track specific points in history.
- **Working Copy**: Always represents the current state. `jj new <bookmark>` creates a new empty revision on top of the specified bookmark and switches the working copy to edit it.

### Benefits for This Project

1. **Flexible History**: Easy to amend, reorder, and combine changes during development
2. **Clean Final History**: Squash iterative changes into meaningful commits
3. **Bookmark Isolation**: Each phase stays isolated until ready for integration
4. **Easy Collaboration**: Push bookmarks when phases are complete for review

### Commands Reference

```bash
# Start new phase
jj new multi-currency/tip
jj bookmark create multi-currency/NN-description

# During development
jj commit -m "Specific change description"

# Complete phase
jj squash
jj describe -m "Comprehensive phase description"
jj git push --bookmark multi-currency/NN-description

# Start next phase
jj new multi-currency/NN-description
jj bookmark create multi-currency/NN+1-description
```

---

## 16. Risk Assessment

### Low Risk

- Adding nullable `original_currency` field (additive change)
- CurrencyAmount arithmetic functions (pure functions)
- Select component type-ahead (UI enhancement)

### Medium Risk

- Transfer logic changes (affects transaction creation/updates)
- Budget table currency column (changes budget calculations)

### High Risk

- Multi-currency budget component integration (complex UI changes)

### Mitigation

- Feature flags for all new functionality
- Comprehensive testing before merging
- Incremental rollout plan

---

## 17. Success Criteria

- [ ] All existing functionality preserved
- [ ] Multi-currency transfers work correctly
- [ ] Exchange rates fetch and cache properly
- [ ] Budgeting supports per-category currencies
- [ ] Mobile exchange modal includes fee handling
- [ ] Type-ahead works in currency selections
- [ ] All tests pass
- [ ] Type checking passes
- [ ] Linting passes

This plan provides a clear path forward while minimizing risk and maintaining the clean incremental structure of the tip branch.
