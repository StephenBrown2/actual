import { getCurrency, cryptoCurrencies } from '../../shared/currency';
import { ExchangeRateEntity } from '../../types/models/currency';
import * as db from '../db';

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
}

// Free tier of exchangerate-api.com (1500 requests/month)
class ExchangeRateApiProvider implements ExchangeRateProvider {
  name = 'exchangerate-api';
  supportsHistory = false;

  private baseUrl = 'https://api.exchangerate-api.com/v4/latest';

  async fetchRates(
    baseCurrency: string,
    targetCurrencies: string[],
  ): Promise<ExchangeRateData[]> {
    try {
      const response = await fetch(`${this.baseUrl}/${baseCurrency}`);
      const data = await response.json();

      if (!data.rates) {
        throw new Error('Invalid response from exchange rate API');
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
        } else if (data.rates[targetCurrency]) {
          results.push({
            from_currency: baseCurrency,
            to_currency: targetCurrency,
            rate: data.rates[targetCurrency],
            date: today,
            source: this.name,
          });
        }
      }

      return results;
    } catch (error) {
      console.error('Failed to fetch rates from exchangerate-api:', error);
      return [];
    }
  }
}

// CoinGecko API for crypto rates (free tier)
class CoinGeckoProvider implements ExchangeRateProvider {
  name = 'coingecko';
  supportsHistory = true;

  private baseUrl = 'https://api.coingecko.com/api/v3';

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

  async fetchRates(
    baseCurrency: string,
    targetCurrencies: string[],
  ): Promise<ExchangeRateData[]> {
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
      );
      const data = await response.json();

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
    from: string,
    to: string,
    date: string,
  ): Promise<number | null> {
    // For historical crypto rates - implement if needed
    return null;
  }
}

// Mempool.space API for Bitcoin rates (free, no auth required)
class MempoolSpaceProvider implements ExchangeRateProvider {
  name = 'mempool.space';
  supportsHistory = true;

  private baseUrl = 'https://mempool.space/api/v1';

  async fetchRates(
    baseCurrency: string,
    targetCurrencies: string[],
  ): Promise<ExchangeRateData[]> {
    // Only handle Bitcoin rates
    const bitcoinTargets = targetCurrencies.filter(curr => curr === 'BTC');
    const bitcoinBase = baseCurrency === 'BTC';

    if (bitcoinTargets.length === 0 && !bitcoinBase) {
      return [];
    }

    try {
      const response = await fetch(`${this.baseUrl}/prices`);
      const data = await response.json();

      const today = new Date().toISOString().split('T')[0];
      const results: ExchangeRateData[] = [];

      if (bitcoinBase) {
        // BTC as base currency - convert to target currencies
        for (const targetCurrency of targetCurrencies) {
          if (targetCurrency === 'BTC') {
            continue; // Skip BTC to BTC
          }

          const btcPrice = data[targetCurrency.toUpperCase()];
          if (btcPrice) {
            results.push({
              from_currency: 'BTC',
              to_currency: targetCurrency,
              rate: btcPrice,
              date: today,
              source: this.name,
            });
          }
        }
      } else {
        // BTC as target currency - convert from base currency
        for (const targetCurrency of bitcoinTargets) {
          const btcPrice = data[baseCurrency.toUpperCase()];
          if (btcPrice) {
            // Rate to convert FROM base currency TO BTC
            results.push({
              from_currency: baseCurrency,
              to_currency: 'BTC',
              rate: 1 / btcPrice,
              date: today,
              source: this.name,
            });
          }
        }
      }

      return results;
    } catch (error) {
      console.error('Failed to fetch Bitcoin rates from mempool.space:', error);
      return [];
    }
  }

  async fetchHistoricalRate(
    from: string,
    to: string,
    date: string,
  ): Promise<number | null> {
    // Only handle Bitcoin rates
    if (from !== 'BTC' && to !== 'BTC') {
      return null;
    }

    try {
      const targetDate = new Date(date);
      // Set to noon on the given date
      targetDate.setHours(12, 0, 0, 0);
      const timestamp = Math.floor(targetDate.getTime() / 1000);

      let currency: string;
      let isFromBtc = false;

      if (from === 'BTC') {
        currency = to;
        isFromBtc = true;
      } else {
        currency = from;
        isFromBtc = false;
      }

      const response = await fetch(
        `${this.baseUrl}/historical-price?currency=${currency.toUpperCase()}&timestamp=${timestamp}`,
      );
      const data = await response.json();

      if (data.prices && data.prices.length > 0) {
        const price = data.prices[0].USD; // Assuming USD price is returned

        if (isFromBtc) {
          // BTC to target currency
          return price;
        } else {
          // Target currency to BTC
          return 1 / price;
        }
      }

      return null;
    } catch (error) {
      console.error(
        'Failed to fetch historical Bitcoin rate from mempool.space:',
        error,
      );
      return null;
    }
  }
}

class ExchangeRateService {
  private providers: ExchangeRateProvider[] = [
    // new ExchangeRateApiProvider(), // Temporarily disabled - requires API key
    new CoinGeckoProvider(),
    new MempoolSpaceProvider(),
  ];

  private periodicUpdatesStarted = false;

  async fetchAndCacheRates(
    baseCurrency: string,
    targetCurrencies: string[],
  ): Promise<void> {
    const today = new Date().toISOString().split('T')[0];
    const timestamp = new Date().toISOString();

    for (const provider of this.providers) {
      try {
        const rates = await provider.fetchRates(baseCurrency, targetCurrencies);

        for (const rateData of rates) {
          await this.cacheRate({
            ...rateData,
            timestamp,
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
      // Check if rate is fresh (less than 1 hour old for fiat, 15 minutes for crypto)
      const now = new Date();
      const rateTime = new Date(cachedRate.timestamp);
      const ageLimitMs =
        this.isCrypto(fromCurrency) || this.isCrypto(toCurrency)
          ? 15 * 60 * 1000 // 15 minutes for crypto
          : 60 * 60 * 1000; // 1 hour for fiat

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
