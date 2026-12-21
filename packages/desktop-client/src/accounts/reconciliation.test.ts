import { aqlQuery } from '#queries/aqlQuery';
import * as bindings from '#spreadsheet/bindings';

import { finishReconciliation } from './reconciliation';

vi.mock('#queries/aqlQuery', () => ({
  aqlQuery: vi.fn(),
}));

test('uses account units for individual balances and budget units for combined balances', () => {
  for (const binding of [
    bindings.accountBalance,
    bindings.accountBalanceCleared,
    bindings.accountBalanceUncleared,
  ]) {
    expect(binding('yen').query.serialize().selectExpressions).toEqual([
      { result: { $sum: { $coalesce: ['$native_amount', '$amount'] } } },
    ]);
  }
  for (const binding of [
    bindings.allAccountBalance(),
    bindings.onBudgetAccountBalance(),
    bindings.offBudgetAccountBalance(),
    bindings.accountGroupBalance('group', false),
  ]) {
    expect(binding.query.serialize().selectExpressions).toEqual([
      { result: { $sum: '$amount' } },
    ]);
  }
});

describe('finishReconciliation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test('checks the same cleared balance the reconcile bar shows', async () => {
    vi.mocked(aqlQuery).mockResolvedValue({ data: 5000, dependencies: [] });

    await finishReconciliation('account-1', 5000, vi.fn());

    expect(aqlQuery).toHaveBeenCalledWith(
      bindings.accountBalanceCleared('account-1').query,
    );
  });

  test('locks and returns true when the entered balance matches the cleared balance', async () => {
    vi.mocked(aqlQuery).mockResolvedValue({ data: 5000, dependencies: [] });
    const lock = vi.fn();

    const didReconcile = await finishReconciliation('account-1', 5000, lock);

    expect(lock).toHaveBeenCalledTimes(1);
    expect(didReconcile).toBe(true);
  });

  test('does not lock and returns false when the entered balance differs', async () => {
    vi.mocked(aqlQuery).mockResolvedValue({ data: 5000, dependencies: [] });
    const lock = vi.fn();

    const didReconcile = await finishReconciliation('account-1', 4000, lock);

    expect(lock).not.toHaveBeenCalled();
    expect(didReconcile).toBe(false);
  });
});
