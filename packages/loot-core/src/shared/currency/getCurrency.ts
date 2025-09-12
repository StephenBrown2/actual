import { type NumberFormats } from '../util';

export type Currency = {
  currencyName: string;
  currencySymbol: string; // e.g. "$", "€", "¥", "₿"
  decimalDigits: number; // e.g. 0, 2, 4, 8
  format?: NumberFormats;
  isCrypto?: boolean;
  isoCode: string; // e.g. "USD", "EUR", "JPY", "BTC"
  symbolFirst?: boolean; // true: "$100", false: "100 $"
};

// When adding a new currency with a higher decimal precision, make sure to update
// the MAX_SAFE_NUMBER in util.ts.
// When adding a currency, also update the translation map in
// at packages/desktop-client/src/components/settings/Currency.tsx
// for the translation
export const iso4217Currencies: Currency[] = [
  { isoCode: '', currencyName: 'None', currencySymbol: '', decimalDigits: 2 },
  {
    isoCode: 'AUD',
    currencyName: 'Australian Dollar',
    currencySymbol: 'A$',
    decimalDigits: 2,
    format: 'comma-dot',
    symbolFirst: true,
  },
  {
    isoCode: 'BRL',
    currencyName: 'Brazilian Real',
    currencySymbol: 'R$',
    decimalDigits: 2,
    format: 'dot-comma',
    symbolFirst: true,
  },
  {
    isoCode: 'CAD',
    currencyName: 'Canadian Dollar',
    currencySymbol: 'CA$',
    decimalDigits: 2,
    format: 'comma-dot',
    symbolFirst: true,
  },
  {
    isoCode: 'CHF',
    currencyName: 'Swiss Franc',
    currencySymbol: 'Fr.',
    decimalDigits: 2,
    format: 'apostrophe-dot',
    symbolFirst: true,
  },
  {
    isoCode: 'CNY',
    currencyName: 'Yuan Renminbi',
    currencySymbol: '¥',
    decimalDigits: 2,
    format: 'comma-dot',
    symbolFirst: true,
  },
  {
    isoCode: 'EUR',
    currencyName: 'Euro',
    currencySymbol: '€',
    decimalDigits: 2,
    format: 'comma-dot',
    symbolFirst: true,
  },
  {
    isoCode: 'GBP',
    currencyName: 'Pound Sterling',
    currencySymbol: '£',
    decimalDigits: 2,
    format: 'comma-dot',
    symbolFirst: true,
  },
  {
    isoCode: 'HKD',
    currencyName: 'Hong Kong Dollar',
    currencySymbol: 'HK$',
    decimalDigits: 2,
    format: 'comma-dot',
    symbolFirst: true,
  },
  {
    isoCode: 'INR',
    currencyName: 'Indian Rupee',
    currencySymbol: '₹',
    decimalDigits: 2,
    format: 'comma-dot-in',
    symbolFirst: true,
  },
  {
    isoCode: 'JMD',
    currencyName: 'Jamaican Dollar',
    currencySymbol: 'J$',
    decimalDigits: 2,
    format: 'comma-dot',
    symbolFirst: true,
  },
  {
    isoCode: 'JPY',
    currencyName: 'Japanese Yen',
    currencySymbol: '¥',
    decimalDigits: 0,
    format: 'comma-dot',
    symbolFirst: true,
  },
  {
    isoCode: 'MDL',
    currencyName: 'Moldovan Leu',
    currencySymbol: 'L',
    decimalDigits: 2,
    format: 'comma-dot',
    symbolFirst: false,
  },
  {
    isoCode: 'PHP',
    currencyName: 'Philippine Peso',
    currencySymbol: '₱',
    decimalDigits: 2,
    format: 'comma-dot',
    symbolFirst: true,
  },
  {
    isoCode: 'PLN',
    currencyName: 'Polish Złoty',
    currencySymbol: 'zł',
    decimalDigits: 2,
    format: 'space-comma',
    symbolFirst: false,
  },
  {
    isoCode: 'QAR',
    currencyName: 'Qatari Riyal',
    currencySymbol: 'QAR',
    decimalDigits: 2,
    format: 'comma-dot',
    symbolFirst: true,
  },
  {
    isoCode: 'RON',
    currencyName: 'Romanian Leu',
    currencySymbol: 'lei',
    decimalDigits: 2,
    format: 'dot-comma',
    symbolFirst: false,
  },
  {
    isoCode: 'RSD',
    currencyName: 'Serbian Dinar',
    currencySymbol: 'RSD',
    decimalDigits: 2,
    format: 'dot-comma',
    symbolFirst: false,
  },
  {
    isoCode: 'RUB',
    currencyName: 'Russian Ruble',
    currencySymbol: '₽',
    decimalDigits: 2,
    format: 'space-comma',
    symbolFirst: false,
  },
  {
    isoCode: 'SEK',
    currencyName: 'Swedish Krona',
    currencySymbol: 'kr',
    decimalDigits: 2,
    format: 'dot-comma',
    symbolFirst: false,
  },
  {
    isoCode: 'SGD',
    currencyName: 'Singapore Dollar',
    currencySymbol: 'S$',
    decimalDigits: 2,
    format: 'comma-dot',
    symbolFirst: true,
  },
  {
    isoCode: 'THB',
    currencyName: 'Thai Baht',
    currencySymbol: '฿',
    decimalDigits: 2,
    format: 'comma-dot',
    symbolFirst: true,
  },
  {
    isoCode: 'TRY',
    currencyName: 'Turkish Lira',
    currencySymbol: '₺',
    decimalDigits: 2,
    format: 'dot-comma',
    symbolFirst: false,
  },
  {
    isoCode: 'UAH',
    currencyName: 'Ukrainian Hryvnia',
    currencySymbol: '₴',
    decimalDigits: 2,
    format: 'space-comma',
    symbolFirst: false,
  },
  {
    isoCode: 'USD',
    currencyName: 'US Dollar',
    currencySymbol: '$',
    decimalDigits: 2,
    format: 'comma-dot',
    symbolFirst: true,
  },
];

export const cryptoCurrencies: Currency[] = [
  {
    isoCode: 'BTC',
    currencyName: 'Bitcoin',
    currencySymbol: '₿',
    decimalDigits: 8,
    format: 'sat-comma-dot',
    symbolFirst: false,
    isCrypto: true,
  },
];

export const allCurrencies = [...iso4217Currencies, ...cryptoCurrencies];

export function getCurrency(code?: string): Currency {
  if (!code) {
    return iso4217Currencies[0]; // Return 'None' currency
  }

  const currency = allCurrencies.find(
    c => c.isoCode.toLowerCase() === code.toLowerCase(),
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
    result[currency.isoCode] = currency;
  });

  return result;
}
