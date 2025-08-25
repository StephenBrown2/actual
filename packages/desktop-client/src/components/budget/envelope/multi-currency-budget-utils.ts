import { useMultiCurrencyFormat } from '@desktop-client/hooks/useMultiCurrencyFormat';

export type CurrencyAmountMap = { [currency: string]: number };

/**
 * Parses a sheet value that could be either a number (legacy) or a JSON string (multi-currency)
 */
export function parseSheetValue(value: unknown): CurrencyAmountMap | number {
  if (typeof value === 'number') {
    return value; // Legacy single number
  }

  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      if (parsed && typeof parsed === 'object') {
        return parsed as CurrencyAmountMap;
      }
    } catch (e) {
      // If parsing fails, treat as legacy
    }
  }

  return 0; // Fallback for null/undefined
}

/**
 * Checks if a value is a multi-currency object
 */
export function isMultiCurrency(value: unknown): value is CurrencyAmountMap {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Gets all currencies present in a currency amount map
 */
export function getCurrenciesFromValue(
  value: CurrencyAmountMap | number,
): string[] {
  if (isMultiCurrency(value)) {
    return Object.keys(value)
      .filter(
        currency =>
          typeof value[currency] === 'number' && value[currency] !== 0,
      )
      .sort();
  }
  return [];
}

/**
 * Converts a currency amount map to the base currency total
 */
export function getBaseCurrencyTotal(
  value: CurrencyAmountMap | number,
): number {
  if (typeof value === 'number') {
    return value;
  }

  if (isMultiCurrency(value)) {
    // For now, just sum all amounts (this should be converted properly in a real implementation)
    return Object.values(value).reduce((sum, amount) => sum + (amount || 0), 0);
  }

  return 0;
}

/**
 * Gets the amount for a specific currency from a currency amount map
 */
export function getCurrencyAmount(
  value: CurrencyAmountMap | number,
  currency: string,
): number {
  if (typeof value === 'number') {
    // For legacy single values, we don't know the currency
    return 0;
  }

  if (isMultiCurrency(value)) {
    return value[currency] || 0;
  }

  return 0;
}

/**
 * Hook to format a budget value that could be single currency or multi-currency
 */
export function useFormatBudgetValue() {
  const { formatSingleCurrency, formatMultiCurrency, baseCurrency } =
    useMultiCurrencyFormat();

  return function formatBudgetValue(
    value: CurrencyAmountMap | number,
    options?: {
      showCurrency?: boolean;
      compact?: boolean;
    },
  ): string {
    if (typeof value === 'number') {
      // Legacy single currency value
      return formatSingleCurrency(value, baseCurrency, {
        showSymbol: options?.showCurrency ?? true,
      });
    }

    if (isMultiCurrency(value)) {
      const currencies = getCurrenciesFromValue(value);
      if (currencies.length === 0) {
        return formatSingleCurrency(0, baseCurrency, {
          showSymbol: options?.showCurrency ?? true,
        });
      }

      if (currencies.length === 1) {
        const currency = currencies[0];
        return formatSingleCurrency(value[currency], currency, {
          showSymbol: options?.showCurrency ?? true,
        });
      }

      // Multiple currencies
      const amounts = currencies.map(currency => ({
        currency,
        amount: value[currency],
        isBaseCurrency: currency === baseCurrency,
      }));

      return formatMultiCurrency(amounts, {
        combineDisplay: options?.compact ?? false,
        sortBaseCurrencyFirst: true,
      });
    }

    return formatSingleCurrency(0, baseCurrency, {
      showSymbol: options?.showCurrency ?? true,
    });
  };
}

/**
 * Checks if a budget value represents a negative amount (overbudgeted)
 */
export function isBudgetValueNegative(
  value: CurrencyAmountMap | number,
): boolean {
  if (typeof value === 'number') {
    return value < 0;
  }

  if (isMultiCurrency(value)) {
    // If any currency is negative, consider it negative
    return Object.values(value).some(amount => (amount || 0) < 0);
  }

  return false;
}

/**
 * Gets all currencies present in a currency amount map, including zero amounts
 */
export function getAllCurrenciesFromValue(
  value: CurrencyAmountMap | number,
): string[] {
  if (isMultiCurrency(value)) {
    return Object.keys(value).sort();
  }
  return [];
}

/**
 * Checks if a budget value is effectively zero
 */
export function isBudgetValueZero(value: CurrencyAmountMap | number): boolean {
  if (typeof value === 'number') {
    return value === 0;
  }

  if (isMultiCurrency(value)) {
    return Object.values(value).every(amount => (amount || 0) === 0);
  }

  return true;
}
