import { cryptoCurrencies } from '../../shared/currency';
import { ExchangeRateEntity } from '../../types/models/currency';
import * as db from '../db';

import { getExchangeRateApiKey, getCoinGeckoApiKey } from './prefs';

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

// ExchangeRate-API v6 response interfaces
interface ExchangeRateApiV6Response {
  result: 'success' | 'error';
  documentation?: string;
  terms_of_use?: string;
  time_last_update_unix?: number;
  time_last_update_utc?: string;
  time_next_update_unix?: number;
  time_next_update_utc?: string;
  base_code?: string;
  conversion_rates?: Record<string, number>;
  'error-type'?: string;
}

// ExchangeRate-API v6 historical response interfaces
interface ExchangeRateApiV6HistoricalResponse {
  result: 'success' | 'error';
  documentation?: string;
  terms_of_use?: string;
  year?: number;
  month?: number;
  day?: number;
  base_code?: string;
  conversion_rates?: Record<string, number>;
  'error-type'?: string;
}

// CoinGecko API response interfaces
interface CoinGeckoCoin {
  id: string;
  symbol: string;
  name: string;
  platforms?: Record<string, string>;
}

interface CoinGeckoPriceResponse {
  [coinId: string]: {
    [currency: string]: number;
  };
}

// ExchangeRate-API.com provider - requires API key (v4 API deprecated)
// Uses v6 API with API key, supports historical rates
// API key is required for all requests
class ExchangeRateApiProvider implements ExchangeRateProvider {
  name = 'exchangerate-api';
  supportsHistory = true; // Supports history with API key

  private baseUrl = 'https://v6.exchangerate-api.com/v6';
  private apiKey?: string;

  /**
   * @param apiKey API key for ExchangeRate-API.com (required)
   */
  constructor(apiKey?: string) {
    this.apiKey = apiKey;
  }

  async fetchRates(
    baseCurrency: string,
    targetCurrencies: string[],
  ): Promise<ExchangeRateData[]> {
    if (!this.apiKey) {
      console.warn(
        'ExchangeRate-API requires an API key. Please configure exchangeRateApiKey preference.',
      );
      return [];
    }

    try {
      // Use v6 API with API key
      const url = `${this.baseUrl}/${this.apiKey}/latest/${baseCurrency}`;
      const response = await fetch(url);
      const data = (await response.json()) as ExchangeRateApiV6Response;

      // Handle API errors
      if (data.result === 'error') {
        throw new Error(`ExchangeRate-API error: ${data['error-type']}`);
      }

      if (!data.conversion_rates) {
        throw new Error('Invalid response from ExchangeRate-API v6');
      }

      const today = new Date().toISOString().split('T')[0];
      const results: ExchangeRateData[] = [];

      for (const targetCurrency of targetCurrencies) {
        if (targetCurrency === baseCurrency) {
          results.push({
            from_currency: baseCurrency,
            to_currency: targetCurrency,
            rate: 1.0,
            date: today,
            source: this.name,
          });
        } else if (data.conversion_rates[targetCurrency]) {
          results.push({
            from_currency: baseCurrency,
            to_currency: targetCurrency,
            rate: data.conversion_rates[targetCurrency],
            date: today,
            source: this.name,
          });
        }
      }

      return results;
    } catch (error) {
      console.error('Failed to fetch rates from ExchangeRate-API:', error);
      return [];
    }
  }

  async fetchHistoricalRate(
    from: string,
    to: string,
    date: string,
  ): Promise<number | null> {
    if (!this.apiKey) {
      console.warn('Historical rates require an API key for ExchangeRate-API');
      return null;
    }

    try {
      // Parse date (expected format: YYYY-MM-DD)
      const [year, month, day] = date.split('-');

      // v6 API expects month/day without leading zeros
      const monthNum = parseInt(month, 10);
      const dayNum = parseInt(day, 10);

      const url = `${this.baseUrl}/${this.apiKey}/history/${from}/${year}/${monthNum}/${dayNum}`;
      const response = await fetch(url);
      const data =
        (await response.json()) as ExchangeRateApiV6HistoricalResponse;

      // Handle API errors
      if (data.result === 'error') {
        if (data['error-type'] === 'no-data-available') {
          console.warn(`No historical data available for ${date}`);
          return null;
        }
        throw new Error(`ExchangeRate-API error: ${data['error-type']}`);
      }

      if (!data.conversion_rates || !data.conversion_rates[to]) {
        console.warn(`No rate available for ${from} -> ${to} on ${date}`);
        return null;
      }

      return data.conversion_rates[to];
    } catch (error) {
      console.error(
        `Failed to fetch historical rate ${from} -> ${to} for ${date}:`,
        error,
      );
      return null;
    }
  }
}

// CoinGecko API for crypto rates - requires API key
class CoinGeckoProvider implements ExchangeRateProvider {
  name = 'coingecko';
  supportsHistory = true;

  private baseUrl = 'https://api.coingecko.com/api/v3';
  private apiKey?: string;

  // Map currency codes to CoinGecko IDs
  private cryptoIdMap: Record<string, string> = {
    BTC: 'bitcoin',
    ETH: 'ethereum',
    LTC: 'litecoin',
    BCH: 'bitcoin-cash',
    XRP: 'ripple',
    ADA: 'cardano',
    DOT: 'polkadot',
  };

  /**
   * @param apiKey API key for CoinGecko API (required for Demo plan)
   */
  constructor(apiKey?: string) {
    this.apiKey = apiKey;
  }

  private getHeaders(): HeadersInit {
    const headers: HeadersInit = {
      accept: 'application/json',
    };

    if (this.apiKey) {
      headers['x-cg-demo-api-key'] = this.apiKey;
    }

    return headers;
  }

  /**
   * Optionally update the crypto ID mapping by fetching the full coins list from CoinGecko
   * This can be called to support additional cryptocurrencies beyond the hardcoded ones
   */
  async updateCryptoIdMapping(): Promise<void> {
    if (!this.apiKey) {
      console.warn('CoinGecko API key required to fetch coins list');
      return;
    }

    try {
      const response = await fetch(`${this.baseUrl}/coins/list`, {
        headers: this.getHeaders(),
      });
      const coins = (await response.json()) as CoinGeckoCoin[];

      // Update mapping for known crypto currencies
      for (const coin of coins) {
        const upperSymbol = coin.symbol.toUpperCase();
        if (cryptoCurrencies.some(c => c.isoCode === upperSymbol)) {
          this.cryptoIdMap[upperSymbol] = coin.id;
        }
      }

      console.log(
        'Updated CoinGecko crypto ID mapping with',
        coins.length,
        'coins',
      );
    } catch (error) {
      console.error('Failed to fetch CoinGecko coins list:', error);
    }
  }

  async fetchRates(
    baseCurrency: string,
    targetCurrencies: string[],
  ): Promise<ExchangeRateData[]> {
    if (!this.apiKey) {
      console.warn(
        'CoinGecko API requires an API key. Please configure coinGeckoApiKey preference.',
      );
      return [];
    }

    const cryptoTargets = targetCurrencies.filter(curr =>
      cryptoCurrencies.some(c => c.isoCode === curr),
    );

    if (cryptoTargets.length === 0) {
      return [];
    }

    try {
      const ids = cryptoTargets
        .map(curr => this.cryptoIdMap[curr])
        .filter(Boolean)
        .join(',');

      const vsCurrency = baseCurrency.toLowerCase();
      const response = await fetch(
        `${this.baseUrl}/simple/price?ids=${ids}&vs_currencies=${vsCurrency}`,
        {
          headers: this.getHeaders(),
        },
      );
      const data = (await response.json()) as CoinGeckoPriceResponse;

      const today = new Date().toISOString().split('T')[0];
      const results: ExchangeRateData[] = [];

      for (const targetCurrency of cryptoTargets) {
        const coinId = this.cryptoIdMap[targetCurrency];
        if (coinId && data[coinId] && data[coinId][vsCurrency]) {
          results.push({
            from_currency: baseCurrency,
            to_currency: targetCurrency,
            rate: data[coinId][vsCurrency],
            date: today,
            source: this.name,
          });
        }
      }

      return results;
    } catch (error) {
      console.error('Failed to fetch crypto rates from CoinGecko:', error);
      return [];
    }
  }

  async fetchHistoricalRate(
    _from: string,
    _to: string,
    _date: string,
  ): Promise<number | null> {
    // For historical crypto rates - implement if needed
    return null;
  }
}

// Mempool.space API for multiple currency rates (free, no auth required)
// Provides current rates for major fiat currencies relative to Bitcoin, which allows cross-currency calculations
// Also supports historical rates for all supported currencies using exchangeRates data
class MempoolSpaceProvider implements ExchangeRateProvider {
  name = 'mempool.space';
  supportsHistory = true;

  private baseUrl = 'https://mempool.space/api/v1';

  async fetchRates(
    baseCurrency: string,
    targetCurrencies: string[],
  ): Promise<ExchangeRateData[]> {
    try {
      const response = await fetch(`${this.baseUrl}/prices`);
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
      console.error('Failed to fetch rates from mempool.space:', error);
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

      const response = await fetch(
        `${this.baseUrl}/historical-price?currency=${primaryCurrency}&timestamp=${timestamp}`,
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
        return exchangeRates[usdToTargetKey] ? btcPriceUSD * exchangeRates[usdToTargetKey] : null;
      }
      if (from !== 'BTC' && to === 'BTC') {
        const usdToFromKey = `USD${from}`;
        return exchangeRates[usdToFromKey] ? 1 / (btcPriceUSD * exchangeRates[usdToFromKey]) : null;
      }

      // Handle cross-currency conversions (neither is BTC)
      if (from === 'USD') {
        const usdToTargetKey = `USD${to}`;
        return exchangeRates[usdToTargetKey] || null;
      }
      if (to === 'USD') {
        const usdToFromKey = `USD${from}`;
        return exchangeRates[usdToFromKey] ? 1 / exchangeRates[usdToFromKey] : null;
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
      console.error(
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
      const exchangeRateApiKey = await getExchangeRateApiKey();
      const coinGeckoApiKey = await getCoinGeckoApiKey();

      this.providers = [
        new ExchangeRateApiProvider(exchangeRateApiKey), // Requires API key (v4 API deprecated)
        new CoinGeckoProvider(coinGeckoApiKey), // Requires API key for crypto rates
        new MempoolSpaceProvider(), // Alternative for Bitcoin (no key required)
      ];

      if (!exchangeRateApiKey) {
        console.warn(
          'No ExchangeRate-API key configured. Traditional currency exchange rates will not be available. ' +
            'Please set the exchangeRateApiKey preference to enable fiat currency exchange rates.',
        );
      }

      if (!coinGeckoApiKey) {
        console.warn(
          'No CoinGecko API key configured. Cryptocurrency exchange rates from CoinGecko will not be available. ' +
            'Please set the coinGeckoApiKey preference to enable crypto currency exchange rates.',
        );
      }
    } catch (error) {
      console.error('Failed to initialize exchange rate providers:', error);
      // Fallback to default providers without API keys
      this.providers = [
        new ExchangeRateApiProvider(), // Will warn about missing API key
        new CoinGeckoProvider(), // Will warn about missing API key
        new MempoolSpaceProvider(),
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
        console.error(`Failed to fetch rates from ${provider.name}:`, error);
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
        console.error('Failed to start periodic rate updates:', error);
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
      console.error('Error in periodic update:', error);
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
}

export const exchangeRateService = new ExchangeRateService();
