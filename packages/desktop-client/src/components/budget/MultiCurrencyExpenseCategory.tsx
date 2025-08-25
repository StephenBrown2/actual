import React, { type ComponentProps } from 'react';

import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';

import {
  type CategoryEntity,
  type CategoryGroupEntity,
} from 'loot-core/types/models';

import { CurrencySpecificEnvelopeExpenseCategoryMonth } from './envelope/CurrencySpecificEnvelopeExpenseCategoryMonth';
import { RenderMonths } from './RenderMonths';
import { SidebarCategory } from './SidebarCategory';

import {
  useDraggable,
  useDroppable,
  DropHighlight,
  type OnDragChangeCallback,
  type OnDropCallback,
} from '@desktop-client/components/sort';
import { Row } from '@desktop-client/components/table';
import { useDragRef } from '@desktop-client/hooks/useDragRef';
import { useMultiCurrency } from '@desktop-client/hooks/useMultiCurrency';
import { useOnBudgetCurrencies } from '@desktop-client/hooks/useOnBudgetCurrencies';
import { useSyncedPref } from '@desktop-client/hooks/useSyncedPref';

type MultiCurrencyExpenseCategoryProps = {
  category: CategoryEntity;
  categoryGroup?: CategoryGroupEntity;
  isLast?: boolean;
  editingCell: { id: CategoryEntity['id']; cell: string } | null;
  dragState: {
    item: CategoryEntity;
    preview?: boolean;
  } | null;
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
  onToggleMultiCurrency?: (categoryId: string) => void;
};

export function MultiCurrencyExpenseCategory({
  category,
  categoryGroup,
  isLast,
  editingCell,
  dragState,
  MonthComponent,
  currentMonth: _currentMonth, // Renamed to indicate it's not used
  onEditName,
  onEditMonth,
  onSave,
  onDelete,
  onDragChange,
  onBudgetAction,
  onReorder,
  onShowActivity,
  onToggleMultiCurrency,
}: MultiCurrencyExpenseCategoryProps) {
  const { isMultiCurrencyEnabled } = useMultiCurrency();
  const { currencies, isLoading, error } = useOnBudgetCurrencies();
  const [_budgetType = 'envelope'] = useSyncedPref('budgetType');

  console.log('MultiCurrencyExpenseCategory - Currency data:', {
    isMultiCurrencyEnabled,
    currencies,
    isLoading,
    error,
    shouldShowMultiCurrency: currencies && currencies.length > 1,
  });

  // For fallback to regular single-currency display
  let dragging = dragState && dragState.item === category;

  if (dragState && dragState.item.id === category.group) {
    dragging = true;
  }

  const { dragRef } = useDraggable({
    type: 'category',
    onDragChange,
    item: category,
    canDrag: editingCell === null,
  });
  const handleDragRef = useDragRef(dragRef);

  const { dropRef, dropPos } = useDroppable({
    types: 'category',
    id: category.id,
    onDrop: onReorder,
  });

  // If no currencies found, show regular row
  if (isLoading || error || currencies.length <= 1) {
    return (
      <Row
        innerRef={dropRef}
        collapsed={true}
        style={{
          backgroundColor: theme.tableBackground,
          opacity: category.hidden || categoryGroup?.hidden ? 0.5 : undefined,
        }}
      >
        {dropPos && <DropHighlight pos={dropPos} offset={{ top: 1 }} />}

        <View style={{ flex: 1, flexDirection: 'row' }}>
          <SidebarCategory
            innerRef={handleDragRef}
            category={category}
            categoryGroup={categoryGroup}
            dragPreview={Boolean(dragging && dragState?.preview)}
            dragging={Boolean(dragging && !dragState?.preview)}
            editing={Boolean(
              editingCell &&
                editingCell.cell === 'name' &&
                editingCell.id === category.id,
            )}
            onEditName={onEditName}
            onSave={onSave}
            onDelete={onDelete}
            onToggleMultiCurrency={onToggleMultiCurrency}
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
              onBudgetAction,
              onShowActivity,
            }}
          />
        </View>
      </Row>
    );
  }

  // Multi-currency mode: render total row first, then currency-specific rows
  console.log(
    'MultiCurrencyExpenseCategory: Rendering currencies:',
    currencies,
  );

  return (
    <>
      <TotalRow
        key={`${category.id}-total`}
        category={category}
        categoryGroup={categoryGroup}
        isLast={false} // Not the last since currency rows follow
        editingCell={editingCell}
        dragState={dragState}
        MonthComponent={MonthComponent}
        onEditName={onEditName}
        _onEditMonth={onEditMonth!}
        onSave={onSave}
        onDelete={onDelete}
        onDragChange={onDragChange}
        onReorder={onReorder}
        onShowActivity={onShowActivity}
        _onBudgetAction={onBudgetAction}
      />
      {currencies.map((currency, index) => (
        <CurrencySpecificRowWrapper
          key={`${category.id}-${currency}`}
          category={category}
          categoryGroup={categoryGroup}
          currency={currency}
          _index={index}
          isLast={index === currencies.length - 1 && !!isLast} // Last currency row is the true last
          editingCell={editingCell}
          dragState={dragState}
          _MonthComponent={MonthComponent}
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
  categoryGroup,
  currency,
  _index,
  isLast,
  editingCell,
  dragState,
  _MonthComponent,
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
  categoryGroup?: CategoryGroupEntity;
  currency: string;
  _index: number;
  isLast: boolean;
  editingCell: { id: CategoryEntity['id']; cell: string } | null;
  dragState: {
    item: CategoryEntity;
    preview?: boolean;
  } | null;
  _MonthComponent: ComponentProps<typeof RenderMonths>['component'];
  onEditName: (id: CategoryEntity['id']) => void;
  onEditMonth: (id: CategoryEntity['id'], month: string) => void;
  onSave: (category: CategoryEntity) => void;
  onDelete: (id: CategoryEntity['id']) => Promise<void>;
  onDragChange: OnDragChangeCallback<CategoryEntity>;
  onReorder: OnDropCallback;
  onShowActivity: (id: CategoryEntity['id'], month: string) => void;
  onBudgetAction: (month: string, action: string, arg: unknown) => void;
}) {
  // For now, show all currency rows - we can add filtering logic later
  return (
    <CurrencySpecificRow
      category={category}
      categoryGroup={categoryGroup}
      currency={currency}
      _index={_index}
      isLast={isLast}
      editingCell={editingCell}
      dragState={dragState}
      _MonthComponent={_MonthComponent}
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
  categoryGroup,
  currency,
  _index,
  isLast,
  editingCell,
  dragState,
  _MonthComponent,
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
  categoryGroup?: CategoryGroupEntity;
  currency: string;
  _index: number;
  isLast: boolean;
  editingCell: { id: CategoryEntity['id']; cell: string } | null;
  dragState: {
    item: CategoryEntity;
    preview?: boolean;
  } | null;
  _MonthComponent: ComponentProps<typeof RenderMonths>['component'];
  onEditName: (id: CategoryEntity['id']) => void;
  onEditMonth: (id: CategoryEntity['id'], month: string) => void;
  onSave: (category: CategoryEntity) => void;
  onDelete: (id: CategoryEntity['id']) => Promise<void>;
  onDragChange: OnDragChangeCallback<CategoryEntity>;
  onReorder: OnDropCallback;
  onShowActivity: (id: CategoryEntity['id'], month: string) => void;
  onBudgetAction: (month: string, action: string, arg: unknown) => void;
}) {
  const [budgetType = 'envelope'] = useSyncedPref('budgetType');

  const categoryForCurrency = {
    ...category,
    id: `${category.id}-${currency}`, // Create unique ID for each currency row
  };

  let dragging = dragState && dragState.item === categoryForCurrency;

  if (dragState && dragState.item.id === category.group) {
    dragging = true;
  }

  const { dragRef: currencyDragRef } = useDraggable({
    type: 'category',
    onDragChange,
    item: categoryForCurrency,
    canDrag: editingCell === null,
  });
  const handleCurrencyDragRef = useDragRef(currencyDragRef);

  const { dropRef: currencyDropRef, dropPos: currencyDropPos } = useDroppable({
    types: 'category',
    id: categoryForCurrency.id,
    onDrop: onReorder,
  });

  // Use our currency-specific component for envelope budget
  return (
    <Row
      innerRef={currencyDropRef}
      collapsed={true}
      style={{
        backgroundColor: theme.tableBackground,
        opacity: category.hidden || categoryGroup?.hidden ? 0.5 : undefined,
      }}
    >
      {currencyDropPos && (
        <DropHighlight pos={currencyDropPos} offset={{ top: 1 }} />
      )}

      <View style={{ flex: 1, flexDirection: 'row' }}>
        <SidebarCategory
          innerRef={handleCurrencyDragRef}
          category={category}
          categoryGroup={categoryGroup}
          dragPreview={Boolean(dragging && dragState?.preview)}
          dragging={Boolean(dragging && !dragState?.preview)}
          isLast={isLast}
          editing={Boolean(
            editingCell &&
              editingCell.cell === 'name' &&
              editingCell.id === category.id,
          )} // Allow editing currency-specific rows
          onEditName={onEditName}
          onSave={onSave}
          onDelete={onDelete}
          currencyLabel={currency} // Add currency label to distinguish rows
        />

        {budgetType === 'envelope' ? (
          <RenderMonths
            component={({
              month,
              editing,
            }: {
              month: string;
              editing: boolean;
            }) => {
              return (
                <CurrencySpecificEnvelopeExpenseCategoryMonth
                  category={categoryForCurrency} // Use the currency-specific category with unique ID
                  originalCategory={category} // Pass the original category for spreadsheet bindings
                  month={month}
                  currency={currency}
                  editing={
                    editing &&
                    Boolean(
                      editingCell &&
                        editingCell.id === categoryForCurrency.id &&
                        editingCell.cell === 'budget',
                    )
                  } // Allow editing currency rows
                  onEdit={(id, monthParam) => {
                    if (id && monthParam) {
                      // For currency-specific rows, call the parent's onEditMonth
                      // The parent should set editingCell to { id, cell: 'budget' }
                      onEditMonth(id, monthParam);
                    }
                  }}
                  onBudgetAction={onBudgetAction}
                  onShowActivity={onShowActivity}
                  budgetType="envelope"
                />
              );
            }}
            editingMonth={
              editingCell && editingCell.id === categoryForCurrency.id
                ? editingCell.cell
                : undefined
            }
            args={{}}
          />
        ) : (
          <RenderMonths
            component={_MonthComponent}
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
        )}
      </View>
    </Row>
  );
}

// Total row that shows aggregated amounts across all currencies
function TotalRow({
  category,
  categoryGroup,
  isLast,
  editingCell,
  dragState,
  MonthComponent,
  onEditName,
  _onEditMonth,
  onSave,
  onDelete,
  onDragChange,
  onReorder,
  onShowActivity,
  _onBudgetAction,
}: {
  category: CategoryEntity;
  categoryGroup?: CategoryGroupEntity;
  isLast: boolean;
  editingCell: { id: CategoryEntity['id']; cell: string } | null;
  dragState: {
    item: CategoryEntity;
    preview?: boolean;
  } | null;
  MonthComponent: ComponentProps<typeof RenderMonths>['component'];
  onEditName: (id: CategoryEntity['id']) => void;
  _onEditMonth: (id: CategoryEntity['id'], month: string) => void;
  onSave: (category: CategoryEntity) => void;
  onDelete: (id: CategoryEntity['id']) => Promise<void>;
  onDragChange: OnDragChangeCallback<CategoryEntity>;
  onReorder: OnDropCallback;
  onShowActivity: (id: CategoryEntity['id'], month: string) => void;
  _onBudgetAction: (month: string, action: string, arg: unknown) => void;
}) {
  let dragging = dragState && dragState.item === category;

  if (dragState && dragState.item.id === category.group) {
    dragging = true;
  }

  const { dragRef } = useDraggable({
    type: 'category',
    onDragChange,
    item: category,
    canDrag: editingCell === null,
  });
  const handleTotalDragRef = useDragRef(dragRef);

  const { dropRef: totalDropRef, dropPos: totalDropPos } = useDroppable({
    types: 'category',
    id: category.id,
    onDrop: onReorder,
  });

  // Create a component that shows the total amounts (read-only)
  // For now, use the original MonthComponent as a placeholder
  return (
    <Row
      innerRef={totalDropRef}
      collapsed={true}
      style={{
        backgroundColor: theme.tableBackground,
        opacity: category.hidden || categoryGroup?.hidden ? 0.33 : undefined,
      }}
    >
      {totalDropPos && <DropHighlight pos={totalDropPos} offset={{ top: 1 }} />}

      <View style={{ flex: 1, flexDirection: 'row' }}>
        <SidebarCategory
          innerRef={handleTotalDragRef}
          category={category}
          categoryGroup={categoryGroup}
          dragPreview={Boolean(dragging && dragState?.preview)}
          dragging={Boolean(dragging && !dragState?.preview)}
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
          component={MonthComponent}
          editingMonth={undefined} // Never allow editing the Total row
          args={{
            category,
            onEdit: () => {}, // No-op function to prevent editing
            isLast,
            onShowActivity,
            onBudgetAction: () => {}, // No-op function to prevent budget actions
          }}
        />
      </View>
    </Row>
  );
}
