import { useFeatureFlag } from './useFeatureFlag';
import { useSyncedPref } from './useSyncedPref';

/**
 * The budget's currency code for decimal-precision-aware amount entry and
 * formatting, gated on the `currencyPrecision` feature flag.
 *
 * Returns `defaultCurrencyCode` when the flag is enabled, and `''` otherwise —
 * `''` selects the legacy always-2dp path in the shared amount helpers, so
 * callers get the pre-flag behavior without a special case. MC-2 will swap
 * this for the per-account currency.
 */
export function useDecimalCurrencyCode(): string {
  const currencyPrecisionEnabled = useFeatureFlag('currencyPrecision');
  const [currency = ''] = useSyncedPref('defaultCurrencyCode');
  return currencyPrecisionEnabled ? currency : '';
}
