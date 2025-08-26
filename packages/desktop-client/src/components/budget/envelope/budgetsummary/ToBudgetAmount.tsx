import React, { type CSSProperties, type MouseEventHandler } from 'react';
import { useTranslation } from 'react-i18next';

import { Block } from '@actual-app/components/block';
import { styles } from '@actual-app/components/styles';
import { theme } from '@actual-app/components/theme';
import { Tooltip } from '@actual-app/components/tooltip';
import { View } from '@actual-app/components/view';
import { css } from '@emotion/css';

import { MultiCurrencyTotalsList } from './MultiCurrencyTotalsList';

import {
  useEnvelopeSheetName,
  useEnvelopeSheetValue,
} from '@desktop-client/components/budget/envelope/EnvelopeBudgetComponents';
import {
  parseSheetValue,
  isMultiCurrency,
  getAllCurrenciesFromValue,
} from '@desktop-client/components/budget/envelope/multi-currency-budget-utils';
import { AutoSizedBlock } from '@desktop-client/components/common/AutoSizedBlock';
import { PrivacyFilter } from '@desktop-client/components/PrivacyFilter';
import { useFormat } from '@desktop-client/hooks/useFormat';
import { useMultiCurrency } from '@desktop-client/hooks/useMultiCurrency';
import { useMultiCurrencyFormat } from '@desktop-client/hooks/useMultiCurrencyFormat';
import { useSyncedPref } from '@desktop-client/hooks/useSyncedPref';
import { envelopeBudget } from '@desktop-client/spreadsheet/bindings';

type ToBudgetAmountProps = {
  prevMonthName: string;
  style?: CSSProperties;
  amountStyle?: CSSProperties;
  onClick: () => void;
  onContextMenu?: MouseEventHandler;
  isTotalsListTooltipDisabled?: boolean;
  maxWidth?: number;
};

export function ToBudgetAmount({
  prevMonthName,
  style,
  amountStyle,
  onClick,
  isTotalsListTooltipDisabled = false,
  onContextMenu,
  maxWidth,
}: ToBudgetAmountProps) {
  const { t } = useTranslation();
  const { isMultiCurrencyEnabled } = useMultiCurrency();
  const sheetName = useEnvelopeSheetName(envelopeBudget.toBudget);

  // Get both single currency and multi-currency values
  const sheetValue = useEnvelopeSheetValue({
    name: envelopeBudget.toBudget,
    value: 0,
  });

  const multiCurrencyValue = useEnvelopeSheetValue({
    name: envelopeBudget.toBudgetByCurrency,
    value: '{}',
  });

  const format = useFormat();
  const { formatSingleCurrency } = useMultiCurrencyFormat();

  const [baseCurrency] = useSyncedPref('baseCurrency');

  // Determine which value to use and how to format it
  let displayValue: string;
  let isNegative: boolean;

  if (isMultiCurrencyEnabled) {
    const parsedValue = parseSheetValue(multiCurrencyValue);
    if (isMultiCurrency(parsedValue)) {
      isNegative = Object.values(parsedValue).some(amount => (amount || 0) < 0);
      // Multi-currency case - format each currency with the "To Budget" formatter
      const currencies = getAllCurrenciesFromValue(parsedValue);
      displayValue = currencies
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
          return formattedAmount;
        })
        .join(' | ');
    } else {
      // Fallback to single currency display when no currency list yet
      const toBudgetValue = sheetValue;
      if (typeof toBudgetValue !== 'number' && toBudgetValue !== null) {
        throw new Error(
          'Expected toBudgetValue to be a number but got ' + toBudgetValue,
        );
      }
      const num = toBudgetValue ?? 0;
      isNegative = num < 0;
      displayValue = format(num, 'financial');
    }
  } else {
    // Single-currency mode
    const toBudgetValue = sheetValue;
    if (typeof toBudgetValue !== 'number' && toBudgetValue !== null) {
      throw new Error(
        'Expected toBudgetValue to be a number but got ' + toBudgetValue,
      );
    }
    const num = toBudgetValue ?? 0;
    isNegative = num < 0;
    displayValue = format(num, 'financial');
  }

  return (
    <View style={{ alignItems: 'center', ...style }}>
      <Block>{isNegative ? t('Overbudgeted:') : t('To Budget:')}</Block>
      <View>
        <Tooltip
          content={
            <MultiCurrencyTotalsList
              prevMonthName={prevMonthName}
              style={{
                padding: 7,
              }}
            />
          }
          placement="bottom"
          offset={3}
          triggerProps={{ isDisabled: isTotalsListTooltipDisabled }}
        >
          <PrivacyFilter
            style={{
              textAlign: 'center',
            }}
          >
            <AutoSizedBlock
              key={displayValue}
              onClick={onClick}
              onContextMenu={onContextMenu}
              data-cellname={sheetName.fullSheetName}
              className={css([
                styles.veryLargeText,
                {
                  fontWeight: 400,
                  userSelect: 'none',
                  cursor: 'pointer',
                  color: isNegative ? theme.errorText : theme.pageTextPositive,
                  marginBottom: -1,
                  borderBottom: '1px solid transparent',
                  ':hover': {
                    borderColor: isNegative
                      ? theme.errorBorder
                      : theme.pageTextPositive,
                  },
                },
                amountStyle,
              ])}
              maxFontSize={styles.veryLargeText.fontSize || 30}
              minFontSize={10}
              horizontalPadding={5}
              maxWidth={maxWidth}
            >
              {displayValue}
            </AutoSizedBlock>
          </PrivacyFilter>
        </Tooltip>
      </View>
    </View>
  );
}
