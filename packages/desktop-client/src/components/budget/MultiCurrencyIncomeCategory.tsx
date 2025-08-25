import React, {
  type ComponentProps,
  type ComponentType,
  useCallback,
  useRef,
  useState,
} from 'react';

import { styles } from '@actual-app/components/styles';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';

import * as monthUtils from 'loot-core/shared/months';
import { type CategoryEntity } from 'loot-core/types/models';

import { RenderMonths } from './RenderMonths';
import { SidebarCategory } from './SidebarCategory';

import {
  useDraggable,
  useDroppable,
  DropHighlight,
  type OnDragChangeCallback,
  type OnDropCallback,
} from '@desktop-client/components/sort';
import { CellValueText } from '@desktop-client/components/spreadsheet/CellValue';
import { Row, Field } from '@desktop-client/components/table';
import { useCategoryIncomeTotal } from '@desktop-client/hooks/useCategoryIncomeTotal';
import { useCurrencySpecificAmount } from '@desktop-client/hooks/useCurrencySpecificAmount';
import { useDragRef } from '@desktop-client/hooks/useDragRef';
import { useMultiCurrency } from '@desktop-client/hooks/useMultiCurrency';
import { useMultiCurrencyFormat } from '@desktop-client/hooks/useMultiCurrencyFormat';
import { useNavigate } from '@desktop-client/hooks/useNavigate';
import { useSyncedPref } from '@desktop-client/hooks/useSyncedPref';
import { useUsedCurrencies } from '@desktop-client/hooks/useUsedCurrencies';

type MultiCurrencyIncomeCategoryProps = {
  category: CategoryEntity;
  isLast?: boolean;
  editingCell: { id: CategoryEntity['id']; cell: string } | null;
  MonthComponent: ComponentProps<typeof RenderMonths>['component'];
  currentMonth: string;
  onEditName: ComponentProps<typeof SidebarCategory>['onEditName'];
  onEditMonth?: (id: CategoryEntity['id'], month: string) => void;
  onSave: ComponentProps<typeof SidebarCategory>['onSave'];
  onDelete: ComponentProps<typeof SidebarCategory>['onDelete'];
  onDragChange: OnDragChangeCallback<CategoryEntity>;
  onBudgetAction: (month: string, action: string, arg: unknown) => void;
  onReorder: OnDropCallback;
  onShowActivity: (id: CategoryEntity['id'], month: string) => void;
};

export function MultiCurrencyIncomeCategory({
  category,
  isLast,
  editingCell,
  MonthComponent,
  currentMonth,
  onEditName,
  onEditMonth,
  onSave,
  onDelete,
  onDragChange,
  onBudgetAction,
  onReorder,
  onShowActivity,
}: MultiCurrencyIncomeCategoryProps) {
  console.log('MultiCurrencyIncomeCategory - Initial state:', {
    categoryName: category?.name,
    currentMonth,
    MonthComponent: MonthComponent?.name || 'Unknown',
  });

  const { isMultiCurrencyEnabled } = useMultiCurrency();
  const { currencies, isLoading, error } = useUsedCurrencies(currentMonth);

  console.log('MultiCurrencyIncomeCategory - Currency data:', {
    isMultiCurrencyEnabled,
    currentMonth,
    currencies,
    isLoading,
    error,
    shouldShowMultiCurrency: currencies && currencies.length > 1,
  });

  // For fallback to regular single-currency display
  const { dragRef } = useDraggable({
    type: 'income-category',
    onDragChange,
    item: category,
    canDrag: editingCell === null,
  });
  const handleDragRef = useDragRef(dragRef);

  const { dropRef, dropPos } = useDroppable({
    types: 'income-category',
    id: category.id,
    onDrop: onReorder,
  });

  // If multi-currency is not enabled or no currencies found, show regular row
  if (!isMultiCurrencyEnabled || currencies.length <= 1) {
    return (
      <Row
        innerRef={dropRef}
        collapsed={true}
        style={{
          opacity: category.hidden ? 0.5 : undefined,
        }}
      >
        {dropPos && <DropHighlight pos={dropPos} offset={{ top: 1 }} />}
        <SidebarCategory
          innerRef={handleDragRef}
          category={category}
          isLast={isLast}
          editing={
            !!(
              editingCell &&
              editingCell.cell === 'name' &&
              editingCell.id === category.id
            )
          }
          onEditName={onEditName}
          onSave={onSave}
          onDelete={onDelete}
        />
        <RenderMonths
          component={MonthComponent}
          editingMonth={
            editingCell && editingCell.id === category.id && editingCell.cell
              ? editingCell.cell
              : undefined
          }
          args={{
            category,
            onEdit: onEditMonth,
            isLast,
            onShowActivity,
            onBudgetAction,
          }}
        />
      </Row>
    );
  }

  // Multi-currency mode: render total row first, then currency-specific rows

  return (
    <>
      <TotalRow
        key={`${category.id}-total`}
        category={category}
        currentMonth={currentMonth}
        isLast={false} // Not the last since currency rows follow
        editingCell={editingCell}
        MonthComponent={MonthComponent}
        onEditName={onEditName}
        onEditMonth={onEditMonth!}
        onSave={onSave}
        onDelete={onDelete}
        onDragChange={onDragChange}
        onReorder={onReorder}
        onShowActivity={onShowActivity}
        onBudgetAction={onBudgetAction}
      />
      {currencies.map((currency, index) => (
        <CurrencySpecificRowWrapper
          key={`${category.id}-${currency}`}
          category={category}
          currency={currency}
          index={index}
          isLast={index === currencies.length - 1 && !!isLast} // Last currency row is the true last
          editingCell={editingCell}
          MonthComponent={MonthComponent}
          onEditName={onEditName}
          onEditMonth={onEditMonth!}
          onSave={onSave}
          onDelete={onDelete}
          onDragChange={onDragChange}
          onReorder={onReorder}
          onShowActivity={onShowActivity}
          onBudgetAction={onBudgetAction}
        />
      ))}
    </>
  );
}

// Wrapper component that handles the zero-value filtering
function CurrencySpecificRowWrapper({
  category,
  currency,
  index,
  isLast,
  editingCell,
  MonthComponent,
  onEditName,
  onEditMonth,
  onSave,
  onDelete,
  onDragChange,
  onReorder,
  onShowActivity,
  onBudgetAction,
}: {
  category: CategoryEntity;
  currency: string;
  index: number;
  isLast: boolean;
  editingCell: { id: CategoryEntity['id']; cell: string } | null;
  MonthComponent: ComponentType<{ month: string; editing: boolean }>;
  onEditName: (id: CategoryEntity['id']) => void;
  onEditMonth: (id: CategoryEntity['id'], month: string) => void;
  onSave: (category: CategoryEntity) => void;
  onDelete: (id: CategoryEntity['id']) => Promise<void>;
  onDragChange: OnDragChangeCallback<CategoryEntity>;
  onReorder: OnDropCallback;
  onShowActivity: (id: CategoryEntity['id'], month: string) => void;
  onBudgetAction: (month: string, action: string, arg: unknown) => void;
}) {
  // Check if this currency has any income for this category
  const currencyIncome = useCurrencySpecificAmount(category.id, currency);

  // If no income, don't render anything
  if (currencyIncome === 0) {
    return null;
  }

  // Otherwise, render the actual row component
  return (
    <CurrencySpecificRow
      category={category}
      currency={currency}
      index={index}
      isLast={isLast}
      editingCell={editingCell}
      MonthComponent={MonthComponent}
      onEditName={onEditName}
      onEditMonth={onEditMonth}
      onSave={onSave}
      onDelete={onDelete}
      onDragChange={onDragChange}
      onReorder={onReorder}
      onShowActivity={onShowActivity}
      onBudgetAction={onBudgetAction}
    />
  );
}

// Separate component for each currency row to avoid hooks in loops
function CurrencySpecificRow({
  category,
  currency,
  index,
  isLast,
  editingCell,
  MonthComponent,
  onEditName,
  onEditMonth,
  onSave,
  onDelete,
  onDragChange,
  onReorder,
  onShowActivity,
  onBudgetAction,
}: {
  category: CategoryEntity;
  currency: string;
  index: number;
  isLast: boolean;
  editingCell: { id: CategoryEntity['id']; cell: string } | null;
  MonthComponent: ComponentType<{ month: string; editing: boolean }>;
  onEditName: (id: CategoryEntity['id']) => void;
  onEditMonth: (id: CategoryEntity['id'], month: string) => void;
  onSave: (category: CategoryEntity) => void;
  onDelete: (id: CategoryEntity['id']) => Promise<void>;
  onDragChange: OnDragChangeCallback<CategoryEntity>;
  onReorder: OnDropCallback;
  onShowActivity: (id: CategoryEntity['id'], month: string) => void;
  onBudgetAction: (month: string, action: string, arg: unknown) => void;
}) {
  // Acknowledge unused parameters
  void index;
  void MonthComponent;

  const categoryForCurrency = {
    ...category,
    id: `${category.id}-${currency}`, // Create unique ID for each currency row
  };

  const { dragRef: currencyDragRef } = useDraggable({
    type: 'income-category',
    onDragChange,
    item: categoryForCurrency,
    canDrag: editingCell === null,
  });
  const handleCurrencyDragRef = useDragRef(currencyDragRef);

  const { dropRef: currencyDropRef, dropPos: currencyDropPos } = useDroppable({
    types: 'income-category',
    id: categoryForCurrency.id,
    onDrop: onReorder,
  });

  // Create a simplified MonthComponent that only shows transactions (no menu popup)
  const CurrencyAwareMonthComponent = useCallback(
    (props: { month: string; editing: boolean; [key: string]: unknown }) => {
      console.log(
        'CurrencyAwareMonthComponent - Simplified view for currency:',
        currency,
      );

      // Create a simplified component that only handles clicking to show activity
      const { month, editing, category, isLast, onShowActivity, ...rest } =
        props as {
          month: string;
          editing: boolean;
          category: CategoryEntity;
          isLast: boolean;
          onShowActivity: (id: string, month: string) => void;
          [key: string]: unknown;
        };
      return (
        <SimpleCurrencyIncomeCategoryMonth
          category={category}
          isLast={isLast}
          month={month}
          currency={currency}
          onShowActivity={onShowActivity}
          {...rest}
        />
      );
    },
    [currency],
  );

  return (
    <Row
      innerRef={currencyDropRef}
      collapsed={true}
      style={{
        opacity: category.hidden ? 0.5 : undefined,
      }}
    >
      {currencyDropPos && (
        <DropHighlight pos={currencyDropPos} offset={{ top: 1 }} />
      )}
      <SidebarCategory
        innerRef={handleCurrencyDragRef}
        category={category}
        isLast={isLast}
        editing={false} // Never allow editing currency-specific rows
        onEditName={onEditName}
        onSave={onSave}
        onDelete={onDelete}
        currencyLabel={currency} // Add currency label to distinguish rows
      />
      <RenderMonths
        component={CurrencyAwareMonthComponent}
        editingMonth={undefined} // Never allow editing currency-specific rows
        args={{
          category,
          onEdit: onEditMonth,
          isLast,
          onShowActivity,
          onBudgetAction,
          currency, // Pass currency to the month component
        }}
      />
    </Row>
  );
}

// Total row component that shows the sum of all currencies converted to base currency
function TotalRow({
  category,
  currentMonth,
  isLast,
  editingCell,
  MonthComponent,
  onEditName,
  onEditMonth,
  onSave,
  onDelete,
  onDragChange,
  onReorder,
  onShowActivity,
  onBudgetAction,
}: {
  category: CategoryEntity;
  currentMonth: string;
  isLast: boolean;
  editingCell: { id: CategoryEntity['id']; cell: string } | null;
  MonthComponent: ComponentType<{ month: string; editing: boolean }>;
  onEditName: (id: CategoryEntity['id']) => void;
  onEditMonth: (id: CategoryEntity['id'], month: string) => void;
  onSave: (category: CategoryEntity) => void;
  onDelete: (id: CategoryEntity['id']) => Promise<void>;
  onDragChange: OnDragChangeCallback<CategoryEntity>;
  onReorder: OnDropCallback;
  onShowActivity: (id: CategoryEntity['id'], month: string) => void;
  onBudgetAction: (month: string, action: string, arg: unknown) => void;
}) {
  // Acknowledge unused parameter
  void MonthComponent;

  const {
    total: totalResult,
    isLoading,
    error,
  } = useCategoryIncomeTotal(currentMonth, category.id);

  // Extract the actual amount from the result
  const totalAmount = totalResult?.amount || 0;

  const categoryForTotal = {
    ...category,
    id: `${category.id}-total`, // Create unique ID for total row
  };

  const { dragRef: totalDragRef } = useDraggable({
    type: 'income-category',
    onDragChange,
    item: categoryForTotal,
    canDrag: editingCell === null,
  });
  const handleTotalDragRef = useDragRef(totalDragRef);

  const { dropRef: totalDropRef, dropPos: totalDropPos } = useDroppable({
    types: 'income-category',
    id: categoryForTotal.id,
    onDrop: onReorder,
  });

  // Use a custom component for the total row that shows the converted total
  const TotalMonthComponent = useCallback(
    (props: { month: string; editing: boolean; [key: string]: unknown }) => {
      const {
        month,
        editing,
        category,
        isLast,
        onShowActivity,
        onBudgetAction,
        ...rest
      } = props as {
        month: string;
        editing: boolean;
        category: CategoryEntity;
        isLast: boolean;
        onShowActivity: (id: string, month: string) => void;
        onBudgetAction: (month: string, action: string, arg: unknown) => void;
        [key: string]: unknown;
      };
      return (
        <TotalIncomeCategoryMonth
          month={month}
          category={category}
          isLast={isLast}
          total={totalAmount}
          isLoading={isLoading}
          error={error}
          onShowActivity={onShowActivity}
          onBudgetAction={onBudgetAction}
          {...rest}
        />
      );
    },
    [totalAmount, isLoading, error],
  );

  return (
    <Row
      innerRef={totalDropRef}
      collapsed={true}
      style={{
        opacity: category.hidden ? 0.5 : undefined,
      }}
    >
      {totalDropPos && <DropHighlight pos={totalDropPos} offset={{ top: 1 }} />}
      <SidebarCategory
        innerRef={handleTotalDragRef}
        category={category}
        isLast={isLast}
        editing={
          !!(
            editingCell &&
            editingCell.cell === 'name' &&
            editingCell.id === category.id
          )
        }
        onEditName={onEditName}
        onSave={onSave}
        onDelete={onDelete}
        currencyLabel="Total" // Add "Total" label to distinguish row
      />
      <RenderMonths
        component={TotalMonthComponent}
        editingMonth={
          editingCell && editingCell.id === category.id && editingCell.cell
            ? editingCell.cell
            : undefined
        }
        args={{
          category,
          onEdit: onEditMonth,
          isLast,
          onShowActivity,
          onBudgetAction,
        }}
      />
    </Row>
  );
}

// Simplified component for currency-specific rows that only shows click-to-view transactions
function SimpleCurrencyIncomeCategoryMonth({
  category,
  isLast,
  month,
  currency,
  onShowActivity,
}: {
  category: CategoryEntity;
  isLast: boolean;
  month: string;
  currency: string;
  onShowActivity: (id: CategoryEntity['id'], month: string) => void;
}) {
  // Acknowledge unused parameter
  void onShowActivity;

  const { formatFromIntegerAmount } = useMultiCurrencyFormat();
  const navigate = useNavigate();

  // Get the actual currency-specific amount from the spreadsheet system
  const income = useCurrencySpecificAmount(category.id, currency);

  console.log('SimpleCurrencyIncomeCategoryMonth - Values:', {
    categoryId: category.id,
    currency,
    income,
    month,
  });

  // Format the amount in the specific currency
  const formatAmount = (value: number) => {
    const formatted = formatFromIntegerAmount(value, currency);
    console.log('SimpleCurrencyIncomeCategoryMonth - Formatting amount:', {
      integerValue: value,
      currency,
      formatted,
    });
    return formatted;
  };

  // Create a currency-aware activity handler
  const handleShowCurrencyActivity = () => {
    // Navigate to accounts with filter conditions for category, date, and account currency
    const filterConditions = [
      { field: 'category', op: 'is', value: category.id, type: 'id' },
      {
        field: 'date',
        op: 'is',
        value: month,
        options: { month: true },
        type: 'date',
      },
      // Filter by account currency
      { field: 'account.currency', op: 'is', value: currency, type: 'string' },
    ];

    navigate('/accounts', {
      state: {
        goBack: true,
        filterConditions,
        categoryId: category.id,
      },
    });
  };

  // Simple display - just the amount with click to view transactions
  return (
    <View style={{ flex: 1 }}>
      <Field
        name="received"
        width="flex"
        truncate={false}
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
            paddingRight: styles.monthRightPadding,
          }}
          onClick={handleShowCurrencyActivity} // Use currency-aware handler
        >
          <CellValueText
            name="currency-received"
            value={income}
            formatter={formatAmount}
            type="financial"
            style={{
              color: '#6b7280', // Gray color for currency-specific amounts
              cursor: 'pointer',
            }}
          />
        </View>
      </Field>
    </View>
  );
}

// Total row component that shows the converted total with full menu functionality
function TotalIncomeCategoryMonth({
  category,
  isLast,
  month,
  total,
  isLoading,
  error,
  onShowActivity,
  onBudgetAction,
}: {
  category: CategoryEntity;
  isLast: boolean;
  month: string;
  total: number;
  isLoading: boolean;
  error: string;
  onShowActivity: (id: CategoryEntity['id'], month: string) => void;
  onBudgetAction: (month: string, action: string, arg: unknown) => void;
}) {
  // Acknowledge unused parameter
  void onBudgetAction;

  const { formatFromIntegerAmount } = useMultiCurrencyFormat();
  const [baseCurrency] = useSyncedPref('baseCurrency');

  console.log('TotalIncomeCategoryMonth - Values:', {
    categoryId: category.id,
    total,
    isLoading,
    error,
    month,
    baseCurrency,
  });

  // For the total row, we want full functionality like the original income component
  // but we display the converted total amount instead of the raw spreadsheet value

  // Import the original income components based on budget type
  // For now, let's create a simplified version that shows the total with menu
  const incomeMenuTriggerRef = useRef(null);

  // Use context menu functionality (simplified for now)
  const [_menuOpen, setMenuOpen] = useState(false);

  const formatAmount = (value: number) => {
    // Handle NaN, null, undefined, and other invalid values
    const safeValue = typeof value === 'number' && !isNaN(value) ? value : 0;

    // Format in the default currency since this is the converted total
    const formatted = formatFromIntegerAmount(safeValue, baseCurrency || 'USD');
    console.log('TotalIncomeCategoryMonth - Formatting total:', {
      originalValue: value,
      safeValue,
      baseCurrency,
      formatted,
    });
    return formatted;
  };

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
            paddingRight: styles.monthRightPadding,
          }}
        >
          <span
            onClick={() => {
              // Call onShowActivity to show filtered transactions for this category
              onShowActivity(category.id, month);
            }}
            onContextMenu={e => {
              e.preventDefault();
              setMenuOpen(true);
            }}
            style={{ cursor: 'pointer' }}
          >
            <CellValueText
              name="total-received"
              value={
                isLoading
                  ? 0
                  : typeof total === 'number' && !isNaN(total)
                    ? total
                    : 0
              }
              formatter={formatAmount}
              type="financial"
              style={{
                fontWeight:
                  typeof total === 'number' && !isNaN(total) && total !== 0
                    ? 600
                    : 400,
                cursor: 'pointer',
              }}
            />
          </span>
          {/* TODO: Add proper menu popup here when menuOpen is true */}
        </View>
      </Field>
    </View>
  );
}
