import { v4 as uuidv4 } from 'uuid';

import * as db from '#server/db';
import { incrFetch } from '#server/db/util';
import { resolveRateSync } from '#server/exchange-rates/app';
import { getDefaultCurrencyCodeSync } from '#server/util/currency';
import { rateRatio, roundHalfAwayFromZero, toBase, toNative } from '#shared/fx';
import { currentDay } from '#shared/months';
import {
  getBudgetPrecision,
  readAmountPrecision,
  safeNumber,
} from '#shared/util';
import type { TransactionEntity } from '#types/models';

type Account = Pick<db.DbAccount, 'id' | 'currency' | 'currency_precision'>;
type Change = Partial<TransactionEntity> & { transfer_native_amount?: number };
export type NewTransaction = Change &
  Pick<TransactionEntity, 'account' | 'date'>;

export function requireRate(quoteCurrency: string, date: string) {
  let result = resolveRateSync({ quoteCurrency, date });
  const today = currentDay();
  // A date still to come has no rate yet, so it uses today's.
  if (result.status === 'unavailable' && date > today) {
    result = resolveRateSync({ quoteCurrency, date: today });
  }
  if (result.status === 'unavailable') throw new Error('rate-unavailable');
  return result.rate;
}

export function nativeToBase(
  account: Pick<Account, 'currency' | 'currency_precision'>,
  native: number,
  date: string,
) {
  if (!account.currency || account.currency_precision == null) {
    throw new Error('currency-unsupported');
  }
  return toBase(
    native,
    readAmountPrecision(String(account.currency_precision)),
    getBudgetPrecision(),
    requireRate(account.currency, date),
  );
}

type Child = { id: string; native_amount: number; amount?: number };

export function allocateSplitBases(
  parentBase: number,
  children: Child[],
  getRateRatio?: () => { native: bigint; base: bigint },
) {
  const total = children.reduce(
    (sum, c) => sum + BigInt(safeNumber(c.native_amount)),
    0n,
  );
  const base = BigInt(safeNumber(parentBase));
  if (children.length === 0) return [];

  // When all children have explicit base amounts, keep them if they sum to parentBase.
  if (children.every(c => c.amount != null)) {
    const explicit = children.map(c => safeNumber(c.amount!));
    if (explicit.reduce((sum, n) => sum + BigInt(n), 0n) !== base) {
      throw new Error('split-amount-mismatch');
    }
    return explicit;
  }

  // Use exact rate ratio when provided (handles both zero-net splits and
  // mixed-sign splits without scaling from a small rounded parent base);
  // otherwise allocate the user's explicit parent base proportionally.
  let denominator: bigint;
  let numeratorFor: (native: bigint) => bigint;
  if (getRateRatio) {
    if (!total && base !== 0n) throw new Error('split-amount-mismatch');
    const ratio = getRateRatio();
    denominator = ratio.native;
    numeratorFor = native => native * ratio.base;
  } else {
    if (!total) throw new Error('rate-unavailable');
    denominator = total < 0n ? -total : total;
    const signedBase = total < 0n ? -base : base;
    numeratorFor = native => signedBase * native;
  }

  // Compare signed residuals over a positive denominator. If we need
  // to take a rounded unit back, the lowest id keeps it on ties.
  const parts = children.map(({ id, native_amount }, index) => {
    const numerator = numeratorFor(BigInt(safeNumber(native_amount)));
    const units = roundHalfAwayFromZero(numerator, denominator);
    return {
      id,
      index,
      units,
      remainder: numerator - units * denominator,
    };
  });
  const amounts = parts.map(p => safeNumber(Number(p.units)));
  const delta = parts.reduce((n, p) => n - p.units, base);
  const direction = delta < 0n ? -1 : 1;
  const tie = direction * (base < 0n ? -1 : 1);
  parts.sort(
    (a, b) =>
      direction * Number(b.remainder - a.remainder) ||
      (a.id < b.id ? -tie : tie),
  );
  for (const { index } of parts.slice(0, Math.abs(Number(delta)))) {
    amounts[index] = safeNumber(amounts[index] + direction);
  }
  if (amounts.reduce((s, n) => s + BigInt(n), 0n) !== base) {
    throw new Error('split-amount-mismatch');
  }
  return amounts;
}

export function getTransactionsByIds(
  ids: string[],
): Promise<TransactionEntity[]> {
  return incrFetch(
    (query, params) => db.selectWithSchema('transactions', query, params),
    ids,
    'id',
    where => `SELECT * FROM v_transactions_internal WHERE ${where}`,
  );
}

function nativeAmount(row: Change) {
  if (row.native_amount == null) throw new Error('native-amount-required');
  return safeNumber(row.native_amount);
}

// Settle the caller's patches in place. The merged rows are also the
// pre-write view used to plan the other side of each transfer.
export async function settleNativeAmounts({
  added = [],
  updated = [],
  deleted = [],
  accounts,
}: {
  added?: NewTransaction[];
  updated?: Change[];
  deleted?: Pick<TransactionEntity, 'id'>[];
  accounts: Account[];
}) {
  const rows = new Map<string, NewTransaction>();
  for (const row of added) row.id ||= uuidv4();
  if (!accounts.some(a => a.currency)) {
    if ([...added, ...updated].some(t => t.native_amount != null)) {
      throw new Error('foreign-amount-on-domestic');
    }
    return rows;
  }
  const base = getDefaultCurrencyCodeSync();
  const byAccount = new Map(accounts.map(a => [a.id, a]));
  const stored = await getTransactionsByIds(
    [...updated, ...deleted].flatMap(t => t.id ?? []),
  );
  const previous = new Map(stored.map(t => [t.id, t]));
  const families = new Set<string>();
  const convertedParents = new Set<string>();
  const reallocateFamilies = new Set<string>();
  const removed = new Set(deleted.map(t => t.id));

  function currencyOf(accountId: string) {
    return byAccount.get(accountId)?.currency ?? base;
  }

  function accountRatio(row: NewTransaction) {
    const account = byAccount.get(row.account);
    if (!account?.currency || account.currency_precision == null) {
      throw new Error('currency-unsupported');
    }
    return {
      currency: account.currency,
      precision: readAmountPrecision(String(account.currency_precision)),
    };
  }

  // Moving to another currency keeps the base amount of every row in the family.
  const originalUpdates = [...updated];
  for (const patch of originalUpdates) {
    const old = patch.id ? previous.get(patch.id) : undefined;
    if (
      !old ||
      old.parent_id ||
      !patch.account ||
      currencyOf(old.account) === currencyOf(patch.account)
    ) {
      continue;
    }
    const row = { ...old, ...patch };
    const children: TransactionEntity[] = old.is_parent
      ? await db.selectWithSchema(
          'transactions',
          'SELECT * FROM v_transactions_internal_alive WHERE parent_id = ?',
          [old.id],
        )
      : [];
    const childPatches = children
      .filter(child => !removed.has(child.id))
      .map(child => {
        previous.set(child.id, child);
        let childPatch = updated.find(t => t.id === child.id);
        if (!childPatch) updated.push((childPatch = { id: child.id }));
        childPatch.account = row.account;
        childPatch.amount ??= child.amount;
        return childPatch;
      });
    if (currencyOf(row.account) === base) {
      for (const p of [patch, ...childPatches]) p.native_amount ??= null;
      continue;
    }
    if (patch.native_amount != null) continue;

    const { currency, precision } = accountRatio(row);
    const rate = requireRate(currency, row.date);
    const other = old.transfer_id
      ? await db.getTransaction(old.transfer_id)
      : null;
    patch.amount = row.amount;
    patch.native_amount =
      other?.native_amount != null &&
      other.amount === -row.amount &&
      currencyOf(other.account) === currency
        ? -other.native_amount
        : toNative(row.amount, getBudgetPrecision(), precision, rate);
    const ratio = rateRatio(rate, precision, getBudgetPrecision());
    allocateSplitBases(
      patch.native_amount,
      childPatches.map(p => ({ id: p.id!, native_amount: p.amount! })),
      () => ({ native: ratio.base, base: ratio.native }),
    ).forEach((native, i) => {
      childPatches[i].native_amount = native;
    });
  }

  const changes = [...added, ...updated];
  const patches = new Map(changes.map(t => [t.id, t]));
  for (const patch of [...changes, ...deleted]) {
    if (!patch.id) continue;
    const old = previous.get(patch.id);
    const row = { ...old, ...patch };
    if (!row.account || !row.date) continue;
    const currency = currencyOf(row.account);
    if (
      old?.parent_id &&
      currencyOf(old.account) !== currency &&
      patches.get(old.parent_id)?.account !== row.account
    ) {
      throw new Error('foreign-move-unsupported');
    }
    const full = { ...row, account: row.account, date: row.date };
    if (!removed.has(patch.id)) rows.set(patch.id, full);
    if (currency === base) {
      if (row.native_amount != null) {
        throw new Error('foreign-amount-on-domestic');
      }
      continue;
    }
    if (old?.parent_id) families.add(old.parent_id);
    if (row.parent_id) families.add(row.parent_id);
    if (removed.has(patch.id)) {
      if (old?.parent_id) reallocateFamilies.add(old.parent_id);
      continue;
    }
    if (row.is_parent) families.add(patch.id);
    const familyId = row.parent_id ?? (row.is_parent ? patch.id : undefined);
    const native = nativeAmount(row);
    const change = patches.get(patch.id);
    if (!change) continue;
    if (change.amount === null) throw new Error('amount-out-of-range');
    if (
      familyId &&
      (!old ||
        native !== old.native_amount ||
        (change.amount != null && change.amount !== old.amount))
    ) {
      reallocateFamilies.add(familyId);
    }
    if (change.amount != null) {
      safeNumber(change.amount);
    } else if (!old || native !== old.native_amount) {
      delete full.amount;
      if (!row.parent_id) {
        const other: NewTransaction | undefined = row.transfer_id
          ? ((await db.getTransaction(row.transfer_id)) ??
            added.find(t => t.id === row.transfer_id))
          : undefined;
        if (
          other &&
          other.amount != null &&
          !byAccount.get(other.account)?.currency &&
          (!old || row.payee === old.payee)
        ) {
          full.amount = -safeNumber(
            patches.get(other.id)?.amount ?? other.amount,
          );
        } else {
          full.amount =
            row.is_parent && native === 0
              ? 0
              : nativeToBase(
                  byAccount.get(full.account) ?? {},
                  native,
                  full.date,
                );
          if (row.is_parent) convertedParents.add(patch.id);
        }
        change.amount = full.amount;
      }
    }
  }

  if (!families.size) return rows;
  const familyRows = await incrFetch<TransactionEntity>(
    (query, params) => db.selectWithSchema('transactions', query, params),
    [...families],
    'coalesce(parent_id, id)',
    where => `SELECT * FROM v_transactions WHERE ${where}`,
  );
  const members = new Map<string, NewTransaction>(
    familyRows.map(t => [t.id, t]),
  );
  for (const [id, row] of rows) members.set(id, row);
  const groups = new Map<string, (Child & NewTransaction)[]>();
  for (const [id, row] of members) {
    const parent = row.parent_id;
    if (!parent || !families.has(parent) || removed.has(id)) continue;
    const children = groups.get(parent) ?? [];
    children.push({ ...row, id, native_amount: nativeAmount(row) });
    groups.set(parent, children);
  }
  for (const id of families) {
    if (removed.has(id)) continue;
    const parent = members.get(id);
    const children = groups.get(id) ?? [];
    if (!parent?.is_parent || parent.amount == null) {
      if (children.length) throw new Error('split-parent-required');
      continue;
    }
    if (
      children.reduce((sum, c) => sum + BigInt(c.native_amount), 0n) !==
      BigInt(nativeAmount(parent))
    ) {
      throw new Error('split-native-mismatch');
    }
    if (children.some(c => c.account !== parent.account)) {
      throw new Error('foreign-move-unsupported');
    }
    const needsAllocation =
      reallocateFamilies.has(id) || children.some(c => c.amount == null);
    if (!needsAllocation) {
      if (
        children.reduce((sum, c) => sum + BigInt(safeNumber(c.amount!)), 0n) !==
        BigInt(safeNumber(parent.amount))
      ) {
        throw new Error('split-amount-mismatch');
      }
      const patch = patches.get(id);
      if (patch?.error) patch.error = null;
      continue;
    }
    const explicitChildIds = new Set(
      children.filter(c => patches.get(c.id)?.amount != null).map(c => c.id),
    );
    const allExplicitChildren =
      children.length > 0 && explicitChildIds.size === children.length;
    const parentNative = nativeAmount(parent);
    const useRate = convertedParents.has(id) || parentNative === 0;
    const getRatio = useRate
      ? () => {
          const { currency, precision } = accountRatio(parent);
          return rateRatio(
            requireRate(currency, parent.date),
            precision,
            getBudgetPrecision(),
          );
        }
      : undefined;
    const bases = allocateSplitBases(
      parent.amount,
      children.map(c => ({
        id: c.id,
        native_amount: c.native_amount,
        ...(allExplicitChildren && { amount: patches.get(c.id)!.amount }),
      })),
      getRatio,
    );
    children.forEach((child, i) => {
      const amount = bases[i];
      const patch = patches.get(child.id);
      if (patch?.amount != null && patch.amount !== amount) {
        throw new Error('split-amount-mismatch');
      }
      if (child.amount === amount) return;
      if (patch) patch.amount = amount;
      else updated.push({ id: child.id, amount });
      rows.set(child.id, { ...child, amount });
    });
    const patch = patches.get(id);
    if (patch?.error) patch.error = null;
  }
  return rows;
}
