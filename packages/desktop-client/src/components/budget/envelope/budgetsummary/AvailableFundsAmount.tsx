import React, { type CSSProperties } from 'react';

import { View } from '@actual-app/components/view';

import { useEnvelopeSheetValue } from '@desktop-client/components/budget/envelope/EnvelopeBudgetComponents';
import {
  parseSheetValue,
  isMultiCurrency,
  useFormatBudgetValue,
  getAllCurrenciesFromValue,
} from '@desktop-client/components/budget/envelope/multi-currency-budget-utils';
import { PrivacyFilter } from '@desktop-client/components/PrivacyFilter';
import { useMultiCurrencyFormat } from '@desktop-client/hooks/useMultiCurrencyFormat';
import { useSyncedPref } from '@desktop-client/hooks/useSyncedPref';
import { envelopeBudget } from '@desktop-client/spreadsheet/bindings';

type AvailableFundsAmountProps = {
  style?: CSSProperties;
  textStyle?: CSSProperties;
};

export function AvailableFundsAmount({
  style,
  textStyle,
}: AvailableFundsAmountProps) {
  const formatBudgetValue = useFormatBudgetValue();
  const { formatSingleCurrency } = useMultiCurrencyFormat();

  // Get the single-currency value
  const sheetValue = useEnvelopeSheetValue({
    name: envelopeBudget.incomeAvailable,
    value: 0,
  });

  // Get the multi-currency value
  const multiCurrencyValue = useEnvelopeSheetValue({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    name: 'available-funds-by-currency' as any,
    value: '{}',
  });

  // Always try to parse multi-currency value for testing, regardless of flag
  const parsedValue = parseSheetValue(multiCurrencyValue);

  const [baseCurrency] = useSyncedPref('baseCurrency');

  // For testing: show multi-currency data if available, regardless of isMultiCurrencyEnabled
  if (isMultiCurrency(parsedValue) && Object.keys(parsedValue).length > 0) {
    // Multi-currency case
    const currencies = getAllCurrenciesFromValue(parsedValue);
    const displayValue = currencies
      .sort((a, b) => {
        if (a === baseCurrency && b !== baseCurrency) return -1;
        if (a !== baseCurrency && b === baseCurrency) return 1;
        return a.localeCompare(b);
      })
      .map(currency => {
        const amount = parsedValue[currency] || 0;
        return formatSingleCurrency(amount, currency, { showSymbol: true });
      })
      .join(' | ');

    return (
      <View style={style}>
        <PrivacyFilter>
          <div style={{ fontWeight: 600, ...textStyle }}>{displayValue}</div>
        </PrivacyFilter>
      </View>
    );
  }

  // Fallback to single currency
  const availableValue = sheetValue;
  if (typeof availableValue !== 'number' && availableValue !== null) {
    throw new Error(
      'Expected availableValue to be a number but got ' + availableValue,
    );
  }
  const num = availableValue ?? 0;
  const displayValue = formatBudgetValue(num);

  return (
    <View style={style}>
      <PrivacyFilter>
        <div style={{ fontWeight: 600, ...textStyle }}>{displayValue}</div>
      </PrivacyFilter>
    </View>
  );
}
