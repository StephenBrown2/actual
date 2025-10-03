import { logger } from '../../platform/server/log';

import { exchangeRateService } from './exchange-rates';

export {
  exchangeRateService,
  type ExchangeRateProvider,
  type ExchangeRateData,
} from './exchange-rates';
export {
  currencyConverter,
  CurrencyConverter,
  type CurrencyConversion,
} from './converter';
export {
  isMultiCurrencyEnabled,
  getBaseCurrency,
  shouldDisplayCurrencySymbol,
} from './prefs';

// Initialize exchange rate updates when the module is loaded
export async function initializeCurrencyServices(): Promise<void> {
  // Only start periodic rate updates once a budget is loaded
  // For now, we skip the startup initialization and let it start
  // when getCurrencyExchangeRate is first called
  logger.log(
    'Currency services available, periodic updates will start when budget is loaded',
  );
}

/**
 * Gets the current OpenExchangeRates usage data for display in UI
 */
export function getOpenExchangeRatesUsage(): ReturnType<
  typeof exchangeRateService.getOpenExchangeRatesUsage
> {
  return exchangeRateService.getOpenExchangeRatesUsage();
}
