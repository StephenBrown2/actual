// @ts-strict-ignore

import * as connection from '#platform/server/connection';
import * as db from '#server/db';
import { whereIn } from '#server/db/util';
import { batchMessages } from '#server/sync';
import type { PayeeEntity, TransactionEntity } from '#types/models';

import { getTransactionsByIds, settleNativeAmounts } from './native';
import type { NewTransaction } from './native';
import * as rules from './transaction-rules';
import * as transfer from './transfer';

type TransactionUpdate = Omit<Partial<NewTransaction>, 'category'> & {
  // An omitted category leaves it unchanged. An explicit null clears it.
  category?: TransactionEntity['category'] | null;
};

async function idsWithChildren(ids: string[]) {
  const whereIds = whereIn(ids, 'parent_id');
  const rows = await db.all<Pick<db.DbViewTransactionInternal, 'id'>>(
    `SELECT id FROM v_transactions_internal WHERE ${whereIds}`,
  );
  const set = new Set(ids);
  for (const row of rows) {
    set.add(row.id);
  }
  return [...set];
}

export async function batchUpdateTransactions(
  {
    added = [],
    deleted,
    updated = [],
    learnCategories = false,
    detectOrphanPayees = true,
    runTransfers = true,
  }: {
    added?: NewTransaction[];
    updated?: TransactionUpdate[];
    deleted?: Pick<TransactionEntity, 'id'>[];
    learnCategories?: boolean;
    detectOrphanPayees?: boolean;
    runTransfers?: boolean;
  },
  createPayees?: () => Promise<void>,
) {
  added = added.map(t => ({ ...t }));
  updated = updated.map(t => ({ ...t }));
  const accounts = await db.getAccounts();
  const rows = await settleNativeAmounts({ added, updated, deleted, accounts });
  if (!runTransfers) {
    await transfer.validateLinkedTransfers(rows, accounts);
  }
  const { planned, writes } = await transfer.planTransfers(
    runTransfers ? rows : new Map(),
    [...added, ...updated],
    accounts,
  );
  for (const t of [...added, ...updated]) delete t.transfer_native_amount;

  // Track the ids of each type of transaction change (see below for why)
  let addedIds = [];
  const updatedIds = updated.map(u => u.id);
  const deletedIds = deleted
    ? await idsWithChildren(deleted.map(d => d.id))
    : [];

  const oldPayees = new Set<PayeeEntity['id']>();

  // We need to get all the payees of updated transactions _before_
  // making changes
  if (updated.length) {
    const descUpdatedIds = updated
      .filter(update => update.payee)
      .map(update => update.id);

    const transactions = await getTransactionsByIds(descUpdatedIds);

    for (let i = 0; i < transactions.length; i++) {
      oldPayees.add(transactions[i].payee);
    }
  }

  // Apply all the updates. We can batch this now! This is important
  // and makes bulk updates much faster
  await batchMessages(async () => {
    await createPayees?.();
    await Promise.all(writes.map(write => write()));
    if (added.length) {
      addedIds = await Promise.all(
        added.map(async t => {
          // Offbudget account transactions and parent transactions should not have categories.
          const account = accounts.find(acct => acct.id === t.account);
          if (t.is_parent || account?.offbudget === 1) {
            t.category = null;
          }
          return db.insertTransaction(t);
        }),
      );
    }

    if (deleted) {
      await Promise.all(
        // It's important to use `deletedIds` and not `deleted` here
        // because we've expanded it to include children above. The
        // inconsistency of the delete APIs is annoying and should
        // be fixed (it should only take an id)
        deletedIds.map(async id => {
          await db.deleteTransaction({ id });
        }),
      );
    }

    if (updated.length) {
      await Promise.all(
        updated.map(async t => {
          if (t.account) {
            // Moving transactions off budget should always clear the
            // category. Parent transactions should not have categories.
            const account = accounts.find(acct => acct.id === t.account);
            if (t.is_parent || account?.offbudget === 1) {
              t.category = null;
            }
          }

          await db.updateTransaction(t);
        }),
      );
    }
  });

  // Get all of the full transactions that were changed. This is
  // needed to run any cascading logic that depends on the full
  // transaction. Things like transfers, analyzing rule updates, and
  // more
  //
  // One read for all of them: on the web backend every query is a
  // separate lock/commit cycle against IndexedDB
  const changedTransactions = await getTransactionsByIds([
    ...new Set([...addedIds, ...updatedIds, ...deletedIds]),
  ]);
  const changedById = new Map(
    changedTransactions.map(transaction => [transaction.id, transaction]),
  );
  const pickTransactions = (ids: string[]) =>
    [...new Set(ids)]
      .map(id => changedById.get(id))
      .filter((transaction): transaction is TransactionEntity =>
        Boolean(transaction),
      );
  const allAdded = pickTransactions(addedIds);
  const allUpdated = pickTransactions(updatedIds);
  const allDeleted = pickTransactions(deletedIds);

  // Post-processing phase: first do any updates to transfers.
  // Transfers update the transactions and we need to return updates
  // to the client so that can apply them. Note that added
  // transactions just return the full transaction.
  const resultAdded = allAdded;
  const resultUpdated = allUpdated;
  let transfersUpdated: Partial<TransactionEntity>[];

  if (runTransfers) {
    await batchMessages(async () => {
      await Promise.all(
        allAdded.filter(t => !planned.has(t.id)).map(t => transfer.onInsert(t)),
      );

      // Return any updates from here
      transfersUpdated = (
        await Promise.all(
          allUpdated.map(async t => {
            if (planned.has(t.id)) return t;
            return (
              (await transfer.onUpdate(t)) ??
              (t.native_amount != null ? t : null)
            );
          }),
        )
      ).filter(Boolean);

      await Promise.all(allDeleted.map(t => transfer.onDelete(t)));
    });
  }

  if (learnCategories) {
    // Analyze any updated categories and update rules to learn from
    // the user's activity
    const ids = new Set(
      [...added, ...updated].filter(t => t.category).map(t => t.id),
    );
    await rules.updateCategoryRules(
      allAdded.concat(allUpdated).filter(trans => ids.has(trans.id)),
    );
  }

  if (detectOrphanPayees) {
    // Look for any orphaned payees and notify the user about merging
    // them

    if (updated.length) {
      const newPayeeIds = updated.map(u => u.payee).filter(Boolean);
      if (newPayeeIds.length > 0) {
        const allOrphaned = new Set(await db.getOrphanedPayees());

        const orphanedIds = [...oldPayees].filter(id => allOrphaned.has(id));

        if (orphanedIds.length > 0) {
          connection.send('orphaned-payees', {
            orphanedIds,
            updatedPayeeIds: newPayeeIds,
          });
        }
      }
    }
  }

  return {
    added: resultAdded,
    updated: runTransfers ? transfersUpdated : resultUpdated,
    deleted: allDeleted,
    errors: [...added, ...updated].flatMap(t => t._ruleErrors || []),
  };
}
