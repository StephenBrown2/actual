// Import for use in utility object
import { getCurrency, getCurrencyList } from './getCurrency';
import { MonetaryUnit, integerToMonetaryUnit } from './MonetaryUnit';

export {
  getCurrency,
  getCurrencyList,
  iso4217Currencies,
  cryptoCurrencies,
  allCurrencies,
  type Currency,
} from './getCurrency';
export {
  MonetaryUnit,
  integerToMonetaryUnit,
  type MonetaryUnitDisplayFormat,
} from './MonetaryUnit';

// Utility functions for compatibility with existing codebase
export function createMonetaryUnit(
  amount: number,
  currencyCode?: string,
): MonetaryUnit {
  return new MonetaryUnit(amount, currencyCode);
}

// Helper function for easy import of all currency functionality
export const CurrencyUtils = {
  getCurrency,
  getCurrencyList,
  MonetaryUnit,
  integerToMonetaryUnit,
  createMonetaryUnit,
};
