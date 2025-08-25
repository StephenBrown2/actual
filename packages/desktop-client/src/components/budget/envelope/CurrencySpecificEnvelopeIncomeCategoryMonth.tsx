// @ts-strict-ignore
import React, { useRef, type ComponentProps } from 'react';

import { Popover } from '@actual-app/components/popover';
import { styles } from '@actual-app/components/styles';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import { css } from '@emotion/css';

import * as monthUtils from 'loot-core/shared/months';
import { type CategoryEntity } from 'loot-core/types/models';

import { IncomeMenu } from './IncomeMenu';

import { BalanceWithCarryover } from '@desktop-client/components/budget/BalanceWithCarryover';
import { makeAmountGrey } from '@desktop-client/components/budget/util';
import { CellValueText } from '@desktop-client/components/spreadsheet/CellValue';
import { Field } from '@desktop-client/components/table';
import { useContextMenu } from '@desktop-client/hooks/useContextMenu';
import { useCurrencySpecificAmount } from '@desktop-client/hooks/useCurrencySpecificAmount';
import { useMultiCurrencyFormat } from '@desktop-client/hooks/useMultiCurrencyFormat';
import { useSheetValue } from '@desktop-client/hooks/useSheetValue';
import { envelopeBudget } from '@desktop-client/spreadsheet/bindings';

type CurrencySpecificEnvelopeIncomeCategoryMonthProps = {
  category: CategoryEntity;
  isLast: boolean;
  month: string;
  currency: string;
  onShowActivity: (id: CategoryEntity['id'], month: string) => void;
  onBudgetAction: (month: string, action: string, arg?: unknown) => void;
};

export function CurrencySpecificEnvelopeIncomeCategoryMonth({
  category,
  isLast,
  month,
  currency,
  onShowActivity,
  onBudgetAction,
}: CurrencySpecificEnvelopeIncomeCategoryMonthProps) {
  console.log('CurrencySpecificEnvelopeIncomeCategoryMonth - Rendering:', {
    categoryId: category.id,
    currency,
    month,
  });

  // Get currency-specific amount instead of total amount
  const currencySpecificAmount = useCurrencySpecificAmount(
    category.id,
    currency,
  );
  const formatCurrency = useMultiCurrencyFormat();
  const { formatFromIntegerAmount } = formatCurrency;

  console.log('CurrencySpecificEnvelopeIncomeCategoryMonth - Values:', {
    categoryId: category.id,
    currency,
    currencySpecificAmount,
  });
  const incomeMenuTriggerRef = useRef(null);
  const {
    setMenuOpen: setIncomeMenuOpen,
    menuOpen: incomeMenuOpen,
    handleContextMenu: handleIncomeContextMenu,
    resetPosition: resetIncomePosition,
    position: incomePosition,
  } = useContextMenu();

  return (
    <View style={{ flex: 1 }}>
      <Field
        name="received"
        width="flex"
        truncate={false}
        ref={incomeMenuTriggerRef}
        style={{
          textAlign: 'right',
          ...(isLast && { borderBottomWidth: 0 }),
          backgroundColor: monthUtils.isCurrentMonth(month)
            ? theme.budgetCurrentMonth
            : theme.budgetOtherMonth,
        }}
      >
        <View
          name="received"
          style={{
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'flex-end',
            position: 'relative',
          }}
        >
          <span
            onClick={() => {
              resetIncomePosition(-6, -4);
              setIncomeMenuOpen(true);
            }}
            onContextMenu={e => {
              handleIncomeContextMenu(e);
              // We need to calculate differently from the hook due to being aligned to the right
              const rect = e.currentTarget.getBoundingClientRect();
              resetIncomePosition(
                e.clientX - rect.right + 200 - 8,
                e.clientY - rect.bottom - 8,
              );
            }}
            style={{ paddingRight: styles.monthRightPadding }}
          >
            {/* Display currency-specific amount with proper formatting */}
            <CellValueText
              name="received"
              value={currencySpecificAmount}
              style={{
                cursor: 'pointer',
                color:
                  currencySpecificAmount > 0
                    ? theme.noticeTextDark
                    : theme.errorText,
                fontWeight: currencySpecificAmount !== 0 ? 600 : 400,
              }}
              formatter={value => {
                // Convert integer amount to proper decimal value using formatFromIntegerAmount
                const formatted = formatFromIntegerAmount(value || 0, currency);
                console.log(
                  'CurrencySpecificEnvelopeIncomeCategoryMonth - Formatting value:',
                  {
                    integerValue: value,
                    currency,
                    formatted,
                  },
                );
                return formatted;
              }}
            />
          </span>
          <Popover
            triggerRef={incomeMenuTriggerRef}
            placement="bottom end"
            isOpen={incomeMenuOpen}
            onOpenChange={() => setIncomeMenuOpen(false)}
            style={{ margin: 1 }}
            isNonModal
            {...incomePosition}
          >
            <IncomeMenu
              categoryId={category.id}
              month={month}
              onBudgetAction={onBudgetAction}
              onShowActivity={onShowActivity}
              onClose={() => setIncomeMenuOpen(false)}
            />
          </Popover>
        </View>
      </Field>
    </View>
  );
}
