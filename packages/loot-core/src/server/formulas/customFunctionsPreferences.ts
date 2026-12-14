import * as asyncStorage from '#platform/server/asyncStorage';
import { aqlQuery } from '#server/aql';
import { getCurrency, resolveMoneyFormat } from '#shared/currencies';
import type { UserPreferences } from '#shared/formulas/customFunctions';
import { q } from '#shared/query';
import {
  detectNumberFormat,
  getBudgetPrecision,
  getNumberFormat,
} from '#shared/util';
import type { NumberFormats } from '#shared/util';

type FormulaPreferencesOptions = {
  selectedLocale?: string;
  browserLocale?: string;
};

const DEFAULT_CURRENCY = getCurrency('USD');
type FormulaPreferenceId =
  | 'flags.currency'
  | 'defaultCurrencyCode'
  | 'numberFormat'
  | 'hideFraction'
  | 'currencySymbolPosition'
  | 'currencySpaceBetweenAmountAndSymbol';

const FORMULA_PREFERENCE_IDS: FormulaPreferenceId[] = [
  'flags.currency',
  'defaultCurrencyCode',
  'numberFormat',
  'hideFraction',
  'currencySymbolPosition',
  'currencySpaceBetweenAmountAndSymbol',
];

function normalizeLocale(locale?: string | null): string | null {
  const normalized = locale?.trim();
  return normalized ? normalized : null;
}

// Function to load user preferences from the database
// This should be called before formula execution
export async function loadUserPreferencesForFormulas({
  selectedLocale,
  browserLocale,
}: FormulaPreferencesOptions = {}): Promise<UserPreferences> {
  const preferences: Partial<Record<FormulaPreferenceId, string | null>> = {};
  let storedLanguage: string | null | undefined;
  try {
    const preferencesQuery = await aqlQuery(
      q('preferences')
        .filter({ id: { $oneof: FORMULA_PREFERENCE_IDS } })
        .select('*'),
    );
    for (const preference of preferencesQuery.data) {
      preferences[preference.id as FormulaPreferenceId] = preference.value;
    }
    storedLanguage = await asyncStorage.getItem('language');
  } catch {
    // Fall back to locale and precision defaults when storage is unavailable.
  }

  const money = resolveMoneyFormat(
    preferences['flags.currency'] === 'true'
      ? preferences
      : { hideFraction: preferences.hideFraction },
    getBudgetPrecision(),
  );
  const hasCurrency = Boolean(money.currency.code);
  const locale =
    normalizeLocale(selectedLocale) ??
    normalizeLocale(storedLanguage) ??
    normalizeLocale(browserLocale) ??
    'en-US';
  const currency = hasCurrency
    ? money.currency
    : { ...DEFAULT_CURRENCY, decimalPlaces: money.precision };
  const numberFormat =
    (preferences.numberFormat as NumberFormats) ||
    (hasCurrency ? currency.numberFormat : detectNumberFormat(locale));
  const { thousandsSeparator, decimalSeparator } = getNumberFormat({
    format: numberFormat,
  });

  return {
    currency,
    numberFormat,
    decimalPlaces: money.inputDecimalPlaces,
    thousandsSeparator,
    decimalSeparator,
    locale,
    currencySymbolPosition: hasCurrency ? money.symbolPosition : 'before',
    currencySpaceBetweenAmountAndSymbol: hasCurrency && money.spaceBetween,
  };
}
