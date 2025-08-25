import React, { type CSSProperties } from 'react';
import { Trans } from 'react-i18next';

import { AlignedText } from '@actual-app/components/aligned-text';
import { Block } from '@actual-app/components/block';
import { styles } from '@actual-app/components/styles';
import { Tooltip } from '@actual-app/components/tooltip';
import { View } from '@actual-app/components/view';

import { AvailableFundsAmount } from './AvailableFundsAmount';
import { ForNextMonthAmount } from './ForNextMonthAmount';
import { LastMonthOverspentAmount } from './LastMonthOverspentAmount';
import { TotalBudgetedAmount } from './TotalBudgetedAmount';

import { EnvelopeCellValue } from '@desktop-client/components/budget/envelope/EnvelopeBudgetComponents';
import { CellValueText } from '@desktop-client/components/spreadsheet/CellValue';
import { useFormat } from '@desktop-client/hooks/useFormat';
import { useMultiCurrency } from '@desktop-client/hooks/useMultiCurrency';
import { envelopeBudget } from '@desktop-client/spreadsheet/bindings';

type MultiCurrencyTotalsListProps = {
  prevMonthName: string;
  style?: CSSProperties;
};

export function MultiCurrencyTotalsList({
  prevMonthName,
  style,
}: MultiCurrencyTotalsListProps) {
  const { isMultiCurrencyEnabled } = useMultiCurrency();
  const format = useFormat();

  console.log(
    'MultiCurrencyTotalsList - isMultiCurrencyEnabled:',
    isMultiCurrencyEnabled,
  );

  return (
    <View
      style={{
        flexDirection: 'row',
        lineHeight: 1.5,
        justifyContent: 'center',
        ...styles.smallText,
        ...style,
      }}
    >
      <View
        style={{
          textAlign: 'right',
          marginRight: 10,
          minWidth: 50,
        }}
      >
        <Tooltip
          style={{ ...styles.tooltip, lineHeight: 1.5, padding: '6px 10px' }}
          content={
            <>
              <AlignedText
                left="Income:"
                right={
                  <EnvelopeCellValue
                    binding={envelopeBudget.totalIncome}
                    type="financial"
                  />
                }
              />
              <AlignedText
                left="From Last Month:"
                right={
                  <EnvelopeCellValue
                    binding={envelopeBudget.fromLastMonth}
                    type="financial"
                  />
                }
              />
            </>
          }
          placement="bottom end"
        >
          {isMultiCurrencyEnabled ? (
            <AvailableFundsAmount />
          ) : (
            <EnvelopeCellValue
              binding={envelopeBudget.incomeAvailable}
              type="financial"
            >
              {props => (
                <CellValueText {...props} style={{ fontWeight: 600 }} />
              )}
            </EnvelopeCellValue>
          )}
        </Tooltip>

        {isMultiCurrencyEnabled ? (
          <LastMonthOverspentAmount />
        ) : (
          <EnvelopeCellValue
            binding={envelopeBudget.lastMonthOverspent}
            type="financial"
          >
            {props => (
              <CellValueText
                {...props}
                style={{ fontWeight: 600 }}
                formatter={(value, type) => {
                  const v = format(value, type);
                  return value > 0 ? '+' + v : value === 0 ? '-' + v : v;
                }}
              />
            )}
          </EnvelopeCellValue>
        )}

        {isMultiCurrencyEnabled ? (
          <TotalBudgetedAmount />
        ) : (
          <EnvelopeCellValue
            binding={envelopeBudget.totalBudgeted}
            type="financial"
          >
            {props => (
              <CellValueText
                {...props}
                style={{ fontWeight: 600 }}
                formatter={(value, type) => {
                  const v = format(value, type);
                  return value > 0 ? '+' + v : value === 0 ? '-' + v : v;
                }}
              />
            )}
          </EnvelopeCellValue>
        )}

        {isMultiCurrencyEnabled ? (
          <ForNextMonthAmount />
        ) : (
          <EnvelopeCellValue
            binding={envelopeBudget.forNextMonth}
            type="financial"
          >
            {props => (
              <CellValueText
                {...props}
                style={{ fontWeight: 600 }}
                formatter={(value, type) => {
                  const v = format(Math.abs(value), type);
                  return value >= 0 ? '-' + v : '+' + v;
                }}
              />
            )}
          </EnvelopeCellValue>
        )}
      </View>

      <View>
        <Block>
          <Trans>Available funds</Trans>
        </Block>

        <Block>
          <Trans>Overspent in {{ prevMonthName }}</Trans>
        </Block>

        <Block>
          <Trans>Budgeted</Trans>
        </Block>

        <Block>
          <Trans>For next month</Trans>
        </Block>
      </View>
    </View>
  );
}
