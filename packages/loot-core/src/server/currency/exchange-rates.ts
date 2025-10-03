import { logger } from '../../platform/server/log';
import { cryptoCurrencies } from '../../shared/currency';
import { ExchangeRateEntity } from '../../types/models/currency';
import * as db from '../db';

import { getOpenExchangeRatesAppId, getMempoolSpaceBaseUrl } from './prefs';

export interface ExchangeRateProvider {
  name: string;
  fetchRates(
    baseCurrency: string,
    targetCurrencies: string[],
  ): Promise<ExchangeRateData[]>;
  supportsHistory: boolean;
  fetchHistoricalRate?(
    from: string,
    to: string,
    date: string,
  ): Promise<number | null>;
}

export interface ExchangeRateData {
  from_currency: string;
  to_currency: string;
  rate: number;
  date: string;
  source: string;
  timestamp?: string; // Optional provider-specific timestamp
}

// OpenExchangeRates API response interfaces
interface OpenExchangeRatesResponse {
  disclaimer?: string;
  license?: string;
  timestamp: number;
  base: string;
  rates: Record<string, number>;
}

// OpenExchangeRates error response interface
interface OpenExchangeRatesErrorResponse {
  error: true;
  status: number;
  message: string;
  description: string;
}

// OpenExchangeRates usage/plan response interface
interface OpenExchangeRatesUsageResponse {
  status: number;
  data: {
    app_id: string;
    status: string;
    plan: {
      name: string;
      quota: string;
      update_frequency: string;
      features: {
        base: boolean;
        symbols: boolean;
        experimental: boolean;
        'time-series': boolean;
        convert: boolean;
        'bid-ask': boolean;
        ohlc: boolean;
        spot: boolean;
      };
    };
    usage: {
      requests: number;
      requests_quota: number;
      requests_remaining: number;
      days_elapsed: number;
      days_remaining: number;
      daily_average: number;
    };
  };
}

// OpenExchangeRates provider - requires App ID
// Supports both current and historical rates
class OpenExchangeRatesProvider implements ExchangeRateProvider {
  name = 'openexchangerates';
  supportsHistory = true;

  private baseUrl = 'https://openexchangerates.org/api';
  private appId?: string;
  private planFeatures?: {
    base: boolean;
  };
  private usageData?: {
    planName: string;
    quota: string;
    requests: number;
    requestsQuota: number;
    requestsRemaining: number;
    daysRemaining: number;
    dailyAverage: number;
  };

  /**
   * @param appId App ID for OpenExchangeRates (required)
   */
  constructor(appId?: string) {
    this.appId = appId;
  }

  /**
   * Fetches the user's plan features and usage data.
   * This does not count against the API quota, so it's called after each API request.
   * Note: All plans (including free) support the 'symbols' parameter.
   * Only paid plans support custom 'base' currency.
   */
  private async fetchPlanFeatures(): Promise<void> {
    if (!this.appId) {
      this.usageData = undefined;
      return;
    }

    try {
      const response = await fetch(
        `${this.baseUrl}/usage.json?app_id=${this.appId}`,
      );
      const data = (await response.json()) as
        | OpenExchangeRatesUsageResponse
        | OpenExchangeRatesErrorResponse;

      // Check if it's an error response
      if ('error' in data && data.error) {
        logger.error(
          'Failed to fetch OpenExchangeRates plan features:',
          data.message,
        );
        // Clear cached data on error (invalid App ID)
        this.planFeatures = {
          base: false,
        };
        this.usageData = undefined;
        return;
      }

      const successData = data as OpenExchangeRatesUsageResponse;
      if (successData.status === 200 && successData.data?.plan?.features) {
        this.planFeatures = {
          base: successData.data.plan.features.base,
        };

        // Store usage data for display in UI
        this.usageData = {
          planName: successData.data.plan.name,
          quota: successData.data.plan.quota,
          requests: successData.data.usage.requests,
          requestsQuota: successData.data.usage.requests_quota,
          requestsRemaining: successData.data.usage.requests_remaining,
          daysRemaining: successData.data.usage.days_remaining,
          dailyAverage: successData.data.usage.daily_average,
        };
      } else {
        // Default to free plan features if we can't fetch
        this.planFeatures = {
          base: false,
        };
        this.usageData = undefined;
      }
    } catch (error) {
      logger.error('Failed to fetch OpenExchangeRates plan features:', error);
      // Default to free plan features on error and clear usage data
      this.planFeatures = {
        base: false,
      };
      this.usageData = undefined;
    }
  }

  /**
   * Gets the current usage data for display in UI
   * Fetches fresh data from the API to ensure accuracy
   */
  async getUsageData(): Promise<typeof this.usageData> {
    // Fetch fresh plan features and usage data
    await this.fetchPlanFeatures();
    return this.usageData;
  }

  async fetchRates(
    baseCurrency: string,
    targetCurrencies: string[],
  ): Promise<ExchangeRateData[]> {
    if (!this.appId) {
      return [];
    }

    // Ensure we know the plan features
    await this.fetchPlanFeatures();

    try {
      // Build URL with app_id and conditional parameters based on plan features
      let url = `${this.baseUrl}/latest.json?app_id=${this.appId}`;

      // Only include base parameter if the plan supports it
      if (this.planFeatures?.base && baseCurrency !== 'USD') {
        url += `&base=${baseCurrency}`;
      }

      // All plans support symbols parameter, so include it when we have target currencies
      if (targetCurrencies.length > 0) {
        const symbols = targetCurrencies.join(',');
        url += `&symbols=${symbols}`;
      }

      const response = await fetch(url);
      const data = await response.json();

      // Check for API errors
      if (data.error) {
        const errorData = data as OpenExchangeRatesErrorResponse;
        logger.error(
          `OpenExchangeRates API error: ${errorData.message} - ${errorData.description}`,
        );
        return [];
      }

      const ratesData = data as OpenExchangeRatesResponse;

      // Convert timestamp to date string
      const rateDate = new Date(ratesData.timestamp * 1000)
        .toISOString()
        .split('T')[0];
      const timestampISO = new Date(ratesData.timestamp * 1000).toISOString();

      const results: ExchangeRateData[] = [];

      // If we're on a free plan and requested a non-USD base, we need to convert rates
      const actualBase = ratesData.base;
      const needsConversion = actualBase !== baseCurrency;

      for (const targetCurrency of targetCurrencies) {
        if (targetCurrency === baseCurrency) {
          results.push({
            from_currency: baseCurrency,
            to_currency: targetCurrency,
            rate: 1.0,
            date: rateDate,
            source: this.name,
            timestamp: timestampISO,
          });
        } else if (needsConversion) {
          // Convert from USD base to requested base
          // Formula: rate(base -> target) = rate(USD -> target) / rate(USD -> base)
          const usdToTarget = ratesData.rates[targetCurrency];
          const usdToBase = ratesData.rates[baseCurrency];

          if (usdToTarget && usdToBase) {
            results.push({
              from_currency: baseCurrency,
              to_currency: targetCurrency,
              rate: usdToTarget / usdToBase,
              date: rateDate,
              source: this.name,
              timestamp: timestampISO,
            });
          }
        } else if (ratesData.rates[targetCurrency]) {
          // Direct rate available
          results.push({
            from_currency: baseCurrency,
            to_currency: targetCurrency,
            rate: ratesData.rates[targetCurrency],
            date: rateDate,
            source: this.name,
            timestamp: timestampISO,
          });
        }
      }

      // Refresh usage data after successful API call (doesn't count against quota)
      await this.fetchPlanFeatures();

      return results;
    } catch (error) {
      logger.error('Failed to fetch rates from OpenExchangeRates:', error);
      return [];
    }
  }

  async fetchHistoricalRate(
    from: string,
    to: string,
    date: string,
  ): Promise<number | null> {
    if (!this.appId) {
      logger.warn('Historical rates require an App ID for OpenExchangeRates');
      return null;
    }

    // Ensure we know the plan features
    await this.fetchPlanFeatures();

    try {
      // Build historical URL with conditional parameters
      let url = `${this.baseUrl}/historical/${date}.json?app_id=${this.appId}`;

      // Only include base parameter if the plan supports it
      if (this.planFeatures?.base && from !== 'USD') {
        url += `&base=${from}`;
      }

      // All plans support symbols parameter
      url += `&symbols=${to}`;

      const response = await fetch(url);
      const data = await response.json();

      // Check for API errors
      if (data.error) {
        const errorData = data as OpenExchangeRatesErrorResponse;
        logger.warn(
          `OpenExchangeRates API error for ${date}: ${errorData.message}`,
        );
        return null;
      }

      const ratesData = data as OpenExchangeRatesResponse;

      // If we're on a free plan and requested a non-USD base, we need to convert
      const actualBase = ratesData.base;
      const needsConversion = actualBase !== from;

      if (needsConversion) {
        // Convert from USD base to requested base
        // Formula: rate(from -> to) = rate(USD -> to) / rate(USD -> from)
        const usdToTarget = ratesData.rates[to];
        const usdToFrom = ratesData.rates[from];

        if (usdToTarget && usdToFrom) {
          // Refresh usage data after successful API call (doesn't count against quota)
          await this.fetchPlanFeatures();
          return usdToTarget / usdToFrom;
        }
      } else if (ratesData.rates[to]) {
        // Direct rate available
        // Refresh usage data after successful API call (doesn't count against quota)
        await this.fetchPlanFeatures();
        return ratesData.rates[to];
      }

      logger.warn(`No rate available for ${from} -> ${to} on ${date}`);
      return null;
    } catch (error) {
      logger.error(
        `Failed to fetch historical rate ${from} -> ${to} for ${date}:`,
        error,
      );
      return null;
    }
  }
}

// Mempool.space API for multiple currency rates (free, no auth required)
// Provides current rates for major fiat currencies relative to Bitcoin, which allows cross-currency calculations
// Also supports historical rates for all supported currencies using exchangeRates data
class MempoolSpaceProvider implements ExchangeRateProvider {
  name = 'mempool.space';
  supportsHistory = true;

  private async getBaseUrl(): Promise<string> {
    return await getMempoolSpaceBaseUrl();
  }

  async fetchRates(
    baseCurrency: string,
    targetCurrencies: string[],
  ): Promise<ExchangeRateData[]> {
    try {
      const baseUrl = await this.getBaseUrl();
      const response = await fetch(`${baseUrl}/prices`);
      const data = await response.json();

      // Convert currencies to uppercase
      baseCurrency = baseCurrency.toUpperCase();
      targetCurrencies = targetCurrencies.map(curr => curr.toUpperCase());

      // Extract timestamp and convert to date string
      const timestamp = data.time ? data.time * 1000 : Date.now(); // Convert seconds to milliseconds
      const timestampISO = new Date(timestamp).toISOString();
      const rateDate = timestampISO.split('T')[0];

      const results: ExchangeRateData[] = [];

      // Check if base currency is available in the data
      const baseRate = data[baseCurrency];

      for (const targetCurrency of targetCurrencies) {
        if (targetCurrency === baseCurrency) {
          continue; // Skip same currency - handled elsewhere
        }

        const targetRate = data[targetCurrency];

        if (baseRate && targetRate) {
          // Both currencies are available - calculate cross rate
          // All rates in data are relative to BTC, so we need to calculate the ratio
          const crossRate = targetRate / baseRate;
          results.push({
            from_currency: baseCurrency,
            to_currency: targetCurrency,
            rate: crossRate,
            date: rateDate,
            source: this.name,
            timestamp: timestampISO,
          });
        } else if (baseCurrency === 'BTC' && targetRate) {
          // BTC as base currency - direct conversion
          results.push({
            from_currency: baseCurrency,
            to_currency: targetCurrency,
            rate: targetRate,
            date: rateDate,
            source: this.name,
            timestamp: timestampISO,
          });
        } else if (targetCurrency === 'BTC' && baseRate) {
          // BTC as target currency - inverse conversion
          results.push({
            from_currency: baseCurrency,
            to_currency: targetCurrency,
            rate: 1 / baseRate,
            date: rateDate,
            source: this.name,
            timestamp: timestampISO,
          });
        }
      }

      return results;
    } catch (error) {
      logger.error('Failed to fetch rates from mempool.space:', error);
      return [];
    }
  }

  async fetchHistoricalRate(
    from: string,
    to: string,
    date: string,
  ): Promise<number | null> {
    try {
      // Convert currencies to uppercase
      from = from.toUpperCase();
      to = to.toUpperCase();

      const targetDate = new Date(date);
      // Set to noon on the given date
      targetDate.setHours(12, 0, 0, 0);
      const timestamp = Math.floor(targetDate.getTime() / 1000);

      // Try to fetch the specific currency first to get direct Bitcoin conversion
      let primaryCurrency = 'USD';
      if (from !== 'USD' && from !== 'BTC') {
        primaryCurrency = from;
      } else if (to !== 'USD' && to !== 'BTC') {
        primaryCurrency = to;
      }

      const baseUrl = await this.getBaseUrl();
      const response = await fetch(
        `${baseUrl}/historical-price?currency=${primaryCurrency}&timestamp=${timestamp}`,
      );
      const data = await response.json();

      if (!data.prices || data.prices.length === 0) {
        return null;
      }

      // Extract price data
      const priceData = data.prices[0];
      const exchangeRates = data.exchangeRates || {};

      // Get Bitcoin price in USD from the prices array
      const btcPriceUSD = priceData.USD;

      // Handle direct Bitcoin conversions from prices array
      if (from === 'BTC' && priceData[to]) {
        return priceData[to];
      }
      if (to === 'BTC' && priceData[from]) {
        return 1 / priceData[from];
      }

      // Handle USD conversions
      if (from === 'BTC' && to === 'USD') {
        return btcPriceUSD;
      }
      if (from === 'USD' && to === 'BTC') {
        return 1 / btcPriceUSD;
      }

      // Handle conversions using exchange rates
      if (from === 'BTC' && to !== 'USD') {
        const usdToTargetKey = `USD${to}`;
        return exchangeRates[usdToTargetKey]
          ? btcPriceUSD * exchangeRates[usdToTargetKey]
          : null;
      }
      if (from !== 'BTC' && to === 'BTC') {
        const usdToFromKey = `USD${from}`;
        return exchangeRates[usdToFromKey]
          ? 1 / (btcPriceUSD * exchangeRates[usdToFromKey])
          : null;
      }

      // Handle cross-currency conversions (neither is BTC)
      if (from === 'USD') {
        const usdToTargetKey = `USD${to}`;
        return exchangeRates[usdToTargetKey] || null;
      }
      if (to === 'USD') {
        const usdToFromKey = `USD${from}`;
        return exchangeRates[usdToFromKey]
          ? 1 / exchangeRates[usdToFromKey]
          : null;
      }

      // Cross-currency conversion (neither is USD or BTC)
      const usdToFromKey = `USD${from}`;
      const usdToTargetKey = `USD${to}`;

      if (exchangeRates[usdToFromKey] && exchangeRates[usdToTargetKey]) {
        // Convert: from -> USD -> to
        return exchangeRates[usdToTargetKey] / exchangeRates[usdToFromKey];
      }

      return null;
    } catch (error) {
      logger.error(
        `Failed to fetch historical rate ${from} -> ${to} for ${date} from mempool.space:`,
        error,
      );
      return null;
    }
  }
}

class ExchangeRateService {
  private providers: ExchangeRateProvider[] = [];
  private periodicUpdatesStarted = false;

  async initializeProviders(): Promise<void> {
    try {
      const openExchangeRatesAppId = await getOpenExchangeRatesAppId();

      this.providers = [
        new OpenExchangeRatesProvider(openExchangeRatesAppId), // Primary provider for fiat and crypto rates
        new MempoolSpaceProvider(), // Fallback for Bitcoin and cross-currency rates (no key required)
      ];

      if (!openExchangeRatesAppId) {
        logger.warn(
          'No OpenExchangeRates App ID configured. Exchange rates will be limited to mempool.space data. ' +
            'Please set the openExchangeRatesAppId preference to enable full exchange rate support. ' +
            'Sign up for a free account at https://openexchangerates.org/signup',
        );
      }
    } catch (error) {
      logger.error('Failed to initialize exchange rate providers:', error);
      // Fallback to default providers without API keys
      this.providers = [
        new OpenExchangeRatesProvider(), // Will return empty results without App ID
        new MempoolSpaceProvider(), // Free fallback
      ];
    }
  }

  async fetchAndCacheRates(
    baseCurrency: string,
    targetCurrencies: string[],
  ): Promise<void> {
    // Ensure providers are initialized
    if (this.providers.length === 0) {
      await this.initializeProviders();
    }

    const fallbackTimestamp = new Date().toISOString();

    for (const provider of this.providers) {
      try {
        const rates = await provider.fetchRates(baseCurrency, targetCurrencies);

        for (const rateData of rates) {
          await this.cacheRate({
            ...rateData,
            timestamp: rateData.timestamp || fallbackTimestamp,
          });
        }
      } catch (error) {
        logger.error(`Failed to fetch rates from ${provider.name}:`, error);
      }
    }
  }

  private async cacheRate(
    rateData: ExchangeRateData & { timestamp: string },
  ): Promise<void> {
    const id = `${rateData.from_currency}-${rateData.to_currency}-${rateData.date}`;

    await db.runQuery(
      'INSERT OR REPLACE INTO exchange_rates (id, from_currency, to_currency, rate, date, timestamp, source) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [
        id,
        rateData.from_currency,
        rateData.to_currency,
        rateData.rate,
        rateData.date,
        rateData.timestamp,
        rateData.source,
      ],
    );
  }

  async getRate(
    fromCurrency: string,
    toCurrency: string,
    date?: string,
  ): Promise<number | null> {
    if (fromCurrency === toCurrency) {
      return 1.0;
    }

    // Start periodic updates if not already started
    if (!this.periodicUpdatesStarted) {
      this.periodicUpdatesStarted = true;
      // Start updates in the background without waiting
      this.startPeriodicUpdate().catch(error => {
        logger.error('Failed to start periodic rate updates:', error);
        this.periodicUpdatesStarted = false; // Reset flag on failure
      });
    }

    const targetDate = date || new Date().toISOString().split('T')[0];

    // Try to get cached rate
    const cachedRate = await db.first<ExchangeRateEntity>(
      `SELECT * FROM exchange_rates
       WHERE from_currency = ? AND to_currency = ? AND date = ?
       ORDER BY timestamp DESC
       LIMIT 1`,
      [fromCurrency, toCurrency, targetDate],
    );

    if (cachedRate) {
      // Check if rate is fresh (less than 1 day old for fiat, 15 minutes for crypto)
      const now = new Date();
      const rateTime = new Date(cachedRate.timestamp);
      const ageLimitMs =
        this.isCrypto(fromCurrency) || this.isCrypto(toCurrency)
          ? 15 * 60 * 1000 // 15 minutes for crypto
          : 24 * 60 * 60 * 1000; // 1 day for fiat

      if (now.getTime() - rateTime.getTime() < ageLimitMs) {
        return cachedRate.rate;
      }
    }

    // Try to fetch fresh rate if it's for today
    if (targetDate === new Date().toISOString().split('T')[0]) {
      await this.fetchAndCacheRates(fromCurrency, [toCurrency]);

      // Try to get the newly cached rate
      const freshRate = await db.first<ExchangeRateEntity>(
        `SELECT * FROM exchange_rates
         WHERE from_currency = ? AND to_currency = ? AND date = ?
         ORDER BY timestamp DESC
         LIMIT 1`,
        [fromCurrency, toCurrency, targetDate],
      );

      if (freshRate) {
        return freshRate.rate;
      }
    }

    // Try reverse rate (1 / rate)
    const reverseRate = await db.first<ExchangeRateEntity>(
      `SELECT * FROM exchange_rates
       WHERE from_currency = ? AND to_currency = ? AND date = ?
       ORDER BY timestamp DESC
       LIMIT 1`,
      [toCurrency, fromCurrency, targetDate],
    );

    if (reverseRate && reverseRate.rate !== 0) {
      return 1 / reverseRate.rate;
    }

    return null;
  }

  private isCrypto(currencyCode: string): boolean {
    return cryptoCurrencies.some(c => c.isoCode === currencyCode);
  }

  async getUsedCurrencies(): Promise<string[]> {
    const accountCurrencies = await db.runQuery<{ currency: string }>(
      'SELECT DISTINCT currency FROM accounts WHERE currency IS NOT NULL AND tombstone = 0',
      [],
      true,
    );

    const transactionCurrencies = await db.runQuery<{
      original_currency: string;
    }>(
      'SELECT DISTINCT original_currency FROM transactions WHERE original_currency IS NOT NULL AND tombstone = 0',
      [],
      true,
    );

    const currencies = new Set<string>();
    accountCurrencies.forEach(
      row => row.currency && currencies.add(row.currency),
    );
    transactionCurrencies.forEach(
      row => row.original_currency && currencies.add(row.original_currency),
    );

    return Array.from(currencies);
  }

  async startPeriodicUpdate(): Promise<void> {
    try {
      // Get base currency from preferences
      const baseCurrency = await db.first<{ value: string }>(
        'SELECT value FROM preferences WHERE id = ?',
        ['baseCurrency'],
      );

      if (!baseCurrency) {
        // If no base currency set, wait and try again later
        setTimeout(() => this.startPeriodicUpdate(), 60000); // Wait 1 minute
        return;
      }

      const targetCurrencies = await this.getUsedCurrencies();

      if (targetCurrencies.length > 0) {
        await this.fetchAndCacheRates(baseCurrency.value, targetCurrencies);
      }

      // Schedule next update
      const nextUpdateDelay = this.getNextUpdateDelay();
      setTimeout(() => this.startPeriodicUpdate(), nextUpdateDelay);
    } catch (error) {
      logger.error('Error in periodic update:', error);
      // Wait longer before retrying on error
      setTimeout(() => this.startPeriodicUpdate(), 300000); // Wait 5 minutes
    }
  }

  private getNextUpdateDelay(): number {
    // Update every 15 minutes for crypto, hourly for fiat
    // This is a simplified approach - in production, you'd want more sophisticated scheduling
    return 15 * 60 * 1000; // 15 minutes
  }

  async addManualRate(
    fromCurrency: string,
    toCurrency: string,
    rate: number,
    date?: string,
  ): Promise<void> {
    const targetDate = date || new Date().toISOString().split('T')[0];
    const timestamp = new Date().toISOString();

    await this.cacheRate({
      from_currency: fromCurrency,
      to_currency: toCurrency,
      rate,
      date: targetDate,
      source: 'manual',
      timestamp,
    });
  }

  /**
   * Gets the OpenExchangeRates usage data for display in UI
   * Fetches fresh data from the API with the current App ID
   */
  async getOpenExchangeRatesUsage(): Promise<
    ReturnType<OpenExchangeRatesProvider['getUsageData']>
  > {
    // Always fetch fresh App ID from prefs to ensure we're using the latest value
    const currentAppId = await getOpenExchangeRatesAppId();

    // Create a temporary provider instance with the current App ID
    const tempProvider = new OpenExchangeRatesProvider(currentAppId);

    // Fetch and return usage data
    return await tempProvider.getUsageData();
  }
}

export const exchangeRateService = new ExchangeRateService();
