// @ts-strict-ignore
import { v4 as uuidv4 } from 'uuid';

import * as db from '#server/db';
import { toNative } from '#shared/fx';
import {
  getBudgetPrecision,
  readAmountPrecision,
  safeNumber,
} from '#shared/util';

import { requireRate } from './native';
import type { NewTransaction } from './native';
import { runRules } from './transaction-rules';

async function getPayee(acct) {
  return db.first<db.DbPayee>('SELECT * FROM payees WHERE transfer_acct = ?', [
    acct,
  ]);
}

async function getTransferredAccount(transaction) {
  if (transaction.payee) {
    const result = await db.first<Pick<db.DbViewPayee, 'transfer_acct'>>(
      'SELECT transfer_acct FROM v_payees WHERE id = ?',
      [transaction.payee],
    );

    return result?.transfer_acct || null;
  }
  return null;
}

async function clearCategory(transaction, transferAcct) {
  const { offbudget: fromOffBudget } = await db.first<
    Pick<db.DbAccount, 'offbudget'>
  >('SELECT offbudget FROM accounts WHERE id = ?', [transaction.account]);
  const { offbudget: toOffBudget } = await db.first<
    Pick<db.DbAccount, 'offbudget'>
  >('SELECT offbudget FROM accounts WHERE id = ?', [transferAcct]);

  // If the transfer is between two on budget or two off budget accounts,
  // we should clear the category, because the category is not relevant
  if (fromOffBudget === toOffBudget) {
    await db.updateTransaction({ id: transaction.id, category: null });
    if (transaction.transfer_id) {
      await db.updateTransaction({
        id: transaction.transfer_id,
        category: null,
      });
    }
    return true;
  }
  return false;
}

async function makeTransfer(
  transaction,
  transferredAccount,
  native_amount?: number,
) {
  const { id: fromPayee } = await getPayee(transaction.account);

  const transferTransaction = {
    account: transferredAccount,
    amount: -transaction.amount,
    native_amount,
    payee: fromPayee,
    date: transaction.date,
    transfer_id: transaction.id,
    notes: transaction.notes || null,
    schedule: transaction.schedule,
    cleared: false,
  };
  const { notes, cleared, schedule } = await runRules(transferTransaction);
  const matchedSchedule = schedule ?? transaction.schedule;

  return {
    ...transferTransaction,
    notes,
    cleared,
    schedule: matchedSchedule,
  };
}

export async function addTransfer(transaction, transferredAccount) {
  if (transaction.is_parent) {
    // For split transactions, we should create transfers using child transactions.
    // This is to ensure that the amounts received by the transferred account
    // reflects the amounts in the child transactions and not the parent transaction
    // amount which is the total amount.
    return null;
  }

  const other = await makeTransfer(transaction, transferredAccount);
  const id = await db.insertTransaction(other);

  await db.updateTransaction({
    id: transaction.id,
    transfer_id: id,
    ...(other.schedule ? { schedule: other.schedule } : {}),
  });
  const categoryCleared = await clearCategory(transaction, transferredAccount);

  return {
    id: transaction.id,
    transfer_id: id,
    ...(categoryCleared ? { category: null } : {}),
  };
}

export async function removeTransfer(transaction) {
  const transferTrans = await db.getTransaction(transaction.transfer_id);

  // Perform operations on the transfer transaction only
  // if it is found. For example: when users delete both
  // (in & out) transfer transactions at the same time -
  // transfer transaction will not be found.
  if (transferTrans) {
    if (transferTrans.is_child) {
      // If it's a child transaction, we don't delete it because that
      // would invalidate the whole split transaction. Instead of turn
      // it into a normal transaction
      await db.updateTransaction({
        id: transaction.transfer_id,
        transfer_id: null,
        payee: null,
      });
    } else {
      await db.deleteTransaction({ id: transaction.transfer_id });
    }
  }
  await db.updateTransaction({ id: transaction.id, transfer_id: null });
  return { id: transaction.id, transfer_id: null };
}

export async function updateTransfer(transaction, transferredAccount) {
  const payee = await getPayee(transaction.account);

  await db.updateTransaction({
    id: transaction.transfer_id,
    account: transferredAccount,
    // Make sure to update the payee on the other side in case the
    // user moved this transaction into another account
    payee: payee.id,
    notes: transaction.notes,
    amount: -transaction.amount,
    schedule: transaction.schedule,
  });

  const categoryCleared = await clearCategory(transaction, transferredAccount);
  if (categoryCleared) {
    return { id: transaction.id, category: null };
  }
}

export async function onInsert(transaction) {
  const transferredAccount = await getTransferredAccount(transaction);

  if (transferredAccount) {
    return addTransfer(transaction, transferredAccount);
  }
}

export async function onDelete(transaction) {
  if (transaction.transfer_id) {
    await removeTransfer(transaction);
  }
}

export async function onUpdate(transaction) {
  const transferredAccount = await getTransferredAccount(transaction);

  if (transaction.is_parent) {
    return removeTransfer(transaction);
  }

  if (transferredAccount && !transaction.transfer_id) {
    return addTransfer(transaction, transferredAccount);
  }

  if (!transferredAccount && transaction.transfer_id) {
    return removeTransfer(transaction);
  }

  if (transferredAccount && transaction.transfer_id) {
    return updateTransfer(transaction, transferredAccount);
  }
}

// Prepare both legs before the source can be committed. Keep counterpart
// writes out of the caller's added list (imports return source ids only).
export async function planTransfers(
  rows: Map<string, NewTransaction>,
  patches: Partial<NewTransaction>[],
  accounts: db.DbAccount[],
) {
  const planned = new Set<string>();
  const writes: (() => Promise<string | void>)[] = [];
  if (!rows.size) return { planned, writes };
  const payees = await db.all<db.DbViewPayee>(
    'SELECT id, transfer_acct FROM v_payees WHERE transfer_acct IS NOT NULL',
  );
  const destinations = new Map(payees.map(p => [p.id, p.transfer_acct]));
  const byAccount = new Map(accounts.map(a => [a.id, a]));
  const changes = new Map(patches.map(p => [p.id, p]));
  for (const [id, row] of rows) {
    const target = destinations.get(row.payee);
    if (!target || row.is_parent || planned.has(id)) continue;
    const from = byAccount.get(row.account);
    const to = byAccount.get(target);
    const existing =
      row.transfer_id &&
      (rows.get(row.transfer_id) ?? (await db.getTransaction(row.transfer_id)));
    if (!from?.currency && !to?.currency && existing?.native_amount == null) {
      continue;
    }
    const keepsCurrency =
      existing && byAccount.get(existing.account)?.currency === to?.currency;
    if (existing?.is_child && !keepsCurrency) {
      throw new Error('foreign-move-unsupported');
    }
    const amount = -safeNumber(row.amount ?? 0);
    let native: number | undefined;
    if (to.currency) {
      const explicit = row.transfer_native_amount;
      native =
        from.currency === to.currency
          ? -row.native_amount
          : (explicit ??
            (keepsCurrency ? existing.native_amount : null) ??
            toNative(
              amount,
              getBudgetPrecision(),
              readAmountPrecision(String(to.currency_precision)),
              requireRate(to.currency, row.date),
            ));
      safeNumber(native);
    }

    const source = changes.get(id);
    if (from.offbudget === to.offbudget) source.category = null;
    planned.add(id);
    if (existing) {
      const other = {
        id: existing.id,
        account: target,
        payee: (await getPayee(row.account)).id,
        notes: row.notes,
        schedule: row.schedule,
        amount,
        ...((to.currency || !keepsCurrency) && {
          native_amount: native ?? null,
        }),
        ...(from.offbudget === to.offbudget && { category: null }),
      };
      planned.add(existing.id);
      const patch = changes.get(existing.id);
      if (
        existing.is_child &&
        (existing.amount !== amount ||
          (to.currency && existing.native_amount !== native))
      ) {
        throw new Error('split-amount-mismatch');
      }
      if (patch) Object.assign(patch, other);
      else writes.push(() => db.updateTransaction(other));
    } else {
      const other = await makeTransfer(row, target, native);
      const otherId = uuidv4();
      source.transfer_id = otherId;
      if (other.schedule) source.schedule = other.schedule;
      writes.push(() => db.insertTransaction({ ...other, id: otherId }));
    }
  }
  return { planned, writes };
}

export async function validateLinkedTransfers(
  rows: Map<string, NewTransaction>,
  accounts: db.DbAccount[],
) {
  if (!rows.size) return;
  const byAccount = new Map(accounts.map(a => [a.id, a]));
  for (const [, row] of rows) {
    if (!row.transfer_id) continue;
    const other =
      rows.get(row.transfer_id) ?? (await db.getTransaction(row.transfer_id));
    if (!other) continue;
    const from = byAccount.get(row.account);
    const to = byAccount.get(other.account);
    if (
      !from?.currency &&
      !to?.currency &&
      row.native_amount == null &&
      other.native_amount == null
    ) {
      continue;
    }
    if (safeNumber(row.amount ?? 0) + safeNumber(other.amount ?? 0) !== 0) {
      throw new Error('transfer-amount-mismatch');
    }
    if (
      from?.currency &&
      from.currency === to?.currency &&
      safeNumber(row.native_amount ?? 0) +
        safeNumber(other.native_amount ?? 0) !==
        0
    ) {
      throw new Error('transfer-native-mismatch');
    }
  }
}
