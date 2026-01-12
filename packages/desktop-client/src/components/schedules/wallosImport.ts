import type { ParsedWallosSubscription } from '@actual-app/core/server/importers/wallos';

/**
 * Payee name from Wallos fields. When `swapNameAndPayee` is false, uses Notes
 * when set else subscription name; when true, uses subscription name (legacy).
 */
export function wallosPayeeName(
  sub: Pick<ParsedWallosSubscription, 'name' | 'notes'>,
  swapNameAndPayee: boolean,
): string {
  if (swapNameAndPayee) {
    return sub.name;
  }
  const trimmedNotes = sub.notes?.trim();
  return trimmedNotes ? trimmedNotes : sub.name;
}

/**
 * Represents a Wallos subscription with UI state for import.
 * Extends ParsedWallosSubscription with fields for tracking user selections
 * and duplicate detection status during the import workflow.
 */
export type ImportedSubscription = ParsedWallosSubscription & {
  /** Name to use for the created schedule */
  scheduleName: string;
  /** The account selected for this subscription */
  selectedAccountId: string | null;
  /** The payee selected/matched for this subscription */
  selectedPayeeId: string | null;
  /** Name to use for creating a new payee if no existing payee matched */
  matchedPayeeName: string | null;
  /** Whether a potential duplicate schedule exists */
  isDuplicate: boolean;
};
