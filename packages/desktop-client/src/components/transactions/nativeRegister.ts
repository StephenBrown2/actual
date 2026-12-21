import { send } from '@actual-app/core/platform/client/connection';
import { diffItems } from '@actual-app/core/shared/util';
import type {
  AccountEntity,
  PayeeEntity,
  TransactionEntity,
} from '@actual-app/core/types/models';
import { t } from 'i18next';

import { ensureRates } from '#accounts/ensureRates';
import { addNotification } from '#notifications/notificationsSlice';

export type RegisterRow = TransactionEntity & { _baseAmount?: number };

export function nativeRow(row: TransactionEntity): RegisterRow {
  if (row.native_amount == null) return row;
  return {
    ...row,
    amount: row.native_amount,
    _baseAmount: row.amount,
    ...(row.subtransactions && {
      subtransactions: row.subtransactions.map(nativeRow),
    }),
  };
}

// Currencies of the rows' own accounts and transfer accounts.
export function rowCurrencies(
  rows: readonly Partial<Pick<TransactionEntity, 'payee' | 'account'>>[],
  payees: readonly Pick<PayeeEntity, 'id' | 'transfer_acct'>[],
  accounts: readonly Pick<AccountEntity, 'id' | 'currency'>[],
  exclude?: string | null,
) {
  const byPayee = new Map(payees.map(p => [p.id, p.transfer_acct]));
  const byAccount = new Map(accounts.map(a => [a.id, a.currency]));
  const currencies = new Set<string>();
  for (const row of rows) {
    for (const id of [row.account, byPayee.get(row.payee ?? '')]) {
      const currency = byAccount.get(id ?? '');
      if (currency && currency !== exclude) currencies.add(currency);
    }
  }
  return [...currencies];
}

export async function runRegisterRules(row: RegisterRow, foreign: boolean) {
  if (!foreign) return send('rules-run', { transaction: row });
  const { amount, _baseAmount, ...draft } = row;
  const result = await send('rules-run', {
    transaction: {
      ...draft,
      native_amount: amount,
      ...(_baseAmount != null && { amount: _baseAmount }),
    },
  });
  return { ...nativeRow(result), _baseAmount };
}

function nativePatch<T extends Partial<RegisterRow>>({
  amount,
  _baseAmount,
  ...rest
}: T) {
  return {
    ...rest,
    ...(amount != null && { native_amount: amount }),
    ...(_baseAmount != null && { amount: _baseAmount }),
  };
}

// Diff against the last posted family, including edits held while unbalanced.
export function nativeDiff(before: RegisterRow[], rows: RegisterRow[]) {
  const { added, updated, deleted } = diffItems(before, rows);
  return {
    added: added.map(nativePatch),
    updated: updated.map(nativePatch),
    deleted,
  };
}

export function withDrafts(
  rows: readonly RegisterRow[],
  drafts: Readonly<Record<string, RegisterRow[]>>,
): RegisterRow[] {
  return rows.flatMap(row =>
    row.parent_id && drafts[row.parent_id] ? [] : (drafts[row.id] ?? row),
  );
}

export function balanced(rows: RegisterRow[]) {
  if (rows.length === 0) return true;
  const [parent, ...children] = rows;
  return (
    !parent.is_parent ||
    children.reduce((sum, child) => sum + child.amount, 0) === parent.amount
  );
}

export async function saveRegister(
  currency: string | null,
  before: RegisterRow[],
  rows: RegisterRow[],
  learnCategories: boolean,
  extraCurrencies: readonly string[] = [],
) {
  if (currency && !balanced(rows)) throw new Error('split-native-mismatch');
  const diff = currency ? nativeDiff(before, rows) : diffItems(before, rows);
  if (!diff.added.length && !diff.updated.length && !diff.deleted.length) {
    return { added: [], updated: [], deleted: [] };
  }
  const splitChanged =
    diff.added.length > 0 ||
    diff.deleted.length > 0 ||
    diff.updated.some(row => row.native_amount != null || row.amount != null);
  const zeroNetParent = rows.some(row => row.is_parent && row.amount === 0);
  const needsSourceRate =
    diff.added.some(row => row.amount == null) ||
    diff.updated.some(row => row.native_amount != null && row.amount == null) ||
    (splitChanged && zeroNetParent);
  await ensureRates(
    currency && needsSourceRate
      ? [currency, ...extraCurrencies]
      : extraCurrencies,
    rows.map(row => row.date),
  );
  return send('transactions-batch-update', { ...diff, learnCategories });
}

export function saveError<T>(error: T) {
  const message = String(
    error && typeof error === 'object' && 'message' in error
      ? error.message
      : error,
  );
  return addNotification({
    notification: {
      type: 'error',
      message: message.includes('rate-unavailable')
        ? t(
            'Exchange rate unavailable. Enter the equivalent in the budget currency or add a rate.',
          )
        : message.includes('split-native-mismatch')
          ? t('The split amounts must add up to the transaction total.')
          : message.includes('foreign-move-unsupported')
            ? t(
                'Move the whole split transaction to change its account currency.',
              )
            : t(
                'Could not save the transaction. Please check the amounts and try again.',
              ),
    },
  });
}
