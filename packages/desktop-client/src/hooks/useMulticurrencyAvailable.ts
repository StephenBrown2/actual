import { getCurrency } from '@actual-app/core/shared/currencies';

import { useFeatureFlag } from './useFeatureFlag';
import { useSyncedPref } from './useSyncedPref';

export function useMulticurrencyAvailable() {
  const currency = useFeatureFlag('currency');
  const multicurrency = useFeatureFlag('multicurrency');
  const [base] = useSyncedPref('defaultCurrencyCode');
  return currency && multicurrency && !!getCurrency(base ?? '').code;
}
