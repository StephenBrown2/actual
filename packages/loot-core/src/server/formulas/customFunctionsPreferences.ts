import * as asyncStorage from '#platform/server/asyncStorage';
import { aqlQuery } from '#server/aql';
import { getBudgetPrecision } from '#shared/amounts';
import { getCurrency, resolveMoneyFormat } from '#shared/currencies';
import type { UserPreferences } from '#shared/formulas/customFunctions';
import { q } from '#shared/query';
import { getNumberFormat } from '#shared/util';
import type { NumberFormats } from '#shared/util';

type FormulaPreferencesOptions = {
  selectedLocale?: string;
  browserLocale?: string;
};

const DEFAULT_CURRENCY = getCurrency('USD');
const LOCALE_NUMBER_FORMAT_SAMPLE = 1_000_000.23;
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

function getLocaleDefaults(locale?: string): {
  thousandsSeparator: string;
  decimalSeparator: string;
} {
  const parts = new Intl.NumberFormat(locale || 'en-US').formatToParts(
    LOCALE_NUMBER_FORMAT_SAMPLE,
  );

  return {
    thousandsSeparator: parts.find(part => part.type === 'group')?.value ?? ',',
    decimalSeparator: parts.find(part => part.type === 'decimal')?.value ?? '.',
  };
}

function getNumberFormatFromLocale(locale: string): NumberFormats {
  const { thousandsSeparator, decimalSeparator } = getLocaleDefaults(locale);

  if (decimalSeparator === '.' && thousandsSeparator === ',') {
    return 'comma-dot';
  }

  if (decimalSeparator === ',' && thousandsSeparator === '.') {
    return 'dot-comma';
  }

  if (decimalSeparator === ',' && thousandsSeparator.trim() === '') {
    return 'space-comma';
  }

  if (
    decimalSeparator === '.' &&
    (thousandsSeparator === "'" || thousandsSeparator === '\u2019')
  ) {
    return 'apostrophe-dot';
  }

  return 'comma-dot';
}

// Function to load user preferences from the database
// This should be called before formula execution
export async function loadUserPreferencesForFormulas({
  selectedLocale,
  browserLocale,
}: FormulaPreferencesOptions = {}): Promise<UserPreferences> {
  try {
    const preferencesQuery = await aqlQuery(
      q('preferences')
        .filter({ id: { $oneof: FORMULA_PREFERENCE_IDS } })
        .select('*'),
    );

    const preferences: Partial<Record<FormulaPreferenceId, string | null>> = {};
    for (const preference of preferencesQuery.data) {
      preferences[preference.id as FormulaPreferenceId] = preference.value;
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
      normalizeLocale(await asyncStorage.getItem('language')) ??
      normalizeLocale(browserLocale) ??
      'en-US';

    const currency = hasCurrency
      ? money.currency
      : {
          ...DEFAULT_CURRENCY,
          decimalPlaces: money.precision,
        };
    const numberFormat =
      (preferences.numberFormat as NumberFormats) ||
      (hasCurrency ? currency.numberFormat : getNumberFormatFromLocale(locale));

    // Get number format settings
    const numberFormatSettings = getNumberFormat({
      format: numberFormat,
    });

    return {
      currency,
      numberFormat,
      decimalPlaces: money.inputDecimalPlaces,
      thousandsSeparator: numberFormatSettings.thousandsSeparator,
      decimalSeparator: numberFormatSettings.decimalSeparator,
      locale,
      currencySymbolPosition:
        !hasCurrency || money.symbolFirst ? 'before' : 'after',
      currencySpaceBetweenAmountAndSymbol: hasCurrency && money.spaceBetween,
    };
  } catch {
    const locale =
      normalizeLocale(selectedLocale) ??
      normalizeLocale(browserLocale) ??
      'en-US';
    const currency = {
      ...DEFAULT_CURRENCY,
      decimalPlaces: getBudgetPrecision(),
    };
    const numberFormat = getNumberFormatFromLocale(locale);
    const numberFormatSettings = getNumberFormat({
      format: numberFormat,
    });

    return {
      currency,
      numberFormat,
      decimalPlaces: currency.decimalPlaces,
      thousandsSeparator: numberFormatSettings.thousandsSeparator,
      decimalSeparator: numberFormatSettings.decimalSeparator,
      locale,
      currencySymbolPosition: 'before',
      currencySpaceBetweenAmountAndSymbol: false,
    };
  }
}
