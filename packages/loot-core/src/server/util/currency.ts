import * as db from '#server/db';
import {
  amountToCurrencyInteger,
  amountToInteger,
  integerToAmount,
  integerToCurrencyAmount,
} from '#shared/util';

export async function getDefaultCurrencyCode(): Promise<string> {
  try {
    const row = await db.first<{ value: string }>(
      "SELECT value FROM preferences WHERE id = 'defaultCurrencyCode'",
    );
    return row?.value ?? '';
  } catch {
    return '';
  }
}

export async function setDefaultCurrencyCode(code: string): Promise<void> {
  await db.update('preferences', { id: 'defaultCurrencyCode', value: code });
}

export function getDefaultCurrencyCodeSync(): string {
  try {
    const row = db.firstSync<{ value: string }>(
      "SELECT value FROM preferences WHERE id = 'defaultCurrencyCode'",
    );
    return row?.value ?? '';
  } catch {
    return '';
  }
}

export function isCurrencyPrecisionEnabledSync(): boolean {
  try {
    const row = db.firstSync<{ value: string }>(
      "SELECT value FROM preferences WHERE id = 'flags.currencyPrecision'",
    );
    return row?.value === 'true';
  } catch {
    return false;
  }
}

export function displayAmountToInteger(amount: number): number {
  return isCurrencyPrecisionEnabledSync()
    ? amountToCurrencyInteger(amount, getDefaultCurrencyCodeSync())
    : amountToInteger(amount);
}

export function integerToDisplayAmount(amount: number): number {
  return isCurrencyPrecisionEnabledSync()
    ? integerToCurrencyAmount(amount, getDefaultCurrencyCodeSync())
    : integerToAmount(amount);
}
