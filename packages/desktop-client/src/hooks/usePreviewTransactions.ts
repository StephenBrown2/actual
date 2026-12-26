import { useEffect, useMemo, useState } from 'react';

import { send } from '@actual-app/core/platform/client/connection';
import { toBase, toNative } from '@actual-app/core/shared/fx';
import * as monthUtils from '@actual-app/core/shared/months';
import { computeSchedulePreviewTransactions } from '@actual-app/core/shared/schedules';
import { ungroupTransactions } from '@actual-app/core/shared/transactions';
import { getBudgetPrecision, groupById } from '@actual-app/core/shared/util';
import type { IntegerAmount } from '@actual-app/core/shared/util';
import type {
  AccountEntity,
  PayeeEntity,
  ScheduleEntity,
  TransactionEntity,
} from '@actual-app/core/types/models';

import { ensureRates } from '#accounts/ensureRates';
import { rowCurrencies } from '#components/transactions/nativeRegister';

import { useAccounts } from './useAccounts';
import { useCachedSchedules } from './useCachedSchedules';
import { usePayees } from './usePayees';
import { useSyncedPref } from './useSyncedPref';
import { calculateRunningBalancesBottomUp } from './useTransactions';

const NO_ACCOUNTS: AccountEntity[] = [];
const NO_PAYEES: PayeeEntity[] = [];

/** `transfer_native_amount` is what a foreign transfer account receives. */
export type PreviewTransaction = TransactionEntity & {
  transfer_native_amount?: number;
};

// A schedule's amount is in its account's currency. Estimate the budget
// currency amount and the other side of a transfer at today's rates.
export async function convertPreviews(
  rows: TransactionEntity[],
  accounts: readonly AccountEntity[],
  payees: readonly PayeeEntity[],
): Promise<PreviewTransaction[]> {
  const date = monthUtils.currentDay();
  const currencies = rowCurrencies(ungroupTransactions(rows), payees, accounts);
  if (currencies.length === 0) return rows;

  await ensureRates(currencies, [date]);
  const rates = new Map(
    await Promise.all(
      currencies.map(async quoteCurrency => {
        const found = await send('exchange-rates/resolve', {
          quoteCurrency,
          date,
        });
        return [
          quoteCurrency,
          found.status === 'resolved' ? found.rate : null,
        ] as const;
      }),
    ),
  );

  const accountsById = groupById([...accounts]);
  const payeesById = groupById([...payees]);
  const convert = (row: TransactionEntity): PreviewTransaction => {
    const from = accountsById[row.account];
    const to = accountsById[payeesById[row.payee ?? '']?.transfer_acct ?? ''];
    const rate = rates.get(from?.currency ?? '');
    const toRate = rates.get(to?.currency ?? '');
    const amount =
      row.native_amount == null
        ? row.amount
        : rate
          ? toBase(
              row.native_amount,
              from.currency_precision!,
              getBudgetPrecision(),
              rate,
            )
          : 0;
    return {
      ...row,
      amount,
      ...(toRate && {
        transfer_native_amount: toNative(
          -amount,
          getBudgetPrecision(),
          to.currency_precision!,
          toRate,
        ),
      }),
      ...(row.subtransactions && {
        subtransactions: row.subtransactions.map(convert),
      }),
    };
  };
  return rows.map(convert);
}

type UsePreviewTransactionsProps = {
  filter?: (schedule: ScheduleEntity) => boolean;
  options?: {
    /**
     * Whether to calculate running balances.
     */
    calculateRunningBalances?: boolean;
    /**
     * The starting balance to start the running balance calculation from.
     * This is ignored if `calculateRunningBalances` is false.
     */
    startingBalance?: IntegerAmount;
  };
};

type UsePreviewTransactionsResult = {
  previewTransactions: ReadonlyArray<PreviewTransaction>;
  runningBalances: Map<TransactionEntity['id'], IntegerAmount>;
  isLoading: boolean;
  error?: Error;
};

export function comparePreviewTransactions(
  a: Pick<TransactionEntity, 'date' | 'amount'> & {
    sort_order?: number | null;
  },
  b: Pick<TransactionEntity, 'date' | 'amount'> & {
    sort_order?: number | null;
  },
): number {
  const dateDiff =
    monthUtils.parseDate(b.date).getTime() -
    monthUtils.parseDate(a.date).getTime();
  if (dateDiff !== 0) return dateDiff;

  const sortOrderDiff = (b.sort_order ?? 0) - (a.sort_order ?? 0);
  if (sortOrderDiff !== 0) return sortOrderDiff;

  return a.amount - b.amount;
}

export function usePreviewTransactions({
  filter,
  options,
}: UsePreviewTransactionsProps = {}): UsePreviewTransactionsResult {
  const [previewTransactions, setPreviewTransactions] = useState<
    TransactionEntity[]
  >([]);
  const {
    isLoading: isSchedulesLoading,
    error: scheduleQueryError,
    schedules,
    statuses,
  } = useCachedSchedules();
  const [isLoading, setIsLoading] = useState(isSchedulesLoading);
  const [error, setError] = useState<Error | undefined>(undefined);

  const { data: accounts = NO_ACCOUNTS } = useAccounts();
  const { data: payees = NO_PAYEES } = usePayees();

  const [upcomingLength] = useSyncedPref('upcomingScheduledTransactionLength');

  const scheduleTransactions = useMemo(() => {
    if (isSchedulesLoading) {
      return [];
    }

    return computeSchedulePreviewTransactions(
      schedules,
      statuses,
      upcomingLength,
      filter,
    );
  }, [filter, isSchedulesLoading, schedules, statuses, upcomingLength]);

  useEffect(() => {
    let isUnmounted = false;

    setError(undefined);

    if (scheduleTransactions.length === 0) {
      setIsLoading(false);
      setPreviewTransactions([]);
      return;
    }

    setIsLoading(true);

    Promise.all(
      scheduleTransactions.map(transaction =>
        // Kick off an async rules application
        send('rules-run', {
          transaction: accounts.find(a => a.id === transaction.account)
            ?.currency
            ? { ...transaction, native_amount: transaction.amount }
            : transaction,
        }),
      ),
    )
      .then(newTrans => convertPreviews(newTrans, accounts, payees))
      .then(newTrans => {
        if (!isUnmounted) {
          const scheduleById = new Map(schedules.map(s => [s.id, s]));
          const withDefaults = newTrans.map(t => ({
            ...t,
            category: t.schedule != null ? statuses.get(t.schedule) : undefined,
            schedule: t.schedule,
            sort_order:
              t.schedule != null
                ? scheduleById.get(t.schedule)?.sort_order
                : undefined,
            subtransactions: t.subtransactions?.map(
              (st: TransactionEntity) => ({
                ...st,
                id: 'preview/' + st.id,
                schedule: t.schedule,
              }),
            ),
          }));

          // re-sort in case rule actions have changed the dates
          withDefaults.sort(comparePreviewTransactions);

          const ungroupedTransactions = ungroupTransactions(withDefaults);
          setPreviewTransactions(ungroupedTransactions);

          setIsLoading(false);
        }
      })
      .catch(error => {
        if (!isUnmounted) {
          setError(error);
          setIsLoading(false);
        }
      });

    return () => {
      isUnmounted = true;
    };
  }, [
    accounts,
    payees,
    scheduleTransactions,
    schedules,
    statuses,
    upcomingLength,
  ]);

  const runningBalances = useMemo(() => {
    if (!options?.calculateRunningBalances) {
      return new Map<TransactionEntity['id'], IntegerAmount>();
    }

    // We always use the bottom up calculation for preview transactions
    // because the hook controls the order of the transactions.
    return calculateRunningBalancesBottomUp(
      previewTransactions,
      'all',
      options?.startingBalance,
    );
  }, [
    previewTransactions,
    options?.calculateRunningBalances,
    options?.startingBalance,
  ]);

  const returnError = error || scheduleQueryError;
  return {
    previewTransactions,
    runningBalances,
    isLoading: isLoading || isSchedulesLoading,
    ...(returnError && { error: returnError }),
  };
}
