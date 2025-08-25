import React, { type CSSProperties } from 'react';

import { View } from '@actual-app/components/view';

import { useEnvelopeSheetValue } from '@desktop-client/components/budget/envelope/EnvelopeBudgetComponents';
import {
  parseSheetValue,
  isMultiCurrency,
  getAllCurrenciesFromValue,
} from '@desktop-client/components/budget/envelope/multi-currency-budget-utils';
import { PrivacyFilter } from '@desktop-client/components/PrivacyFilter';
import { useFormat } from '@desktop-client/hooks/useFormat';
import { useMultiCurrency } from '@desktop-client/hooks/useMultiCurrency';
import { useMultiCurrencyFormat } from '@desktop-client/hooks/useMultiCurrencyFormat';
import { useSyncedPref } from '@desktop-client/hooks/useSyncedPref';
import { envelopeBudget } from '@desktop-client/spreadsheet/bindings';

type ForNextMonthAmountProps = {
  style?: CSSProperties;
  textStyle?: CSSProperties;
};

export function ForNextMonthAmount({
  style,
  textStyle,
}: ForNextMonthAmountProps) {
  const { isMultiCurrencyEnabled } = useMultiCurrency();
  const format = useFormat();
  const { formatSingleCurrency } = useMultiCurrencyFormat();

  // Get the single-currency value
  const sheetValue = useEnvelopeSheetValue({
    name: envelopeBudget.forNextMonth,
    value: 0,
  });

  // Get the multi-currency value
  const multiCurrencyValue = useEnvelopeSheetValue({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    name: 'buffered-selected-by-currency' as any,
    value: '{}',
  });

  // Custom formatter for "for next month" amounts (inverted display)
  const formatForNextMonthValue = (value: number) => {
    const v = format(Math.abs(value), 'financial');
    return value >= 0 ? '-' + v : '+' + v;
  };

  const [baseCurrency] = useSyncedPref('baseCurrency');

  // Determine which value to use and how to format it
  if (isMultiCurrencyEnabled) {
    const parsedValue = parseSheetValue(multiCurrencyValue);
    if (isMultiCurrency(parsedValue)) {
      // Multi-currency case - format each currency with the "for next month" formatter
      const currencies = getAllCurrenciesFromValue(parsedValue);
      const displayValue = currencies
        .sort((a, b) => {
          if (a === baseCurrency && b !== baseCurrency) return -1;
          if (a !== baseCurrency && b === baseCurrency) return 1;
          return a.localeCompare(b);
        })
        .map(currency => {
          const amount = parsedValue[currency] || 0;
          const formattedAmount = formatSingleCurrency(
            Math.abs(amount),
            currency,
            {
              showSymbol: true,
            },
          );
          if (amount === 0) return formattedAmount;
          return amount >= 0 ? '-' + formattedAmount : '+' + formattedAmount;
        })
        .join(' | ');

      if (displayValue) {
        return (
          <View style={style}>
            <PrivacyFilter>
              <div style={{ fontWeight: 600, ...textStyle }}>
                {displayValue}
              </div>
            </PrivacyFilter>
          </View>
        );
      }
    }
  }

  // Fallback to single currency
  const bufferedValue = sheetValue;
  if (typeof bufferedValue !== 'number' && bufferedValue !== null) {
    throw new Error(
      'Expected bufferedValue to be a number but got ' + bufferedValue,
    );
  }
  const num = bufferedValue ?? 0;
  const displayValue = formatForNextMonthValue(num);

  return (
    <View style={style}>
      <PrivacyFilter>
        <div style={{ fontWeight: 600, ...textStyle }}>{displayValue}</div>
      </PrivacyFilter>
    </View>
  );
}
