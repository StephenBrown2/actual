import React, { memo } from 'react';

import { styles } from '@actual-app/components/styles';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';

import * as monthUtils from 'loot-core/shared/months';
import { type CategoryEntity } from 'loot-core/types/models';

import {
  makeAmountGrey,
  makeBalanceAmountStyle,
} from '@desktop-client/components/budget/util';
import { CellValueText } from '@desktop-client/components/spreadsheet/CellValue';
import { Field } from '@desktop-client/components/table';
import { useCategoryBudgetSummary } from '@desktop-client/hooks/useCategoryBudgetSummary';
import { useMultiCurrencyFormat } from '@desktop-client/hooks/useMultiCurrencyFormat';

type TotalExpenseCategoryMonthProps = {
  month: string;
  category: CategoryEntity;
  isLast?: boolean;
  onShowActivity: (id: CategoryEntity['id'], month: string) => void;
};

/**
 * Component for displaying the TotalRow amounts for multi-currency categories.
 * Shows budgeted, spent, and balance amounts converted to base currency.
 * This is a read-only display component (no editing capability).
 */
export const TotalExpenseCategoryMonth = memo(
  function TotalExpenseCategoryMonth({
    month,
    category,
    isLast,
    onShowActivity,
  }: TotalExpenseCategoryMonthProps) {
    const { formatFromIntegerAmount } = useMultiCurrencyFormat();
    const { summary, isLoading, error } = useCategoryBudgetSummary(
      month,
      category.id,
    );

    // Handle loading and error states
    if (isLoading || error || !summary) {
      // Display zeros while loading or on error
      const formattedZero = formatFromIntegerAmount(
        0,
        summary?.baseCurrency || 'USD',
      );

      return (
        <View
          style={{
            flex: 1,
            flexDirection: 'row',
            backgroundColor: monthUtils.isCurrentMonth(month)
              ? theme.budgetCurrentMonth
              : theme.budgetOtherMonth,
            opacity: isLoading ? 0.5 : error ? 0.3 : 1,
          }}
        >
          {/* Budgeted Column */}
          <Field name="budget" width="flex" style={{ textAlign: 'right' }}>
            <View
              style={{
                margin: 1,
                padding: '0 4px',
                borderRadius: 4,
                ...styles.tnum,
              }}
            >
              <CellValueText
                name="budget"
                value={0}
                formatter={() => formattedZero}
                style={{
                  cursor: 'default',
                  color: theme.tableText,
                }}
              />
            </View>
          </Field>

          {/* Spent Column */}
          <Field name="spent" width="flex" style={{ textAlign: 'right' }}>
            <View
              data-testid="category-month-spent"
              onClick={() => onShowActivity(category.id, month)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'flex-end',
                gap: 2,
              }}
            >
              <CellValueText
                name="spent"
                value={0}
                formatter={() => formattedZero}
                style={{
                  cursor: 'pointer',
                  ':hover': { textDecoration: 'underline' },
                  ...makeAmountGrey(0),
                }}
              />
            </View>
          </Field>

          {/* Balance Column */}
          <Field
            name="balance"
            width="flex"
            style={{
              paddingRight: styles.monthRightPadding,
              textAlign: 'right',
              ...(isLast && { borderBottomWidth: 0 }),
            }}
          >
            <CellValueText
              name="balance"
              value={0}
              formatter={() => formattedZero}
              style={{
                cursor: 'default',
                ...makeBalanceAmountStyle(0),
              }}
            />
          </Field>
        </View>
      );
    }

    // Extract amounts from summary (all amounts are already in base currency)
    const budgetedAmount = summary.totalBudgetedInBase;
    const spentAmount = summary.totalSpentInBase;
    const balanceAmount = summary.totalBalanceInBase;
    const baseCurrency = summary.baseCurrency;

    return (
      <View
        style={{
          flex: 1,
          flexDirection: 'row',
          backgroundColor: monthUtils.isCurrentMonth(month)
            ? theme.budgetCurrentMonth
            : theme.budgetOtherMonth,
        }}
      >
        {/* Budgeted Column */}
        <Field name="budget" width="flex" style={{ textAlign: 'right' }}>
          <View
            style={{
              margin: 1,
              padding: '0 4px',
              borderRadius: 4,
              ...styles.tnum,
            }}
          >
            <CellValueText
              name="budget"
              value={budgetedAmount}
              formatter={value =>
                formatFromIntegerAmount(value || 0, baseCurrency)
              }
              style={{
                cursor: 'default',
                ...makeAmountGrey(budgetedAmount),
              }}
            />
          </View>
        </Field>

        {/* Spent Column */}
        <Field name="spent" width="flex" style={{ textAlign: 'right' }}>
          <View
            data-testid="category-month-spent"
            onClick={() => onShowActivity(category.id, month)}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: 2,
            }}
          >
            <CellValueText
              name="spent"
              value={spentAmount}
              formatter={value =>
                formatFromIntegerAmount(value || 0, baseCurrency)
              }
              style={{
                cursor: 'pointer',
                ':hover': { textDecoration: 'underline' },
                ...makeAmountGrey(spentAmount),
              }}
            />
          </View>
        </Field>

        {/* Balance Column */}
        <Field
          name="balance"
          width="flex"
          style={{
            paddingRight: styles.monthRightPadding,
            textAlign: 'right',
            ...(isLast && { borderBottomWidth: 0 }),
          }}
        >
          <CellValueText
            name="balance"
            value={balanceAmount}
            formatter={value =>
              formatFromIntegerAmount(value || 0, baseCurrency)
            }
            style={{
              cursor: 'default',
              ...makeBalanceAmountStyle(balanceAmount),
            }}
          />
        </Field>
      </View>
    );
  },
);
