import { type SyncedPrefs } from '../../types/prefs';
import * as db from '../db';

/**
 * Gets synced preferences from the database
 */
async function getSyncedPrefs(): Promise<SyncedPrefs> {
  const prefs = await db.all<{ id: string; value: string }>(
    'SELECT id, value FROM preferences',
  );

  return prefs.reduce<SyncedPrefs>((carry, { value, id }) => {
    carry[id as keyof SyncedPrefs] = value;
    return carry;
  }, {});
}

/**
 * Checks if multi-currency support is enabled.
 * This checks both the experimental currency feature flag and the user setting.
 */
export async function isMultiCurrencyEnabled(): Promise<boolean> {
  const prefs = await getSyncedPrefs();
  const featureFlag = prefs['flags.currency'];
  const userSetting = prefs.enableMultiCurrency;

  return featureFlag === 'true' && userSetting === 'true';
}

/**
 * Gets the default currency code set by the user.
 * Falls back to USD if not set.
 */
export async function getDefaultCurrency(): Promise<string> {
  const prefs = await getSyncedPrefs();
  const defaultCurrency = prefs.defaultCurrencyCode;
  return defaultCurrency || 'USD';
}

/**
 * Gets the base currency for multi-currency calculations.
 * Falls back to USD if not set.
 */
export async function getBaseCurrency(): Promise<string> {
  const prefs = await getSyncedPrefs();
  const baseCurrency = prefs.baseCurrency;
  return baseCurrency || 'USD';
}

/**
 * Checks if currency symbols should be displayed.
 */
export async function shouldDisplayCurrencySymbol(): Promise<boolean> {
  const prefs = await getSyncedPrefs();
  const displaySetting = prefs.displayCurrencySymbol;
  return displaySetting === 'true';
}

/**
 * Gets the OpenExchangeRates App ID if configured.
 * Returns undefined if no App ID is set.
 */
export async function getOpenExchangeRatesAppId(): Promise<string | undefined> {
  const prefs = await getSyncedPrefs();
  return prefs.openExchangeRatesAppId;
}

/**
 * Gets the MempoolSpace base URL if configured.
 * Returns the default URL if no custom URL is set.
 * Appends /api/v1 to the base URL for API calls.
 */
export async function getMempoolSpaceBaseUrl(): Promise<string> {
  const prefs = await getSyncedPrefs();
  const baseUrl = prefs.mempoolSpaceBaseUrl || 'https://mempool.space';
  return `${baseUrl}/api/v1`;
}
