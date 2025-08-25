// @ts-strict-ignore
import type React from 'react';
import { useState, useRef } from 'react';

import { Popover } from '@actual-app/components/popover';
import { styles } from '@actual-app/components/styles';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import { css } from '@emotion/css';

import * as monthUtils from 'loot-core/shared/months';
import { type CategoryEntity } from 'loot-core/types/models';

import { BalanceWithCarryover } from '@desktop-client/components/budget/BalanceWithCarryover';
import { makeAmountGrey } from '@desktop-client/components/budget/util';
import {
  CellValue,
  CellValueText,
} from '@desktop-client/components/spreadsheet/CellValue';
import { Field } from '@desktop-client/components/table';
import { useCurrencySpecificAmount } from '@desktop-client/hooks/useCurrencySpecificAmount';
import { useMultiCurrencyFormat } from '@desktop-client/hooks/useMultiCurrencyFormat';
import { useSheetValue } from '@desktop-client/hooks/useSheetValue';
import { type SheetFields } from '@desktop-client/spreadsheet';
import { trackingBudget } from '@desktop-client/spreadsheet/bindings';

// Create a local TrackingCellValue component similar to the one in TrackingBudgetComponents
const TrackingCellValue = <FieldName extends SheetFields<'tracking-budget'>>(
  props: React.ComponentProps<typeof CellValue<'tracking-budget', FieldName>>,
) => {
  return <CellValue {...props} />;
};

type CurrencySpecificTrackingIncomeCategoryMonthProps = {
  category: CategoryEntity;
  isLast: boolean;
  month: string;
  currency: string;
  onShowActivity: (id: CategoryEntity['id'], month: string) => void;
  onBudgetAction: (month: string, action: string, arg?: unknown) => void;
};

export function CurrencySpecificTrackingIncomeCategoryMonth({
  category,
  isLast,
  month,
  currency,
  onShowActivity,
  onBudgetAction,
}: CurrencySpecificTrackingIncomeCategoryMonthProps) {
  // Get currency-specific amount instead of total amount
  const currencySpecificAmount = useCurrencySpecificAmount(
    category.id,
    currency,
  );
  const formatCurrency = useMultiCurrencyFormat();
  const { formatFromIntegerAmount } = formatCurrency;

  console.log('CurrencySpecificTrackingIncomeCategoryMonth - Values:', {
    categoryId: category.id,
    currency,
    currencySpecificAmount,
  });

  return (
    <View
      style={{
        flex: 1,
        flexDirection: 'row',
        backgroundColor: monthUtils.isCurrentMonth(month)
          ? theme.budgetHeaderCurrentMonth
          : theme.budgetHeaderOtherMonth,
      }}
    >
      <Field name="budgeted" width="flex" style={{ textAlign: 'right' }}>
        {/* For income categories, we don't typically budget amounts, so show 0 or empty */}
        <View style={{ paddingRight: 4 }}>-</View>
      </Field>
      <Field name="received" width="flex" style={{ textAlign: 'right' }}>
        <View
          onClick={() => onShowActivity(category.id, month)}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: 2,
            paddingRight: styles.monthRightPadding,
          }}
        >
          {/* Display currency-specific amount with proper formatting */}
          <CellValueText
            name="received"
            value={currencySpecificAmount}
            className={css({
              cursor: 'pointer',
              ':hover': {
                textDecoration: 'underline',
              },
              ...makeAmountGrey(currencySpecificAmount),
            })}
            formatter={value => {
              // Convert integer amount to proper decimal value using formatFromIntegerAmount
              const formatted = formatFromIntegerAmount(value || 0, currency);
              console.log(
                'CurrencySpecificTrackingIncomeCategoryMonth - Formatting value:',
                {
                  integerValue: value,
                  currency,
                  formatted,
                },
              );
              return formatted;
            }}
          />
        </View>
      </Field>
    </View>
  );
}
