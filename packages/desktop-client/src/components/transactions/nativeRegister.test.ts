import * as connection from '@actual-app/core/platform/client/connection';
import type { TransactionEntity } from '@actual-app/core/types/models';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  balanced,
  nativeDiff,
  nativeRow,
  rowCurrencies,
  saveRegister,
  withDrafts,
} from './nativeRegister';

let sendMock: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  sendMock = vi
    .spyOn(connection, 'send')
    .mockResolvedValue({ added: [], updated: [], deleted: [] });
});

afterEach(() => {
  sendMock.mockRestore();
});

function row(overrides: Partial<TransactionEntity> = {}): TransactionEntity {
  return {
    id: 'tx-1',
    account: 'eur-acct',
    date: '2026-03-01',
    amount: -11000,
    native_amount: -10000,
    ...overrides,
  };
}

describe('nativeRegister', () => {
  it('diffs native edits, base overrides, and metadata edits cleanly', () => {
    const before = [nativeRow(row())];

    expect(
      nativeDiff(before, [{ ...before[0], notes: 'coffee' }]).updated,
    ).toEqual([{ id: 'tx-1', notes: 'coffee' }]);
    expect(
      nativeDiff(before, [{ ...before[0], amount: -20000 }]).updated,
    ).toEqual([{ id: 'tx-1', native_amount: -20000 }]);
    expect(
      nativeDiff(before, [{ ...before[0], _baseAmount: -11500 }]).updated,
    ).toEqual([{ id: 'tx-1', amount: -11500 }]);
  });

  it('rejects unbalanced foreign splits and merges unbalanced drafts', async () => {
    const parent = { ...nativeRow(row()), is_parent: true, amount: -10000 };
    const c1 = {
      ...nativeRow(row({ id: 'c1', amount: -6600, native_amount: -6000 })),
      is_child: true,
      parent_id: 'tx-1',
    };
    const c2 = {
      ...nativeRow(row({ id: 'c2', amount: -3300, native_amount: -3000 })),
      is_child: true,
      parent_id: 'tx-1',
    };

    expect(balanced([parent, c1, c2])).toBe(false);
    await expect(
      saveRegister('EUR', [parent, c1, c2], [parent, c1, c2], true),
    ).rejects.toThrow('split-native-mismatch');
    expect(sendMock).not.toHaveBeenCalled();

    const c2Balanced = { ...c2, amount: -4000 };
    expect(balanced([parent, c1, c2Balanced])).toBe(true);
    expect(
      withDrafts([parent, c1, c2Balanced], {
        'tx-1': [parent, { ...c1, amount: -7000 }, c2Balanced],
      }).map(r => r.amount),
    ).toEqual([-10000, -7000, -4000]);
  });

  it('ensures cross-currency rates, skips fetch for explicit base or frozen metadata edits', async () => {
    const payees = [{ id: 'p-gbp', name: '', transfer_acct: 'gbp-acct' }];
    const accounts = [
      { id: 'eur-acct', name: 'EUR', currency: 'EUR' },
      { id: 'gbp-acct', name: 'GBP', currency: 'GBP' },
    ];
    const added = [
      {
        id: 'new-1',
        account: 'eur-acct',
        date: '2026-03-01',
        amount: -10000,
        payee: 'p-gbp',
      },
    ];
    const extra = rowCurrencies(added, payees, accounts, 'EUR');
    expect(extra).toEqual(['GBP']);

    await saveRegister('EUR', [], added, true, extra);
    expect(sendMock).toHaveBeenNthCalledWith(1, 'exchange-rates/ensure', {
      pairs: [
        { quoteCurrency: 'EUR', date: '2026-03-01' },
        { quoteCurrency: 'GBP', date: '2026-03-01' },
      ],
    });

    sendMock.mockClear();
    await saveRegister(
      'EUR',
      [],
      [{ ...added[0], id: 'new-2', payee: undefined, _baseAmount: -11500 }],
      false,
    );
    expect(sendMock).toHaveBeenCalledTimes(1);
    expect(sendMock).toHaveBeenCalledWith(
      'transactions-batch-update',
      expect.objectContaining({
        added: [
          expect.objectContaining({ native_amount: -10000, amount: -11500 }),
        ],
      }),
    );

    sendMock.mockClear();
    const parent = { ...nativeRow(row()), is_parent: true, amount: -10000 };
    const c1 = {
      ...nativeRow(row({ id: 'c1', amount: -5500, native_amount: -5000 })),
      is_child: true,
      parent_id: 'tx-1',
    };
    const c2 = { ...c1, id: 'c2' };
    await saveRegister(
      'EUR',
      [parent, c1, c2],
      [{ ...parent, date: '2026-03-05' }, c1, c2],
      true,
    );
    expect(sendMock).toHaveBeenCalledTimes(1);
    expect(sendMock).toHaveBeenCalledWith(
      'transactions-batch-update',
      expect.objectContaining({
        updated: [{ id: 'tx-1', date: '2026-03-05' }],
      }),
    );
  });
});
