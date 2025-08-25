import { safeNumber } from '../../shared/util';

export type CurrencyAmountMap = { [currency: string]: number };

/**
 * Converts a currency amount map to a JSON string for storage in the spreadsheet
 */
export function currencyMapToJSON(currencyMap: CurrencyAmountMap): string {
  return JSON.stringify(currencyMap);
}

/**
 * Parses a JSON string back to a currency amount map
 * Returns an empty object if parsing fails
 */
export function JSONToCurrencyMap(
  jsonString: string | null | number,
): CurrencyAmountMap {
  // Handle legacy single number values
  if (typeof jsonString === 'number') {
    // For backward compatibility, assume base currency if we get a number
    return {};
  }

  if (!jsonString || typeof jsonString !== 'string') {
    return {};
  }

  try {
    const parsed = JSON.parse(jsonString);
    if (parsed && typeof parsed === 'object') {
      return parsed;
    }
    return {};
  } catch (e) {
    return {};
  }
}

/**
 * Combines multiple currency amount maps by adding amounts for each currency
 */
export function combineCurrencyMaps(
  ...maps: CurrencyAmountMap[]
): CurrencyAmountMap {
  const result: CurrencyAmountMap = {};

  for (const map of maps) {
    if (!map || typeof map !== 'object') continue;

    for (const [currency, amount] of Object.entries(map)) {
      if (typeof amount === 'number') {
        result[currency] = safeNumber((result[currency] || 0) + amount);
      }
    }
  }

  return result;
}

/**
 * Multiplies all amounts in a currency map by a factor
 */
export function multiplyCurrencyMap(
  map: CurrencyAmountMap,
  factor: number,
): CurrencyAmountMap {
  const result: CurrencyAmountMap = {};

  for (const [currency, amount] of Object.entries(map)) {
    if (typeof amount === 'number') {
      result[currency] = safeNumber(amount * factor);
    }
  }

  return result;
}

/**
 * Filters out zero amounts from a currency map
 */
export function filterNonZeroCurrencies(
  map: CurrencyAmountMap,
): CurrencyAmountMap {
  const result: CurrencyAmountMap = {};

  for (const [currency, amount] of Object.entries(map)) {
    if (typeof amount === 'number' && amount !== 0) {
      result[currency] = amount;
    }
  }

  return result;
}

/**
 * Converts a currency map to a base currency total using a converter function
 */
export async function convertCurrencyMapToBase(
  map: CurrencyAmountMap,
  baseCurrency: string,
  converterFn: (
    amount: number,
    fromCurrency: string,
    toCurrency: string,
  ) => Promise<number>,
): Promise<number> {
  let total = 0;

  for (const [currency, amount] of Object.entries(map)) {
    if (typeof amount === 'number') {
      if (currency === baseCurrency) {
        total += amount;
      } else {
        try {
          const converted = await converterFn(amount, currency, baseCurrency);
          total += converted;
        } catch (e) {
          // Fallback: add amount as-is
          total += amount;
        }
      }
    }
  }

  return safeNumber(total);
}

/**
 * Checks if a currency map is effectively empty (no currencies or all zero amounts)
 */
export function isCurrencyMapEmpty(map: CurrencyAmountMap): boolean {
  if (!map || typeof map !== 'object') return true;

  return Object.values(map).every(
    amount => typeof amount !== 'number' || amount === 0,
  );
}

/**
 * Gets all non-zero currencies from a currency map
 */
export function getCurrenciesFromMap(map: CurrencyAmountMap): string[] {
  if (!map || typeof map !== 'object') return [];

  return Object.entries(map)
    .filter(([_, amount]) => typeof amount === 'number' && amount !== 0)
    .map(([currency, _]) => currency)
    .sort();
}
