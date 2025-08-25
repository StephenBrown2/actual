import { useEnvelopeSheetValue } from '@desktop-client/components/budget/envelope/EnvelopeBudgetComponents';

/**
 * Hook to get the amount for a specific currency and category combination.
 * This reads the JSON-based currency field and extracts the specific currency amount.
 */
export function useCurrencySpecificAmount(
  categoryId: string,
  currency: string,
) {
  // For now, assume envelope budget (we can add budget type detection later)
  const fieldName = `sum-amount-by-currency-${categoryId}`;
  const jsonValue = useEnvelopeSheetValue({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    name: fieldName as any, // TypeScript doesn't know about dynamic field names
  });

  // console.log('useCurrencySpecificAmount - Reading field:', {
  //   categoryId,
  //   currency,
  //   budgetType: 'envelope',
  //   field: 'catSumAmountByCurrency',
  //   jsonValue,
  //   jsonValueType: typeof jsonValue,
  // });

  // Parse the JSON and extract the amount for the specific currency
  if (jsonValue && typeof jsonValue === 'string') {
    try {
      const parsed = JSON.parse(jsonValue);
      // console.log('useCurrencySpecificAmount - Parsed JSON:', parsed);

      if (parsed && typeof parsed === 'object') {
        const amount = parsed[currency];
        // console.log('useCurrencySpecificAmount - Currency amount:', {
        //   currency,
        //   amount,
        // });
        return amount || 0;
      }
    } catch (e) {
      console.warn('useCurrencySpecificAmount - Failed to parse JSON:', e);
    }
  }

  // console.log('useCurrencySpecificAmount - Returning default 0');
  return 0;
}

/**
 * Hook for tracking budget - similar to envelope but for tracking budget type
 */
export function useCurrencySpecificAmountTracking(
  _categoryId: string,
  _currency: string,
) {
  // TODO: Implement tracking budget version
  return 0;
}
