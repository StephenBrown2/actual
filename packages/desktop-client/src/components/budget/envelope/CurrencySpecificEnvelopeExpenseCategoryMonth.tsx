import React, { memo, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { SvgCheveronDown } from '@actual-app/components/icons/v1';
import { Popover } from '@actual-app/components/popover';
import { styles } from '@actual-app/components/styles';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import { css } from '@emotion/css';

import { send } from 'loot-core/platform/client/fetch';
import { evalArithmetic } from 'loot-core/shared/arithmetic';
import * as monthUtils from 'loot-core/shared/months';
import { amountToInteger } from 'loot-core/shared/util';
import { type CategoryEntity } from 'loot-core/types/models';

import { BudgetMenu } from './BudgetMenu';
import { EnvelopeSheetCell } from './EnvelopeBudgetComponents';

import {
  makeAmountGrey,
  makeBalanceAmountStyle,
} from '@desktop-client/components/budget/util';
import { CellValueText } from '@desktop-client/components/spreadsheet/CellValue';
import { Field } from '@desktop-client/components/table';
import { useContextMenu } from '@desktop-client/hooks/useContextMenu';
import { useCurrencySpecificAmount } from '@desktop-client/hooks/useCurrencySpecificAmount';
import { useCurrencySpecificBudget } from '@desktop-client/hooks/useCurrencySpecificBudget';
import { useMultiCurrencyFormat } from '@desktop-client/hooks/useMultiCurrencyFormat';
import { useUndo } from '@desktop-client/hooks/useUndo';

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

export const CurrencySpecificEnvelopeExpenseCategoryMonth =
  memo<CurrencySpecificEnvelopeExpenseCategoryMonthProps>(
    ({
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

      // Get currency-specific amounts
      const currencySpecificSpent = useCurrencySpecificAmount(
        originalCategory.id,
        currency,
      );
      const currencySpecificBudget = useCurrencySpecificBudget(
        originalCategory.id,
        currency,
      );

      // Calculate currency-specific balance: budget + spent (spent is negative)
      const currencySpecificBalance =
        currencySpecificBudget + currencySpecificSpent;

      // Get currency-specific budget amount
      // Ensure currency-specific fields are created for this category
      useEffect(() => {
        const ensureFields = async () => {
          if (originalCategory && currency) {
            await send('budget/ensure-currency-specific-fields', {
              month,
              categoryId: originalCategory.id,
              currency,
            });
          }
        };
        ensureFields();
      }, [month, originalCategory, currency]);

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
                        message: t('Budget set to last month budget.'),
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
              onExpose={() => {
                onEdit(category.id, month);
              }}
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
                binding: {
                  // Use currency-specific budget field name
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  name: `budget-by-currency-${currency}-${originalCategory.id}` as any,
                },
                type: 'financial',
                getValueStyle: makeAmountGrey,
                formatExpr: (expr: string | number) => {
                  // Format using currency-specific formatting
                  const numValue =
                    typeof expr === 'string' ? parseFloat(expr) || 0 : expr;
                  return formatFromIntegerAmount(numValue, currency, {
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
                placeholder: formatFromIntegerAmount(0, currency, {
                  showSymbol: true,
                }),
                style: {
                  backgroundColor: theme.tableBackground,
                },
              }}
              onSave={amount => {
                // Save to budget table with currency column
                onBudgetAction(month, 'budget-amount-currency', {
                  category: originalCategory.id, // Use original category ID
                  currency,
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
              <CellValueText
                name="spent"
                value={currencySpecificSpent}
                type="financial"
                formatter={value => formatFromIntegerAmount(value, currency)}
                className={css({
                  cursor: 'pointer',
                  ':hover': { textDecoration: 'underline' },
                  ...makeAmountGrey(currencySpecificSpent),
                })}
              />
            </View>
          </Field>

          {/* Balance Column */}
          <Field
            ref={balanceMenuTriggerRef}
            name="balance"
            width="flex"
            style={{
              paddingRight: styles.monthRightPadding,
              textAlign: 'right',
            }}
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
              <CellValueText
                name="balance"
                value={currencySpecificBalance}
                type="financial"
                formatter={value => formatFromIntegerAmount(value, currency)}
                className={css({
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  textAlign: 'right',
                  cursor: 'pointer',
                  ':hover': { textDecoration: 'underline' },
                  ...makeBalanceAmountStyle(
                    currencySpecificBalance,
                    null, // No goal for currency-specific balance
                    currencySpecificBalance,
                  ),
                })}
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
    },
  );

CurrencySpecificEnvelopeExpenseCategoryMonth.displayName =
  'CurrencySpecificEnvelopeExpenseCategoryMonth';
