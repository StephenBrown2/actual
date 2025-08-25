import { useEnvelopeSheetValue } from '@desktop-client/components/budget/envelope/EnvelopeBudgetComponents';

/**
 * Hook to get the budget amount for a specific currency and category combination.
 * This reads the currency-specific budget field from the spreadsheet system.
 */
export function useCurrencySpecificBudget(
  categoryId: string,
  currency: string,
) {
  // Field name pattern: budget-by-currency-{currency}-{categoryId}
  const fieldName = `budget-by-currency-${currency}-${categoryId}`;

  const budgetValue = useEnvelopeSheetValue({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    name: fieldName as any, // TypeScript doesn't know about dynamic field names
  });

  console.log('useCurrencySpecificBudget - Reading field:', {
    categoryId,
    currency,
    field: fieldName,
    budgetValue,
    budgetValueType: typeof budgetValue,
  });

  // Return the budget amount (should be an integer amount in the currency's precision)
  return typeof budgetValue === 'number' ? budgetValue : 0;
}

/**
 * Hook for tracking budget - similar to envelope but for tracking budget type
 */
export function useCurrencySpecificBudgetTracking(
  _categoryId: string,
  _currency: string,
) {
  // TODO: Implement for tracking budget when needed
  return 0;
}
