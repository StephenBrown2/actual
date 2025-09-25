import type { TransactionEntity } from '../types/models';

export function validForTransfer(
  fromTransaction: TransactionEntity,
  toTransaction: TransactionEntity,
) {
  if (
    // not already a transfer
    [fromTransaction, toTransaction].every(tran => tran.transfer_id == null) &&
    fromTransaction.account !== toTransaction.account && // belong to different accounts
    (fromTransaction.amount + toTransaction.amount === 0 || // amount must zero each other out
      // OR amounts cancel out after applying foreign exchange rates
      (fromTransaction.fx_rate_used != null &&
        fromTransaction.amount * fromTransaction.fx_rate_used +
          toTransaction.amount ===
          0) ||
      (toTransaction.fx_rate_used != null &&
        fromTransaction.amount +
          toTransaction.amount * toTransaction.fx_rate_used ===
          0))
  ) {
    return true;
  }
  return false;
}
