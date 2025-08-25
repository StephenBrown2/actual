import { BalanceWithCarryover } from '@desktop-client/components/budget/BalanceWithCarryover';
import { BudgetMenu } from './BudgetMenu';
import { Button } from '@actual-app/components/button';
import { CellValueText } from '@desktop-client/components/spreadsheet/CellValue';
import { css } from '@emotion/css';
import { envelopeBudget } from '@desktop-client/spreadsheet/bindings';
import { EnvelopeSheetCell, EnvelopeCellValue } from './EnvelopeBudgetComponents';
import { evalArithmetic } from 'loot-core/shared/arithmetic';
import { Field } from '@desktop-client/components/table';
import { integerToCurrency, amountToInteger } from 'loot-core/shared/util';
import { makeAmountGrey } from '@desktop-client/components/budget/util';
import { Popover } from '@actual-app/components/popover';
import { styles } from '@actual-app/components/styles';
import { SvgCheveronDown } from '@actual-app/components/icons/v1';
import { theme } from '@actual-app/components/theme';
import { type CategoryEntity } from 'loot-core/types/models';
import { useContextMenu } from '@desktop-client/hooks/useContextMenu';
import { useMultiCurrencyFormat } from '@desktop-client/hooks/useMultiCurrencyFormat';
import { useTranslation } from 'react-i18next';
import { useUndo } from '@desktop-client/hooks/useUndo';
import { View } from '@actual-app/components/view';
import * as monthUtils from 'loot-core/shared/months';
import React, { memo, useRef } from 'react';

type CurrencySpecificEnvelopeExpenseCategoryMonthProps = {
  category: CategoryEntity; // The currency-specific category with unique ID
  originalCategory: CategoryEntity; // The original category for spreadsheet bindings
  month: string;
  currency: string;
  editing: boolean;
  onEdit: (id: CategoryEntity['id'] | null, month?: string) => void;
  onBudgetAction: (month: string, action: string, arg?: unknown) => void;
  onShowActivity: (categoryId: string, month: string) => void;
  budgetType: 'envelope';
};

export const CurrencySpecificEnvelopeExpenseCategoryMonth = memo<
  CurrencySpecificEnvelopeExpenseCategoryMonthProps
>(({
  category,
  originalCategory,
  month,
  currency,
  editing,
  onEdit,
  onBudgetAction,
  onShowActivity,
}) => {
  const { t } = useTranslation();
  const { formatFromIntegerAmount } = useMultiCurrencyFormat();

  const budgetMenuTriggerRef = useRef(null);
  const balanceMenuTriggerRef = useRef(null);

  const {
    setMenuOpen: setBudgetMenuOpen,
    menuOpen: budgetMenuOpen,
    handleContextMenu: handleBudgetContextMenu,
    resetPosition: resetBudgetPosition,
    position: budgetPosition,
  } = useContextMenu();

  const {
    setMenuOpen: setBalanceMenuOpen,
    menuOpen: balanceMenuOpen,
    handleContextMenu: handleBalanceContextMenu,
    resetPosition: resetBalancePosition,
    position: balancePosition,
  } = useContextMenu();

  const onMenuAction = (...args: Parameters<typeof onBudgetAction>) => {
    onBudgetAction(...args);
    setBudgetMenuOpen(false);
  };

  const { showUndoNotification } = useUndo();

  return (
    <View
      style={{
        flex: 1,
        flexDirection: 'row',
        backgroundColor: monthUtils.isCurrentMonth(month)
          ? theme.budgetCurrentMonth
          : theme.budgetOtherMonth,
        '& .hover-visible': {
          opacity: 0,
          transition: 'opacity .25s',
        },
        '&:hover .hover-visible': {
          opacity: 1,
        },
      }}
    >
      {/* Budget Column */}
      <View
        ref={budgetMenuTriggerRef}
        style={{
          flex: 1,
          flexDirection: 'row',
        }}
        onContextMenu={e => {
          if (editing) return;
          handleBudgetContextMenu(e);
        }}
      >
        {!editing && (
          <View
            style={{
              flexDirection: 'row',
              flexShrink: 1,
              paddingLeft: 3,
              alignItems: 'center',
              justifyContent: 'center',
              borderTopWidth: 1,
              borderBottomWidth: 1,
              borderColor: theme.tableBorder,
            }}
          >
            <Button
              variant="bare"
              onPress={() => {
                resetBudgetPosition(2, -4);
                setBudgetMenuOpen(true);
              }}
              style={{
                padding: 3,
              }}
            >
              <SvgCheveronDown
                width={14}
                height={14}
                className="hover-visible"
                style={budgetMenuOpen ? { opacity: 1 } : {}}
              />
            </Button>

            <Popover
              triggerRef={budgetMenuTriggerRef}
              placement="bottom left"
              isOpen={budgetMenuOpen}
              onOpenChange={() => setBudgetMenuOpen(false)}
              style={{ width: 200 }}
              isNonModal
              {...budgetPosition}
            >
              <BudgetMenu
                onCopyLastMonthAverage={() => {
                  onMenuAction(month, 'copy-single-last', {
                    category: category.id,
                  });
                  showUndoNotification({
                    message: t(`Budget set to last month's budget.`),
                  });
                }}
                onSetMonthsAverage={numberOfMonths => {
                  if (
                    numberOfMonths !== 3 &&
                    numberOfMonths !== 6 &&
                    numberOfMonths !== 12
                  ) {
                    return;
                  }

                  onMenuAction(month, `set-single-${numberOfMonths}-avg`, {
                    category: category.id,
                  });
                  showUndoNotification({
                    message: t(
                      'Budget set to {{numberOfMonths}}-month average.',
                      { numberOfMonths },
                    ),
                  });
                }}
                onApplyBudgetTemplate={() => {
                  onMenuAction(month, 'apply-single-category-template', {
                    category: category.id,
                  });
                  showUndoNotification({
                    message: t(`Budget template applied.`),
                  });
                }}
              />
            </Popover>
          </View>
        )}
        <EnvelopeSheetCell
          name="budget"
          exposed={editing}
          focused={editing}
          width="flex"
          onExpose={() => onEdit(category.id, month)}
          style={{ ...(editing && { zIndex: 100 }), ...styles.tnum }}
          textAlign="right"
          valueStyle={{
            cursor: 'default',
            margin: 1,
            padding: '0 4px',
            borderRadius: 4,
            ':hover': {
              boxShadow: 'inset 0 0 0 1px ' + theme.mobileAccountShadow,
              backgroundColor: theme.tableBackground,
            },
          }}
          valueProps={{
            binding: envelopeBudget.catBudgeted(originalCategory.id), // Use original category ID for spreadsheet binding
            type: 'financial',
            getValueStyle: makeAmountGrey,
            formatExpr: expr => {
              // Format using currency-specific formatting
              return formatFromIntegerAmount(expr, currency, {
                showSymbol: true,
              });
            },
            unformatExpr: expr => {
              return amountToInteger(evalArithmetic(expr, 0) ?? 0);
            },
          }}
          inputProps={{
            onBlur: () => {
              onEdit(null);
            },
            style: {
              backgroundColor: theme.tableBackground,
            },
          }}
          onSave={amount => {
            onBudgetAction(month, 'budget-amount', {
              category: category.id,
              amount,
            });
          }}
        />
      </View>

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
          <EnvelopeCellValue
            binding={envelopeBudget.catSumAmount(originalCategory.id)} // Use original category ID
            type="financial"
          >
            {props => (
              <CellValueText
                {...props}
                className={css({
                  cursor: 'pointer',
                  ':hover': { textDecoration: 'underline' },
                  ...makeAmountGrey(props.value),
                })}
              />
            )}
          </EnvelopeCellValue>
        </View>
      </Field>

      {/* Balance Column */}
      <Field
        ref={balanceMenuTriggerRef}
        name="balance"
        width="flex"
        style={{ paddingRight: styles.monthRightPadding, textAlign: 'right' }}
      >
        <span
          onClick={() => {
            resetBalancePosition(-6, -4);
            setBalanceMenuOpen(true);
          }}
          onContextMenu={e => {
            handleBalanceContextMenu(e);
            const rect = e.currentTarget.getBoundingClientRect();
            resetBalancePosition(
              e.clientX - rect.right + 200 - 8,
              e.clientY - rect.bottom - 8,
            );
          }}
        >
          <BalanceWithCarryover
            carryover={envelopeBudget.catCarryover(originalCategory.id)} // Use original category ID
            balance={envelopeBudget.catBalance(originalCategory.id)} // Use original category ID
            goal={envelopeBudget.catGoal(originalCategory.id)} // Use original category ID
            budgeted={envelopeBudget.catBudgeted(originalCategory.id)} // Use original category ID
            longGoal={envelopeBudget.catLongGoal(originalCategory.id)} // Use original category ID
            tooltipDisabled={balanceMenuOpen}
          />
        </span>

        <Popover
          triggerRef={balanceMenuTriggerRef}
          placement="bottom end"
          isOpen={balanceMenuOpen}
          onOpenChange={() => setBalanceMenuOpen(false)}
          style={{ margin: 1 }}
          isNonModal
          {...balancePosition}
        >
          {/* Balance menu content would go here */}
        </Popover>
      </Field>
    </View>
  );
});

CurrencySpecificEnvelopeExpenseCategoryMonth.displayName = 'CurrencySpecificEnvelopeExpenseCategoryMonth';
