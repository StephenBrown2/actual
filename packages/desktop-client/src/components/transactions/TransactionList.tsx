// @ts-strict-ignore
// TODO: remove strict
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { ErrorBoundary } from 'react-error-boundary';

import { theme } from '@actual-app/components/theme';
import { send } from '@actual-app/core/platform/client/connection';
import {
  addSplitTransaction,
  applyTransactionDiff,
  deleteTransaction,
  isPreviewId,
  makeEmptySplitSubtransactions,
  realizeTempTransactions,
  splitTransaction,
  updateTransaction,
} from '@actual-app/core/shared/transactions';
import type { Diff } from '@actual-app/core/shared/util';
import type {
  AccountEntity,
  CategoryEntity,
  PayeeEntity,
  RuleConditionEntity,
  ScheduleEntity,
  TransactionEntity,
  TransactionFilterEntity,
} from '@actual-app/core/types/models';
import { t } from 'i18next';

import { ensureRates } from '#accounts/ensureRates';
import { FeatureErrorFallback } from '#components/FeatureErrorFallback';
import type { TableHandleRef } from '#components/table';
import { isValidBoundaryDrop } from '#hooks/useDragDrop';
import type { DropPosition } from '#hooks/useDragDrop';
import { useNavigate } from '#hooks/useNavigate';
import { useSyncedPref } from '#hooks/useSyncedPref';
import { pushModal } from '#modals/modalsSlice';
import { addNotification } from '#notifications/notificationsSlice';
import { useDispatch } from '#redux';

import { applyRulesToTransaction } from './applyRulesToTransaction';
import {
  balanced,
  nativeRow,
  rowCurrencies,
  runRegisterRules,
  saveError,
  saveRegister,
  withDrafts,
} from './nativeRegister';
import type { RegisterRow } from './nativeRegister';
import { isLastChild } from './table/utils';
import type { ClearedFieldsByTransaction } from './table/utils';
import { TransactionTable } from './TransactionsTable';
import type { TransactionTableProps } from './TransactionsTable';
function saveDiff(
  diff: Partial<Diff<TransactionEntity>>,
  learnCategories: boolean,
) {
  return send('transactions-batch-update', {
    ...diff,
    learnCategories,
  });
}

async function saveDiffAndApply(
  id: TransactionEntity['id'],
  diff: Diff<TransactionEntity>,
  onChange: TransactionListProps['onChange'],
  learnCategories: boolean,
) {
  const { updated } = await saveDiff(diff, learnCategories);
  onChange(id, current =>
    updated.length > 0
      ? applyTransactionDiff(current, { added: [], deleted: [], updated })
      : current,
  );
}

type TransactionListProps = Pick<
  TransactionTableProps,
  | 'accounts'
  | 'allowSplitTransaction'
  | 'ascDesc'
  | 'balances'
  | 'categoryGroups'
  | 'dateFormat'
  | 'focusedTransactionId'
  | 'hideFraction'
  | 'isAdding'
  | 'isMatched'
  | 'isNew'
  | 'loadMoreTransactions'
  | 'onBatchDelete'
  | 'onBatchDuplicate'
  | 'onBatchLinkSchedule'
  | 'onBatchUnlinkSchedule'
  | 'onCloseAddTransaction'
  | 'onCreatePayee'
  | 'onCreateRule'
  | 'onFocusedTransactionShown'
  | 'onMakeAsNonSplitTransactions'
  | 'onSort'
  | 'onScheduleAction'
  | 'payees'
  | 'renderEmpty'
  | 'showAccount'
  | 'showBalances'
  | 'showCleared'
  | 'showGroup'
  | 'showReconciled'
  | 'showSelection'
  | 'columnOrder'
  | 'sortField'
  | 'transactions'
> & {
  tableRef: RefObject<TableHandleRef<TransactionEntity> | null>;
  allTransactions: TransactionEntity[];
  account: AccountEntity | undefined;
  category: CategoryEntity | undefined;
  isFiltered?: boolean;
  allowReorder?: boolean;
  onChange: (
    id: TransactionEntity['id'],
    update: (current: TransactionEntity) => TransactionEntity,
  ) => void;
  onApplyFilter: (
    f: Partial<RuleConditionEntity> | TransactionFilterEntity,
  ) => void;
  onRefetch: () => Promise<void> | void;
};

export function TransactionList({
  tableRef,
  transactions,
  allTransactions,
  loadMoreTransactions,
  account,
  accounts,
  category,
  categoryGroups,
  payees,
  balances,
  showBalances,
  showReconciled,
  showCleared,
  showGroup,
  showAccount,
  columnOrder,
  isAdding,
  isNew,
  isMatched,
  isFiltered,
  allowReorder = true,
  dateFormat,
  hideFraction,
  renderEmpty,
  focusedTransactionId,
  onFocusedTransactionShown,
  onSort,
  sortField,
  ascDesc,
  onChange,
  onRefetch,
  onCloseAddTransaction,
  onCreatePayee,
  onApplyFilter,
  showSelection = true,
  allowSplitTransaction = true,
  onBatchDelete,
  onBatchDuplicate,
  onBatchLinkSchedule,
  onBatchUnlinkSchedule,
  onCreateRule,
  onScheduleAction,
  onMakeAsNonSplitTransactions,
}: TransactionListProps) {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [learnCategories = 'true'] = useSyncedPref('learn-categories');
  const isLearnCategoriesEnabled = String(learnCategories) === 'true';
  const currency = account?.currency ?? null;
  const [drafts, setDrafts] = useState<Record<string, RegisterRow[]>>({});
  const [prevAccountId, setPrevAccountId] = useState(account?.id);

  if (account?.id !== prevAccountId) {
    setPrevAccountId(account?.id);
    if (Object.keys(drafts).length > 0) {
      setDrafts({});
    }
  }

  // React Compiler bails out on TransactionList, so memoize projected rows to
  // keep stable row identities for memoized Transaction rows.
  const postedTransactions = useMemo<readonly RegisterRow[]>(
    () => (currency ? transactions.map(nativeRow) : transactions),
    [currency, transactions],
  );
  const displayTransactions = useMemo<RegisterRow[]>(
    () =>
      currency
        ? withDrafts(allTransactions.map(nativeRow), drafts)
        : allTransactions,
    [allTransactions, currency, drafts],
  );

  const postedLatest = useRef<readonly RegisterRow[]>([]);
  const transactionsLatest = useRef<readonly RegisterRow[]>([]);
  const familyQueueRef = useRef(new Map<string, Promise<void>>());
  useLayoutEffect(() => {
    postedLatest.current = postedTransactions;
    transactionsLatest.current = currency
      ? withDrafts(postedTransactions, drafts)
      : transactions;
  }, [currency, drafts, postedTransactions, transactions]);

  function clearDraft(id: string, saved?: RegisterRow[]) {
    setDrafts(prev => {
      if (!prev[id] || (saved && prev[id] !== saved)) return prev;
      const { [id]: _removed, ...rest } = prev;
      return rest;
    });
  }

  function saveFamily(
    id: string,
    data: readonly RegisterRow[],
    dateChanged = false,
  ) {
    if (!currency) return Promise.resolve();
    const belongs = (row: RegisterRow) => row.id === id || row.parent_id === id;
    const rows = data.filter(belongs);
    if (dateChanged) rows[0] = { ...rows[0], sort_order: Date.now() };
    // Keep the entire draft through rate lookup, failed saves and refetches.
    setDrafts(prev => ({ ...prev, [id]: rows }));
    if (!balanced(rows)) return Promise.resolve();

    const prev = familyQueueRef.current.get(id) ?? Promise.resolve();
    const next = prev.then(async () => {
      try {
        await saveRegister(
          currency,
          postedLatest.current.filter(belongs),
          rows,
          isLearnCategoriesEnabled,
          rowCurrencies(rows, payees, accounts, currency),
        );
        await onRefetch();
        clearDraft(id, rows);
      } catch (err) {
        dispatch(saveError(err));
      }
    });
    const tracked = next.finally(() => {
      if (familyQueueRef.current.get(id) === tracked) {
        familyQueueRef.current.delete(id);
      }
    });
    familyQueueRef.current.set(id, tracked);
    return tracked;
  }

  function onAdd(newTransactions: RegisterRow[]) {
    const rows = realizeTempTransactions(newTransactions);
    const rowCurrency =
      currency ??
      accounts.find(a => a.id === rows[0]?.account)?.currency ??
      null;
    const extra = rowCurrencies(rows, payees, accounts, rowCurrency);
    const save = async () => {
      try {
        await saveRegister(
          rowCurrency,
          [],
          rows,
          isLearnCategoriesEnabled,
          extra,
        );
      } catch (err) {
        dispatch(saveError(err));
        throw err;
      }
      await onRefetch();
    };
    // Only a save that needs a rate can be refused, so only it holds the entry row.
    if (rowCurrency || extra.length) return save();
    void save().catch(() => {
      // Already reported as a notification.
    });
  }

  function applyOptimistically(changes: ReturnType<typeof updateTransaction>) {
    onChange(changes.newTransaction.id, () => changes.newTransaction);
    void saveDiffAndApply(
      changes.newTransaction.id,
      changes.diff,
      onChange,
      isLearnCategoriesEnabled,
    ).catch(err => {
      dispatch(saveError(err));
      void onRefetch();
    });
  }

  async function onSave(transaction: RegisterRow) {
    const changes = updateTransaction(transactionsLatest.current, transaction);
    transactionsLatest.current = changes.data;
    const dateChanged = !!changes.diff.updated[0]?.date;
    if (currency) {
      return saveFamily(
        transaction.parent_id ?? transaction.id,
        changes.data,
        dateChanged,
      );
    }
    if (!changes.diff.updated.length) return;
    const { account: movedTo } = changes.diff.updated[0];
    const extra = rowCurrencies(
      [{ payee: transaction.payee, account: movedTo }],
      payees,
      accounts,
    );
    if (!dateChanged && !extra.length) {
      applyOptimistically(changes);
      return;
    }
    if (dateChanged) changes.diff.updated[0].sort_order = Date.now();
    try {
      await ensureRates(extra, [transaction.date]);
      await saveDiff(changes.diff, isLearnCategoriesEnabled);
    } catch (err) {
      dispatch(saveError(err));
    }
    await onRefetch();
  }

  function editSplit(
    id: string,
    create: boolean,
    onlyIfLastChildWithRemainder = false,
  ) {
    const rows = transactionsLatest.current;
    if (onlyIfLastChildWithRemainder) {
      const index = rows.findIndex(t => t.id === id);
      if (!isLastChild(rows, index)) return;
      const parent = rows.find(t => t.id === rows[index].parent_id);
      if (!parent?.error) return;
    }
    const changes = create
      ? splitTransaction(rows, id, makeEmptySplitSubtransactions)
      : addSplitTransaction(rows, id);
    transactionsLatest.current = changes.data;
    if (currency) {
      void saveFamily(changes.newTransaction.id, changes.data);
    } else {
      applyOptimistically(changes);
    }
    return changes.diff.added[0].id;
  }

  function handleBatchDelete(ids: string[]) {
    if (currency) {
      let rows = [...transactionsLatest.current];
      const selected = rows.filter(row => ids.includes(row.id));
      if (selected.length && selected.every(row => row.parent_id)) {
        const touched = new Set<string>();
        for (const row of selected) {
          touched.add(row.parent_id!);
          rows = deleteTransaction(rows, row.id).data;
        }
        transactionsLatest.current = rows;
        for (const id of touched) void saveFamily(id, rows);
        return;
      }
      for (const id of ids) clearDraft(id);
    }
    onBatchDelete?.(ids);
  }

  const onApplyRules = useCallback(
    async (
      transaction: RegisterRow,
      updatedFieldName: string | null = null,
      clearedFields?: ClearedFieldsByTransaction,
    ) => {
      const rowCurrency =
        currency ??
        accounts.find(a => a.id === transaction.account)?.currency ??
        null;
      const afterRules = await runRegisterRules(
        transaction,
        Boolean(rowCurrency),
      );

      // Show formula errors if any
      if (afterRules._ruleErrors && afterRules._ruleErrors.length > 0) {
        dispatch(
          addNotification({
            notification: {
              type: 'error',
              message: t('Formula errors in rules\n{{errors}}', {
                errors: afterRules._ruleErrors.join('\n'),
              }),
              sticky: true,
            },
          }),
        );
      }

      return applyRulesToTransaction(
        transaction,
        afterRules,
        updatedFieldName,
        clearedFields,
      );
    },
    [accounts, currency, dispatch],
  );

  const onManagePayees = useCallback(
    (id: PayeeEntity['id']) => {
      void navigate(
        '/settings/payees',
        id ? { state: { selectedPayee: id } } : undefined,
      );
    },
    [navigate],
  );

  const onNavigateToTransferAccount = useCallback(
    (
      accountId: AccountEntity['id'],
      transactionId?: TransactionEntity['id'],
    ) => {
      void navigate(
        `/accounts/${accountId}`,
        transactionId
          ? { state: { focusTransactionId: transactionId } }
          : undefined,
      );
    },
    [navigate],
  );

  const onNavigateToSchedule = useCallback(
    (scheduleId: ScheduleEntity['id']) => {
      dispatch(
        pushModal({
          modal: { name: 'schedule-edit', options: { id: scheduleId } },
        }),
      );
    },
    [dispatch],
  );

  const onNotesTagClick = useCallback(
    (tag: string) => {
      onApplyFilter({
        field: 'notes',
        op: 'hasTags',
        value: tag,
        type: 'string',
      });
    },
    [onApplyFilter],
  );

  const onReorder = useCallback(
    async (id: string, dropPos: DropPosition, targetId: string) => {
      // Don't support reorder while sorted by non-date field or filtered
      if ((sortField && sortField !== 'date') || isFiltered) {
        return;
      }

      if (id === targetId) {
        return;
      }

      // Find the transaction being dragged to determine if it's a child
      const draggedTrans = allTransactions.find(t => t.id === id);
      if (!draggedTrans) {
        return;
      }

      // Preview (upcoming schedule) reordering: only against other
      // previews on the same date. Never mix preview and real transactions.
      if (isPreviewId(id) !== isPreviewId(targetId)) {
        return;
      }
      if (isPreviewId(id)) {
        const targetTrans = allTransactions.find(t => t.id === targetId);
        if (
          !targetTrans ||
          targetTrans.date !== draggedTrans.date ||
          draggedTrans.is_child ||
          targetTrans.is_child
        ) {
          return;
        }

        const previews = allTransactions.filter(
          t => isPreviewId(t.id) && !t.is_child && t.date === draggedTrans.date,
        );
        const targetIdx = previews.findIndex(t => t.id === targetId);
        if (targetIdx === -1) {
          return;
        }

        // The display order is reversed for ascending dates, while
        // schedule/move anchors in the stored descending order.
        const isAscending = sortField === 'date' && ascDesc === 'asc';
        const anchorIdx =
          dropPos === 'after'
            ? targetIdx + (isAscending ? 1 : 0)
            : targetIdx - (isAscending ? 0 : 1);
        const apiTargetId = previews[anchorIdx]?.schedule ?? null;

        if (!draggedTrans.schedule || apiTargetId === draggedTrans.schedule) {
          return;
        }

        await send('schedule/move', {
          id: draggedTrans.schedule,
          targetId: apiTargetId,
        });
        await onRefetch();
        return;
      }

      // Child transaction reordering: siblings only
      if (draggedTrans.is_child && draggedTrans.parent_id) {
        const siblings = allTransactions.filter(
          t => t.parent_id === draggedTrans.parent_id && !isPreviewId(t.id),
        );

        const targetTransIdx = siblings.findIndex(t => t.id === targetId);
        if (targetTransIdx === -1) {
          return; // Target is not a sibling
        }

        // Convert dropPos to API targetId for child reordering
        // API places transaction AFTER targetId; null means move to top of siblings
        let apiTargetId: string | null;
        if (dropPos === 'after') {
          apiTargetId = targetId;
        } else {
          const aboveIdx = targetTransIdx - 1;
          apiTargetId = aboveIdx >= 0 ? siblings[aboveIdx].id : null;
        }

        await send('transaction-move', {
          id,
          accountId: draggedTrans.account,
          targetId: apiTargetId,
        });
        await onRefetch();
        return;
      }

      // Build a reorderable list that excludes child and preview/scheduled transactions
      const reorderable = allTransactions.filter(
        t => !t.is_child && !isPreviewId(t.id),
      );

      const transIdx = reorderable.findIndex(t => t.id === id);
      const targetTransIdx = reorderable.findIndex(t => t.id === targetId);

      if (transIdx === -1 || targetTransIdx === -1) {
        return;
      }

      const trans = reorderable[transIdx];
      const targetTrans = reorderable[targetTransIdx];
      const isAscending = sortField === 'date' && ascDesc === 'asc';

      // Validate drop position: same date or at a date boundary
      let isValidDrop = targetTrans.date === trans.date;
      if (!isValidDrop) {
        const neighborIdx =
          dropPos === 'before' ? targetTransIdx - 1 : targetTransIdx + 1;
        const neighborTrans =
          neighborIdx >= 0 && neighborIdx < reorderable.length
            ? reorderable[neighborIdx]
            : null;
        isValidDrop = isValidBoundaryDrop(
          dropPos,
          targetTrans.date,
          trans.date,
          neighborTrans?.date ?? null,
          isAscending,
        );
      }

      if (!isValidDrop) {
        return;
      }

      // Convert dropPos to API targetId
      // API places transaction AFTER targetId; null means move to top
      let apiTargetId: string | null;
      if (dropPos === 'after') {
        // Prevent inserting immediately after a split parent
        if (targetTrans.is_parent) {
          return;
        }
        apiTargetId = targetTrans.date === trans.date ? targetId : null;
      } else {
        const aboveIdx = targetTransIdx - 1;
        const aboveTrans = aboveIdx >= 0 ? reorderable[aboveIdx] : null;
        // For parent-level reordering, always anchor to parent transactions.
        // Using a child id here makes the backend miss the target and append.
        if (aboveTrans?.is_parent) {
          apiTargetId = aboveTrans.date === trans.date ? aboveTrans.id : null;
        } else {
          apiTargetId =
            aboveTrans && aboveTrans.date === trans.date ? aboveTrans.id : null;
        }
      }

      await send('transaction-move', {
        id,
        accountId: trans.account,
        targetId: apiTargetId,
      });
      await onRefetch();
    },
    [sortField, ascDesc, isFiltered, allTransactions, onRefetch],
  );

  return (
    <ErrorBoundary FallbackComponent={FeatureErrorFallback}>
      <TransactionTable
        ref={tableRef}
        transactions={displayTransactions}
        focusedTransactionId={focusedTransactionId}
        onFocusedTransactionShown={onFocusedTransactionShown}
        loadMoreTransactions={loadMoreTransactions}
        accounts={accounts}
        categoryGroups={categoryGroups}
        payees={payees}
        balances={balances}
        showBalances={showBalances}
        showReconciled={showReconciled}
        showCleared={showCleared}
        showAccount={showAccount}
        showCategory
        showGroup={showGroup}
        columnOrder={columnOrder}
        currentAccountId={account && account.id}
        currentCategoryId={category && category.id}
        isAdding={isAdding}
        isNew={isNew}
        isMatched={isMatched}
        dateFormat={dateFormat}
        hideFraction={hideFraction}
        renderEmpty={renderEmpty}
        onSave={onSave}
        onApplyRules={onApplyRules}
        onSplit={id => editSplit(id, true)}
        onCloseAddTransaction={onCloseAddTransaction}
        onAdd={onAdd}
        onAddSplit={(id, onlyIfLastChildWithRemainder) =>
          editSplit(id, false, onlyIfLastChildWithRemainder)
        }
        onManagePayees={onManagePayees}
        onCreatePayee={onCreatePayee}
        style={{ backgroundColor: theme.tableBackground }}
        onNavigateToTransferAccount={onNavigateToTransferAccount}
        onNavigateToSchedule={onNavigateToSchedule}
        onNotesTagClick={onNotesTagClick}
        onSort={onSort}
        sortField={sortField}
        ascDesc={ascDesc}
        isFiltered={isFiltered}
        onReorder={allowReorder ? onReorder : undefined}
        onBatchDelete={handleBatchDelete}
        onBatchDuplicate={onBatchDuplicate}
        onBatchLinkSchedule={onBatchLinkSchedule}
        onBatchUnlinkSchedule={onBatchUnlinkSchedule}
        onCreateRule={onCreateRule}
        onScheduleAction={onScheduleAction}
        onMakeAsNonSplitTransactions={onMakeAsNonSplitTransactions}
        showSelection={showSelection}
        allowSplitTransaction={allowSplitTransaction}
      />
    </ErrorBoundary>
  );
}
