import { useSheetValue } from './useSheetValue';
import { envelopeBudget, trackingBudget } from '../spreadsheet/bindings';
import { useEnvelopeSheetValue } from '../components/budget/envelope/EnvelopeBudgetComponents';
import { useTrackingSheetValue } from '../components/budget/tracking/TrackingBudgetComponents';

/**
 * Hook to get the amount for a specific currency and category combination.
 * This reads the JSON-based currency field and extracts the specific currency amount.
 */
export function useCurrencySpecificAmount(categoryId: string, currency: string) {
  // For now, assume envelope budget (we can add budget type detection later)
  const jsonValue = useEnvelopeSheetValue(envelopeBudget.catSumAmountByCurrency(categoryId));

  console.log('useCurrencySpecificAmount - Reading field:', {
    categoryId,
    currency,
    budgetType: 'envelope',
    field: 'catSumAmountByCurrency',
    jsonValue,
    jsonValueType: typeof jsonValue
  });

  // Parse the JSON and extract the amount for the specific currency
  if (jsonValue && typeof jsonValue === 'string') {
    try {
      const parsed = JSON.parse(jsonValue);
      console.log('useCurrencySpecificAmount - Parsed JSON:', parsed);

      if (parsed && typeof parsed === 'object') {
        const amount = parsed[currency];
        console.log('useCurrencySpecificAmount - Currency amount:', { currency, amount });
        return amount || 0;
      }
    } catch (error) {
      console.error('useCurrencySpecificAmount - JSON parse error:', error);
    }
  }

  console.log('useCurrencySpecificAmount - Returning 0 (no data found)');
  return 0;
}
