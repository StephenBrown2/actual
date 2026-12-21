import * as db from '#server/db';
import { getCurrency } from '#shared/currencies';
import { getBudgetPrecision, readAmountPrecision } from '#shared/util';
import type { SyncedPrefs } from '#types/prefs';

function pref(id: keyof SyncedPrefs) {
  return db.firstSync<db.DbPreference>(
    'SELECT value FROM preferences WHERE id = ?',
    [id],
  )?.value;
}

export function getDefaultCurrencyCodeSync() {
  return pref('defaultCurrencyCode') ?? '';
}

export function isMulticurrencyAvailable() {
  return (
    pref('flags.currency') === 'true' &&
    pref('flags.multicurrency') === 'true' &&
    !!getCurrency(getDefaultCurrencyCodeSync()).code
  );
}

export function getAccountCurrencySync(accountId: string) {
  const account = db.firstSync<db.DbAccount>(
    'SELECT currency, currency_precision FROM accounts WHERE id = ?',
    [accountId],
  );
  if (!account) throw new Error(`Account not found: ${accountId}`);
  const base = getDefaultCurrencyCodeSync();
  const currencyCode = account.currency || base;
  const foreign = currencyCode !== base;
  if (foreign && account.currency_precision == null) {
    throw new Error(`Account ${accountId} has no recorded currency precision`);
  }
  const precision = foreign
    ? readAmountPrecision(String(account.currency_precision))
    : getBudgetPrecision();
  return { currencyCode, precision, foreign };
}

export function resolveAccountCurrencyInput(currency?: string | null) {
  if (!currency || currency === getDefaultCurrencyCodeSync()) return null;
  if (!isMulticurrencyAvailable()) throw new Error('multicurrency-unavailable');
  const { code, decimalPlaces } = getCurrency(currency);
  if (!code) throw new Error('currency-unsupported');
  return { currency, precision: decimalPlaces };
}
