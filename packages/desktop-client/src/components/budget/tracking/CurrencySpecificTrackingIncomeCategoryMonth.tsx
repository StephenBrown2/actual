// @ts-strict-ignore
import type React from 'react';

import { styles } from '@actual-app/components/styles';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import { css } from '@emotion/css';

import * as monthUtils from 'loot-core/shared/months';
import { type CategoryEntity } from 'loot-core/types/models';

import { makeAmountGrey } from '@desktop-client/components/budget/util';
import { CellValueText } from '@desktop-client/components/spreadsheet/CellValue';
import { Field } from '@desktop-client/components/table';
import { useCurrencySpecificAmount } from '@desktop-client/hooks/useCurrencySpecificAmount';
import { useMultiCurrencyFormat } from '@desktop-client/hooks/useMultiCurrencyFormat';

type CurrencySpecificTrackingIncomeCategoryMonthProps = {
  category: CategoryEntity;
  _isLast: boolean;
  month: string;
  currency: string;
  onShowActivity: (id: CategoryEntity['id'], month: string) => void;
  _onBudgetAction: (month: string, action: string, arg?: unknown) => void;
};

export function CurrencySpecificTrackingIncomeCategoryMonth({
  category,
  _isLast,
  month,
  currency,
  onShowActivity,
  _onBudgetAction,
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
