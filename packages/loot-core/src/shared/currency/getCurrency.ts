export type Currency = {
  code: string;
  symbol: string;
  name: string;
  decimalPlaces: number;
  isCrypto?: boolean;
  region?: string;
};

// When adding a new currency with a higher decimal precision, make sure to update
// the MAX_SAFE_NUMBER in util.ts.
// When adding a currency, also update the translation map in
// at packages/desktop-client/src/components/settings/Currency.tsx
// for the translation
export const iso4217Currencies: Currency[] = [
  { code: '', name: 'None', symbol: '', decimalPlaces: 2 },
  { code: 'AUD', name: 'Australian Dollar', symbol: 'A$', decimalPlaces: 2 },
  { code: 'CAD', name: 'Canadian Dollar', symbol: 'CA$', decimalPlaces: 2 },
  { code: 'CHF', name: 'Swiss Franc', symbol: 'Fr.', decimalPlaces: 2 },
  { code: 'CNY', name: 'Yuan Renminbi', symbol: '¥', decimalPlaces: 2 },
  { code: 'EUR', name: 'Euro', symbol: '€', decimalPlaces: 2 },
  { code: 'GBP', name: 'Pound Sterling', symbol: '£', decimalPlaces: 2 },
  { code: 'HKD', name: 'Hong Kong Dollar', symbol: 'HK$', decimalPlaces: 2 },
  { code: 'INR', name: 'Indian Rupee', symbol: '₹', decimalPlaces: 2 },
  { code: 'JPY', name: 'Japanese Yen', symbol: '¥', decimalPlaces: 0 },
  { code: 'PHP', name: 'Philippine Peso', symbol: '₱', decimalPlaces: 2 },
  { code: 'PLN', name: 'Polish Złoty', symbol: 'zł', decimalPlaces: 2 },
  { code: 'SEK', name: 'Swedish Krona', symbol: 'kr', decimalPlaces: 2 },
  { code: 'SGD', name: 'Singapore Dollar', symbol: 'S$', decimalPlaces: 2 },
  { code: 'TRY', name: 'Turkish Lira', symbol: '₺', decimalPlaces: 2 },
  { code: 'USD', name: 'US Dollar', symbol: '$', decimalPlaces: 2 },
  { code: 'QAR', name: 'Qatari Riyal', symbol: 'QAR', decimalPlaces: 2 },
];

export const cryptoCurrencies: Currency[] = [
  {
    code: 'BTC',
    name: 'Bitcoin',
    symbol: '₿',
    decimalPlaces: 8,
    isCrypto: true,
  },
  {
    code: 'ETH',
    name: 'Ethereum',
    symbol: 'Ξ',
    decimalPlaces: 8,
    isCrypto: true,
  },
  {
    code: 'LTC',
    name: 'Litecoin',
    symbol: 'Ł',
    decimalPlaces: 8,
    isCrypto: true,
  },
  {
    code: 'BCH',
    name: 'Bitcoin Cash',
    symbol: '₿',
    decimalPlaces: 8,
    isCrypto: true,
  },
  {
    code: 'XRP',
    name: 'Ripple',
    symbol: 'XRP',
    decimalPlaces: 6,
    isCrypto: true,
  },
  {
    code: 'ADA',
    name: 'Cardano',
    symbol: 'ADA',
    decimalPlaces: 6,
    isCrypto: true,
  },
  {
    code: 'DOT',
    name: 'Polkadot',
    symbol: 'DOT',
    decimalPlaces: 6,
    isCrypto: true,
  },
];

export const allCurrencies = [...iso4217Currencies, ...cryptoCurrencies];

export function getCurrency(code?: string): Currency {
  if (!code) {
    return iso4217Currencies[0]; // Return 'None' currency
  }

  const currency = allCurrencies.find(
    c => c.code.toLowerCase() === code.toLowerCase(),
  );
  if (!currency) {
    throw new Error(`Unknown currency code: ${code}`);
  }

  return currency;
}

export function getCurrencyList(
  listType?: 'iso4217' | 'crypto' | null,
): Record<string, Currency> {
  let currencies: Currency[];

  switch (listType) {
    case 'iso4217':
      currencies = iso4217Currencies;
      break;
    case 'crypto':
      currencies = cryptoCurrencies;
      break;
    default:
      currencies = allCurrencies;
      break;
  }

  const result: Record<string, Currency> = {};
  currencies.forEach(currency => {
    result[currency.code] = currency;
  });

  return result;
}
