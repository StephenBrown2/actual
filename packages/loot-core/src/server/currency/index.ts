// Import for use in initialization function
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
  // Start periodic rate updates in the background
  try {
    await exchangeRateService.startPeriodicUpdate();
  } catch (error) {
    console.error('Failed to start currency rate updates:', error);
  }
}
