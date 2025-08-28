import React, { useMemo, type ComponentPropsWithoutRef } from 'react';
import { useTranslation } from 'react-i18next';

import { Menu } from '@actual-app/components/menu';

import { send } from 'loot-core/platform/client/fetch';
import { q } from 'loot-core/shared/query';
import {
  scheduleIsRecurring,
  extractScheduleConds,
} from 'loot-core/shared/schedules';
import { isPreviewId } from 'loot-core/shared/transactions';
import { type TransactionEntity } from 'loot-core/types/models';

import { useSchedules } from '@desktop-client/hooks/useSchedules';
import { useSelectedItems } from '@desktop-client/hooks/useSelected';
import { pushModal } from '@desktop-client/modals/modalsSlice';
import { aqlQuery } from '@desktop-client/queries/aqlQuery';
import { useDispatch } from '@desktop-client/redux';

type BalanceMenuProps = Omit<
  ComponentPropsWithoutRef<typeof Menu>,
  'onMenuSelect' | 'items'
> & {
  transaction: TransactionEntity;
  getTransaction: (id: string) => TransactionEntity | undefined;
  onDuplicate: (ids: string[]) => void;
  onDelete: (ids: string[]) => void;
  onLinkSchedule: (ids: string[]) => void;
  onUnlinkSchedule: (ids: string[]) => void;
  onCreateRule: (ids: string[]) => void;
  onScheduleAction: (
    name: 'skip' | 'post-transaction' | 'post-transaction-today' | 'complete',
    ids: TransactionEntity['id'][],
  ) => void;
  onMakeAsNonSplitTransactions: (ids: string[]) => void;
  closeMenu: () => void;
};

export function TransactionMenu({
  transaction,
  getTransaction,
  onDuplicate,
  onDelete,
  onLinkSchedule,
  onUnlinkSchedule,
  onCreateRule,
  onScheduleAction,
  onMakeAsNonSplitTransactions,
  closeMenu,
  ...props
}: BalanceMenuProps) {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const selectedItems = useSelectedItems();

  const selectedIds = useMemo(() => {
    const ids =
      selectedItems && selectedItems.size > 0
        ? selectedItems
        : [transaction.id];
    return Array.from(new Set(ids));
  }, [transaction, selectedItems]);

  const scheduleIds = useMemo(() => {
    return selectedIds
      .filter(id => isPreviewId(id))
      .map(id => id.split('/')[1]);
  }, [selectedIds]);

  const scheduleQuery = useMemo(() => {
    return q('schedules')
      .filter({ id: { $oneof: scheduleIds } })
      .select('*');
  }, [scheduleIds]);

  const { schedules: selectedSchedules } = useSchedules({
    query: scheduleQuery,
  });

  const types = useMemo(() => {
    const items = selectedIds;
    return {
      preview: !!items.find(id => isPreviewId(id)),
      trans: !!items.find(id => !isPreviewId(id)),
    };
  }, [selectedIds]);

  const ambiguousDuplication = useMemo(() => {
    const transactions = selectedIds.map(id => getTransaction(id));

    return transactions.some(tx => tx && tx.is_child);
  }, [selectedIds, getTransaction]);

  const linked = useMemo(() => {
    return (
      !types.preview &&
      selectedIds.every(id => {
        const t = getTransaction(id);
        return t && t.schedule;
      })
    );
  }, [types.preview, selectedIds, getTransaction]);

  const canMakeExchange = useMemo(() => {
    if (selectedIds.length !== 2 || types.preview) return false;
    const [aId, bId] = selectedIds;
    const a = getTransaction(aId);
    const b = getTransaction(bId);
    if (!a || !b) return false;
    // must be opposite signs
    if (
      a.amount === 0 ||
      b.amount === 0 ||
      Math.sign(a.amount) === Math.sign(b.amount)
    ) {
      return false;
    }
    // different accounts
    if (a.account === b.account) return false;
    // not already linked
    if (a.transfer_id || b.transfer_id) return false;
    return true;
  }, [selectedIds, types.preview, getTransaction]);

  const canBeSkipped = useMemo(() => {
    const recurringSchedules = selectedSchedules.filter(s => {
      const { date: dateCond } = extractScheduleConds(s._conditions);
      return scheduleIsRecurring(dateCond);
    });

    return recurringSchedules.length === selectedSchedules.length;
  }, [selectedSchedules]);

  const canBeCompleted = useMemo(() => {
    const singleSchedules = selectedSchedules.filter(s => {
      const { date: dateCond } = extractScheduleConds(s._conditions);
      return !scheduleIsRecurring(dateCond);
    });

    return singleSchedules.length === selectedSchedules.length;
  }, [selectedSchedules]);

  const canUnsplitTransactions = useMemo(() => {
    if (selectedIds.length === 0 || types.preview) {
      return false;
    }

    const transactions = selectedIds.map(id => getTransaction(id));

    const areNoReconciledTransactions = transactions.every(
      tx => tx && !tx.reconciled,
    );
    const areAllSplitTransactions = transactions.every(
      tx => tx && (tx.is_parent || tx.is_child),
    );
    return areNoReconciledTransactions && areAllSplitTransactions;
  }, [selectedIds, types, getTransaction]);

  function onViewSchedule() {
    const firstId = selectedIds[0];
    let scheduleId;
    if (isPreviewId(firstId)) {
      const parts = firstId.split('/');
      scheduleId = parts[1];
    } else {
      const trans = getTransaction(firstId);
      scheduleId = trans && trans.schedule;
    }

    if (scheduleId) {
      dispatch(
        pushModal({
          modal: { name: 'schedule-edit', options: { id: scheduleId } },
        }),
      );
    }
  }

  return (
    <Menu
      {...props}
      onMenuSelect={name => {
        switch (name) {
          case 'duplicate':
            onDuplicate(selectedIds);
            break;
          case 'delete':
            onDelete(selectedIds);
            break;
          case 'unsplit-transactions':
            onMakeAsNonSplitTransactions(selectedIds);
            break;
          case 'post-transaction':
          case 'post-transaction-today':
          case 'skip':
          case 'complete':
            onScheduleAction(name, selectedIds);
            break;
          case 'view-schedule':
            onViewSchedule();
            break;
          case 'link-schedule':
            onLinkSchedule(selectedIds);
            break;
          case 'unlink-schedule':
            onUnlinkSchedule(selectedIds);
            break;
          case 'create-rule':
            onCreateRule(selectedIds);
            break;
          case 'make-exchange': {
            // Load both transactions to pass to modal
            const [fromId, toId] = selectedIds;
            if (!fromId || !toId) break;
            const from = getTransaction(fromId);
            const to = getTransaction(toId);
            if (!from || !to) break;

            // Prefer using withdrawal as from, deposit as to
            const fromTx = from.amount < 0 ? from : to;
            const toTx = from.amount < 0 ? to : from;

            // Validate currencies differ
            (async () => {
              const accountsRes = await aqlQuery(
                q('accounts')
                  .filter({ id: { $oneof: [from.account, to.account] } })
                  .select('*'),
              );
              type AccountRow = { id: string; currency?: string };
              const rows = accountsRes.data as AccountRow[];
              const fromAcc = rows.find(a => a.id === from.account);
              const toAcc = rows.find(a => a.id === to.account);
              if (
                !fromAcc ||
                !toAcc ||
                !fromAcc.currency ||
                !toAcc.currency ||
                fromAcc.currency === toAcc.currency
              ) {
                return; // cannot make exchange
              }

              dispatch(
                pushModal({
                  modal: {
                    name: 'exchange',
                    options: {
                      fromTransactionId: fromTx.id,
                      toTransactionId: toTx.id,
                      onSubmit: async ({
                        fromTransactionId,
                        toTransactionId,
                        exchangeRate,
                        feeAmount,
                        fxSource = 'manual',
                      }: {
                        fromTransactionId: string;
                        toTransactionId: string;
                        exchangeRate: number;
                        feeAmount: number;
                        fxSource?: 'fixed' | 'api' | 'manual';
                      }) => {
                        // Fetch the two transactions fresh and link them, set fx fields
                        const { data } = await aqlQuery(
                          q('transactions')
                            .filter({
                              id: {
                                $oneof: [fromTransactionId, toTransactionId],
                              },
                            })
                            .select('*'),
                        );
                        const [t1, t2] = data as TransactionEntity[];
                        if (!t1 || !t2) return;
                        const asOf = (
                          t1.date ||
                          t2.date ||
                          new Date().toISOString()
                        ).split('T')[0];
                        // Link transfer both ways
                        const updated: Partial<TransactionEntity>[] = [
                          {
                            ...t1,
                            transfer_id: t2.id,
                            fx_rate_used: exchangeRate,
                            fx_source: (fxSource || 'manual') as
                              | 'api'
                              | 'manual'
                              | 'fixed',
                            fx_as_of: asOf,
                          },
                          {
                            ...t2,
                            transfer_id: t1.id,
                            fx_rate_used: 1 / exchangeRate,
                            fx_source: (fxSource || 'manual') as
                              | 'api'
                              | 'manual'
                              | 'fixed',
                            fx_as_of: asOf,
                          },
                        ];
                        // If fee specified, apply fee to from transaction notes for now (future: create separate fee split)
                        if (feeAmount && feeAmount > 0) {
                          updated[0].notes = `${updated[0].notes || ''}`.trim()
                            .length
                            ? `${updated[0].notes} (Fee: ${feeAmount})`
                            : `Fee: ${feeAmount}`;
                        }
                        await send('transactions-batch-update', { updated });
                      },
                    },
                  },
                }),
              );
            })();
            break;
          }
          default:
            throw new Error(`Unrecognized menu option: ${name}`);
        }
        closeMenu();
      }}
      items={[
        ...(!types.trans
          ? [
              ...(selectedIds.length === 1
                ? [{ name: 'view-schedule', text: t('View schedule') }]
                : []),
              { name: 'post-transaction', text: t('Post transaction') },
              {
                name: 'post-transaction-today',
                text: t('Post transaction today'),
              },
              ...(canBeSkipped
                ? [{ name: 'skip', text: t('Skip next scheduled date') }]
                : []),
              ...(canBeCompleted
                ? [{ name: 'complete', text: t('Mark as completed') }]
                : []),
            ]
          : [
              ...(ambiguousDuplication
                ? []
                : [{ name: 'duplicate', text: t('Duplicate') }]),
              { name: 'delete', text: t('Delete') },
              ...(canMakeExchange
                ? [{ name: 'make-exchange', text: t('Make exchange') }]
                : []),
              ...(linked
                ? [
                    ...(selectedIds.length === 1
                      ? [{ name: 'view-schedule', text: t('View schedule') }]
                      : []),
                    { name: 'unlink-schedule', text: t('Unlink schedule') },
                  ]
                : [
                    {
                      name: 'link-schedule',
                      text: t('Link schedule'),
                    },
                    {
                      name: 'create-rule',
                      text: t('Create rule'),
                    },
                  ]),
              ...(canUnsplitTransactions
                ? [
                    {
                      name: 'unsplit-transactions',
                      text: t('Unsplit {{count}} transactions', {
                        count: selectedIds.length,
                      }),
                    },
                  ]
                : []),
            ]),
      ]}
    />
  );
}
