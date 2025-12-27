# Multi-Currency Implementation Plan

## Version Control Workflow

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

1. Review all changes in the current branch (from the previous bookmark to current head):

   ```bash
   jj diff multi-currency/tip..@
   jj log --no-graph multi-currency/tip..@
   ```

2. Squash all phase changes into a single commit on the bookmark:

   ```bash
   jj squash
   ```

3. Update the commit message with a comprehensive description:

   ```bash
   jj describe -m "Enhanced Transaction Model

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

5. Start the next phase by moving the tip and creating a new empty revision on the previous bookmark:

   ```bash
   jj bookmark set multi-currency/tip
   jj new multi-currency/07-enhanced-transaction-model
   jj bookmark create multi-currency/08-enhanced-ui-components
   ```

### Key Jujutsu Concepts

- **Revisions**: Jujutsu tracks changes as revisions, née commits. Each `jj commit` creates a new revision.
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
jj set multi-currency/tip
jj new multi-currency/NN-description
jj bookmark create multi-currency/NN+1-description
```

---

## Implementation Overview

This plan reconciles the `multi-currency-full` and `multi-currency/tip` branches by continuing development from the clean `multi-currency/tip` foundation while selectively incorporating essential features from `multi-currency-full`.

### Foundation Decisions

- **Base Branch**: `multi-currency/tip` (6 clean commits)
- **Transaction Fields**: Add only `original_currency` (not `fx_rate_used`, `fx_source`, `fx_as_of`)
- **Transfer Logic**: Preserve existing amounts on linked transactions; calculate FX rate from amounts
- **Exchange UI**: Inline on desktop, ExchangeModal on mobile
- **Currency Selection**: CurrencySelect for full list, CurrencyAutocomplete for filters
- **Budget Integration**: Add currency awareness to existing components (not separate MultiCurrency*)
- **Currency Arithmetic**: Use existing `CurrencyAmount` type with utility functions (not `MonetaryUnit` class)

---

## Phase 1: Enhanced Transaction Model

### 1.1 Database Schema Changes

**Migration File**: `packages/loot-core/migrations/1757011200000_add_original_currency_to_transactions.sql`

```sql
ALTER TABLE transactions ADD COLUMN original_currency TEXT;
```

### 1.2 Transaction Model Updates

**File**: `packages/loot-core/src/types/models/transaction.ts`

- Add `original_currency?: string` to `TransactionEntity`

**File**: `packages/loot-core/src/server/transactions/transfer.ts`

- Update logic to preserve amounts on linked transactions for exchanges
- Calculate `fx_rate` from amounts rather than applying rate to calculate amounts
- Regular same-currency transfers still use `-transaction.amount`

### 1.3 CurrencyAmount Arithmetic Functions

**File**: `packages/loot-core/src/shared/util.ts`

```typescript
export function addCurrencyAmounts(
  a: CurrencyAmount,
  b: CurrencyAmount,
  exchangeRate?: number
): CurrencyAmount {
  if (a.currency.code === b.currency.code) {
    return { currency: a.currency, amount: a.amount + b.amount };
  }

  // If no exchange rate provided, attempt to look it up
  const rate = exchangeRate ?? getExchangeRate(b.currency.code, a.currency.code);
  if (!rate) {
    throw new Error(`Cannot add ${a.currency.code} and ${b.currency.code}: no exchange rate available`);
  }

  // Convert b to a's currency and add
  const convertedAmount = Math.round(b.amount * rate);
  return { currency: a.currency, amount: a.amount + convertedAmount };
}

// Similar functions for subtract, multiply, divide
```

---

## Phase 2: Enhanced UI Components

### 2.1 Select Component Enhancement

**File**: `packages/component-library/src/Select.tsx`

- Add `enableTypeAhead` prop for type-ahead filtering

**File**: `packages/desktop-client/src/components/select/CurrencySelect.tsx`

- Enable type-ahead filtering

### 2.2 Currency Selection Components

**Files to Add**:

- `packages/desktop-client/src/components/autocomplete/CurrencyAutocomplete.tsx` (for filters/reports)
- `packages/desktop-client/src/components/filters/CurrencyFilter.tsx` (for filtering contexts)

**Decision**: Keep CurrencySelect for full list, use CurrencyAutocomplete/Filter for limited contexts.

### 2.3 Mobile Exchange Modal

**File to Add**: `packages/desktop-client/src/components/modals/ExchangeModal.tsx`

- Include fee handling via split transactions
- Mobile-specific integration (show modal on mobile, inline on desktop)

---

## Phase 3: Multi-Currency Budgeting

### 3.1 Database Schema

**Migration File**: `packages/loot-core/migrations/1757011201000_add_currency_to_budget_tables.sql`

```sql
ALTER TABLE zero_budgets ADD COLUMN currency TEXT;
ALTER TABLE reflect_budgets ADD COLUMN currency TEXT;
```

### 3.2 Budget Service

**File to Add**: `packages/loot-core/src/server/currency/budget-service.ts`

- Simplified from full branch

### 3.3 Budget Components Integration

**Files to Modify**:

- `packages/desktop-client/src/components/budget/ExpenseCategory.tsx`
- `packages/desktop-client/src/components/budget/IncomeCategory.tsx`
- `packages/desktop-client/src/components/budget/BudgetSummaries.tsx`
- `packages/desktop-client/src/components/budget/BudgetTable.tsx`

**Approach**: Add optional currency prop to existing components, defaulting to base currency.

---

## Phase 4: Integration and Testing

### 4.1 Feature Flags

**Files to Verify**:

- `packages/loot-core/src/types/prefs.ts`
- Ensure `enableMultiCurrency` and `enableMultiCurrencyOnBudget`

### 4.2 Type Checking and Linting

```bash
yarn typecheck
yarn lint:fix
```

### 4.3 Testing

**Test files to create/update**:

- Unit tests for CurrencyAmount arithmetic
- E2E tests for multi-currency transfers
- E2E tests for multi-currency budgeting

---

## File Change Summary

### Files to Add

- `packages/loot-core/migrations/1757011200000_add_original_currency_to_transactions.sql`
- `packages/loot-core/migrations/1757011201000_add_currency_to_budget_tables.sql`
- `packages/loot-core/src/server/currency/budget-service.ts`
- `packages/desktop-client/src/components/modals/ExchangeModal.tsx`
- `packages/desktop-client/src/components/autocomplete/CurrencyAutocomplete.tsx`
- `packages/desktop-client/src/components/filters/CurrencyFilter.tsx`

### Files to Modify

- `packages/loot-core/src/types/models/transaction.ts`
- `packages/loot-core/src/server/transactions/transfer.ts`
- `packages/loot-core/src/shared/util.ts`
- `packages/loot-core/src/server/sql/init.sql`
- `packages/component-library/src/Select.tsx`
- `packages/desktop-client/src/components/select/CurrencySelect.tsx`
- `packages/desktop-client/src/components/budget/ExpenseCategory.tsx`
- `packages/desktop-client/src/components/budget/IncomeCategory.tsx`
- `packages/desktop-client/src/components/budget/BudgetSummaries.tsx`
- `packages/desktop-client/src/components/budget/BudgetTable.tsx`

### Files to Skip

- All `MultiCurrency*` specific components
- `MonetaryUnit.ts` class
- `useMultiCurrencyFormat` hook
- `isCrypto` property on currencies
- Documentation files in repo root
- `.github/copilot/` files

---

## Implementation Order

1. **Phase 1**: Transaction model enhancements (original_currency field, transfer logic)
2. **Phase 2**: UI enhancements (Select type-ahead, currency components)
3. **Phase 3**: Budgeting (currency column, component integration)
4. **Phase 4**: Testing and integration

Each phase should be independently testable and mergeable.

---

## Risk Assessment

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

## Success Criteria

- [ ] All existing functionality preserved
- [ ] Multi-currency transfers work correctly
- [ ] Exchange rates fetch and cache properly
- [ ] Budgeting supports per-category currencies
- [ ] Mobile exchange modal includes fee handling
- [ ] Type-ahead works in currency selections
- [ ] All tests pass
- [ ] Type checking passes
- [ ] Linting passes

---

## Current Status

**Ready to begin Phase 1: Enhanced Transaction Model**

This plan provides a clear path forward while minimizing risk and maintaining the clean incremental structure of the tip branch.