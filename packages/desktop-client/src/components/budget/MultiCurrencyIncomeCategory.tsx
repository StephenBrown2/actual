import React, { useMemo, type ComponentProps } from 'react';

import { type CategoryEntity } from 'loot-core/types/models';
import * as monthUtils from 'loot-core/shared/months';

import { SidebarCategory } from './SidebarCategory';
import { RenderMonths } from './RenderMonths';
import { CurrencySpecificEnvelopeIncomeCategoryMonth } from './envelope/CurrencySpecificEnvelopeIncomeCategoryMonth';
import { CurrencySpecificTrackingIncomeCategoryMonth } from './tracking/CurrencySpecificTrackingIncomeCategoryMonth';

import {
  useDraggable,
  useDroppable,
  DropHighlight,
  type OnDragChangeCallback,
  type OnDropCallback,
} from '@desktop-client/components/sort';
import { Row } from '@desktop-client/components/table';
import { View } from '@actual-app/components/view';
import { Field } from '@desktop-client/components/table';
import { CellValueText } from '@desktop-client/components/spreadsheet/CellValue';
import { useDragRef } from '@desktop-client/hooks/useDragRef';
import { useMultiCurrency } from '@desktop-client/hooks/useMultiCurrency';
import { useUsedCurrencies } from '@desktop-client/hooks/useUsedCurrencies';
import { useCategoryIncomeTotal } from '@desktop-client/hooks/useCategoryIncomeTotal';
import { useMultiCurrencyFormat } from '@desktop-client/hooks/useMultiCurrencyFormat';
import { useSheetValue } from '@desktop-client/hooks/useSheetValue';
import { send } from 'loot-core/platform/client/fetch';
import { styles } from '@actual-app/components/styles';
import { theme } from '@actual-app/components/theme';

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
    MonthComponent: MonthComponent?.name || 'Unknown'
  });

  const { isMultiCurrencyEnabled } = useMultiCurrency();
  const { currencies, isLoading, error } = useUsedCurrencies(currentMonth);

  console.log('MultiCurrencyIncomeCategory - Currency data:', {
    isMultiCurrencyEnabled,
    currentMonth,
    currencies,
    isLoading,
    error,
    shouldShowMultiCurrency: currencies && currencies.length > 1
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
        <DropHighlight pos={dropPos} offset={{ top: 1 }} />
        <SidebarCategory
          innerRef={handleDragRef}
          category={category}
          isLast={isLast}
          editing={
            editingCell &&
            editingCell.cell === 'name' &&
            editingCell.id === category.id
          }
          onEditName={onEditName}
          onSave={onSave}
          onDelete={onDelete}
        />
        <RenderMonths
          component={MonthComponent}
          editingMonth={
            editingCell && editingCell.id === category.id && editingCell.cell
          }
          args={{
            category: category,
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
  // Create individual components for each currency to avoid hooks in loops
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
        onEditMonth={onEditMonth}
        onSave={onSave}
        onDelete={onDelete}
        onDragChange={onDragChange}
        onReorder={onReorder}
        onShowActivity={onShowActivity}
        onBudgetAction={onBudgetAction}
      />
      {currencies.map((currency, index) => (
        <CurrencySpecificRow
          key={`${category.id}-${currency}`}
          category={category}
          currency={currency}
          index={index}
          isLast={index === currencies.length - 1 && isLast} // Last currency row is the true last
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
      ))}
    </>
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
  MonthComponent: any;
  onEditName: (id: CategoryEntity['id']) => void;
  onEditMonth: (id: CategoryEntity['id'], month: string) => void;
  onSave: (category: CategoryEntity) => void;
  onDelete: (id: CategoryEntity['id']) => Promise<void>;
  onDragChange: any;
  onReorder: any;
  onShowActivity: (id: CategoryEntity['id'], month: string) => void;
  onBudgetAction: any;
}) {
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

  // Create a MonthComponent that's currency-aware
  const CurrencyAwareMonthComponent = (props: any) => {
    // For now, let's assume envelope budget and see if we can detect tracking later
    // We'll try envelope first, then tracking if it fails
    console.log('CurrencyAwareMonthComponent - Using envelope components for currency:', currency);

    return (
      <CurrencySpecificEnvelopeIncomeCategoryMonth
        {...props}
        currency={currency}
      />
    );
  };

  return (
    <Row
      innerRef={currencyDropRef}
      collapsed={true}
      style={{
        opacity: category.hidden ? 0.5 : undefined,
      }}
    >
      <DropHighlight pos={currencyDropPos} offset={{ top: 1 }} />
      <SidebarCategory
        innerRef={handleCurrencyDragRef}
        category={category}
        isLast={isLast}
        editing={
          editingCell &&
          editingCell.cell === 'name' &&
          editingCell.id === category.id &&
          index === 0 // Only allow editing on the first currency row
        }
        onEditName={onEditName}
        onSave={onSave}
        onDelete={onDelete}
        currencyLabel={currency} // Add currency label to distinguish rows
      />
      <RenderMonths
        component={CurrencyAwareMonthComponent}
        editingMonth={
          editingCell &&
          editingCell.id === category.id &&
          typeof editingCell.cell === 'string' &&
          index === 0 // Only allow editing on the first currency row
            ? editingCell.cell
            : undefined
        }
        args={{
          category: category,
          onEdit: onEditMonth,
          isLast: isLast,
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
  MonthComponent: any;
  onEditName: (id: CategoryEntity['id']) => void;
  onEditMonth: (id: CategoryEntity['id'], month: string) => void;
  onSave: (category: CategoryEntity) => void;
  onDelete: (id: CategoryEntity['id']) => Promise<void>;
  onDragChange: any;
  onReorder: any;
  onShowActivity: (id: CategoryEntity['id'], month: string) => void;
  onBudgetAction: any;
}) {
  const { total, isLoading, error } = useCategoryIncomeTotal(currentMonth, category.id);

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

  // Create a MonthComponent that displays the total
  const TotalMonthComponent = (props: any) => {
    console.log('TotalMonthComponent - Displaying total for base currency');

    return (
      <TotalIncomeCategoryMonth
        {...props}
        total={total}
        isLoading={isLoading}
        error={error}
      />
    );
  };

  return (
    <Row
      innerRef={totalDropRef}
      collapsed={true}
      style={{
        opacity: category.hidden ? 0.5 : undefined,
      }}
    >
      <DropHighlight pos={totalDropPos} offset={{ top: 1 }} />
      <SidebarCategory
        innerRef={handleTotalDragRef}
        category={category}
        isLast={isLast}
        editing={false} // Never allow editing the total row
        onEditName={onEditName}
        onSave={onSave}
        onDelete={onDelete}
        currencyLabel="Total" // Add "Total" label to distinguish row
      />
      <RenderMonths
        component={TotalMonthComponent}
        editingMonth={undefined} // Never allow editing the total row
        args={{
          category: category,
          onEdit: onEditMonth,
          isLast: isLast,
          onShowActivity,
          onBudgetAction,
          total,
          isLoading,
          error,
        }}
      />
    </Row>
  );
}

// Component to display the total amount in base currency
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
  total: { amount: number; baseCurrency: string } | null;
  isLoading: boolean;
  error: string;
  onShowActivity: (id: CategoryEntity['id'], month: string) => void;
  onBudgetAction: any;
}) {
  const { formatFromIntegerAmount } = useMultiCurrencyFormat();

  console.log('TotalIncomeCategoryMonth - Values:', {
    categoryId: category.id,
    total,
    isLoading,
    error,
  });

  // Format the total amount
  const formatAmount = (value: number | null | undefined, currency: string) => {
    if (isLoading) return 'Loading...';
    if (error) return 'Error';
    if (value == null) return formatFromIntegerAmount(0, currency);

    const formatted = formatFromIntegerAmount(value, currency);
    console.log('TotalIncomeCategoryMonth - Formatting amount:', {
      integerValue: value,
      currency,
      formatted: formatted
    });
    return formatted;
  };

  // Match the structure of regular IncomeCategoryMonth - single field with single value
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
          onClick={() => onShowActivity(category.id, month)}
        >
          <CellValueText
            name="total-received"
            value={total?.amount || 0}
            formatter={(value: number) => formatAmount(value, total?.baseCurrency || 'USD')}
            type="financial"
            style={{
              fontWeight: 'bold',
              color: '#059669', // Green color for income totals
              cursor: 'pointer',
            }}
          />
        </View>
      </Field>
    </View>
  );
}
