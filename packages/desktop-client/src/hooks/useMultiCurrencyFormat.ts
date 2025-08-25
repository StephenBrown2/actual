import { useCallback, useMemo } from 'react';

import {
  MonetaryUnit,
  getCurrency,
  getCurrencyList,
  integerToMonetaryUnit,
  type Currency,
} from 'loot-core/shared/currency';
import { getNumberFormat, type IntegerAmount } from 'loot-core/shared/util';

import { useMultiCurrency } from './useMultiCurrency';
import { useSyncedPref } from './useSyncedPref';

export type MultiCurrencyDisplayOptions = {
  showSymbol?: boolean;
  showCurrencyCode?: boolean;
  sortBaseCurrencyFirst?: boolean;
  combineDisplay?: boolean; // Show like "$20, 10€: $28"
};

export type MultiCurrencyAmount = {
  currency: string;
  amount: number;
  isBaseCurrency?: boolean;
};

export function useMultiCurrencyFormat() {
  const { isMultiCurrencyEnabled } = useMultiCurrency();
  const [baseCurrency] = useSyncedPref('baseCurrency');
  const [displayCurrencySymbol] = useSyncedPref('displayCurrencySymbol');
  const [numberFormatPref] = useSyncedPref('numberFormat');

  const formatSingleCurrency = useCallback(
    (
      amount: number | MonetaryUnit,
      currency?: string,
      options: MultiCurrencyDisplayOptions = {},
    ): string => {
      let monetaryUnit: MonetaryUnit;

      if (amount instanceof MonetaryUnit) {
        monetaryUnit = amount;
      } else {
        monetaryUnit = new MonetaryUnit(
          amount,
          currency || baseCurrency || 'USD',
        );
      }

      const numberFormat = getNumberFormat();
      const formatOptions = {
        locale: numberFormat.formatter.resolvedOptions().locale,
        showSymbol: options.showSymbol ?? displayCurrencySymbol === 'true',
        showCurrencyCode: options.showCurrencyCode ?? false,
        hideFraction: false,
      };

      return monetaryUnit.toString(formatOptions);
    },
    [baseCurrency, displayCurrencySymbol],
  );

  const formatMultiCurrency = useCallback(
    (
      amounts: MultiCurrencyAmount[],
      options: MultiCurrencyDisplayOptions = {},
    ): string => {
      if (amounts.length === 0) return '';
      if (amounts.length === 1) {
        return formatSingleCurrency(
          amounts[0].amount,
          amounts[0].currency,
          options,
        );
      }

      // Sort by base currency first, then alphabetically by currency code
      const sorted = [...amounts].sort((a, b) => {
        if (options.sortBaseCurrencyFirst !== false) {
          if (a.isBaseCurrency && !b.isBaseCurrency) return -1;
          if (!a.isBaseCurrency && b.isBaseCurrency) return 1;
        }
        return a.currency.localeCompare(b.currency);
      });

      const formatted = sorted.map(({ amount, currency }) =>
        formatSingleCurrency(amount, currency, options),
      );

      if (options.combineDisplay && sorted.length > 1) {
        const baseCurrencyItem = sorted.find(item => item.isBaseCurrency);
        if (baseCurrencyItem) {
          const others = formatted.filter(
            (_, index) => !sorted[index].isBaseCurrency,
          );
          const basePart = formatSingleCurrency(
            baseCurrencyItem.amount,
            baseCurrencyItem.currency,
            options,
          );
          return `${others.join(' | ')}: ${basePart}`;
        }
      }

      return formatted.join(' | ');
    },
    [formatSingleCurrency],
  );

  const formatFromIntegerAmount = useCallback(
    (
      integerAmount: IntegerAmount,
      currency: string,
      options: MultiCurrencyDisplayOptions = {},
    ): string => {
      const monetaryUnit = MonetaryUnit.fromIntegerAmount(
        integerAmount,
        currency,
      );
      return formatSingleCurrency(monetaryUnit, undefined, options);
    },
    [formatSingleCurrency],
  );

  const parseToIntegerAmount = useCallback(
    (value: string, currency: string): IntegerAmount | null => {
      try {
        const monetaryUnit = new MonetaryUnit(value, currency);
        return monetaryUnit.toIntegerAmount();
      } catch {
        return null;
      }
    },
    [],
  );

  const getCurrencySymbol = useCallback((currencyCode: string): string => {
    try {
      const currency = getCurrency(currencyCode);
      return currency.currencySymbol;
    } catch {
      return currencyCode;
    }
  }, []);

  const getAvailableCurrencies = useCallback(
    (type?: 'iso4217' | 'crypto' | null) => {
      return getCurrencyList(type);
    },
    [],
  );

  return {
    formatSingleCurrency,
    formatMultiCurrency,
    formatFromIntegerAmount,
    parseToIntegerAmount,
    getCurrencySymbol,
    getAvailableCurrencies,
    baseCurrency: baseCurrency || 'USD',
    isMultiCurrencyEnabled,
  };
}
