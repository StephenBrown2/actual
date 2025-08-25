export type Currency = {
  currencyName: string;
  currencySymbol: string; // e.g. "$", "€", "¥", "₿"
  decimalDigits: number; // e.g. 0, 2, 4, 8
  decimalSeparator?: string; // e.g. ".", ","
  displaySymbol?: boolean; // true: display symbol, false: hide symbol
  exampleFormat?: string; // e.g. "123,456.78"
  groupSeparator?: string; // e.g. ",", "."
  isCrypto?: boolean;
  isoCode: string; // e.g. "USD", "EUR", "JPY", "BTC"
  region?: string;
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
  },
  {
    isoCode: 'CAD',
    currencyName: 'Canadian Dollar',
    currencySymbol: 'CA$',
    decimalDigits: 2,
  },
  {
    isoCode: 'CHF',
    currencyName: 'Swiss Franc',
    currencySymbol: 'Fr.',
    decimalDigits: 2,
  },
  {
    isoCode: 'CNY',
    currencyName: 'Yuan Renminbi',
    currencySymbol: '¥',
    decimalDigits: 2,
  },
  {
    isoCode: 'EUR',
    currencyName: 'Euro',
    currencySymbol: '€',
    decimalDigits: 2,
  },
  {
    isoCode: 'GBP',
    currencyName: 'Pound Sterling',
    currencySymbol: '£',
    decimalDigits: 2,
  },
  {
    isoCode: 'HKD',
    currencyName: 'Hong Kong Dollar',
    currencySymbol: 'HK$',
    decimalDigits: 2,
  },
  {
    isoCode: 'INR',
    currencyName: 'Indian Rupee',
    currencySymbol: '₹',
    decimalDigits: 2,
  },
  {
    isoCode: 'JPY',
    currencyName: 'Japanese Yen',
    currencySymbol: '¥',
    decimalDigits: 0,
  },
  {
    isoCode: 'PHP',
    currencyName: 'Philippine Peso',
    currencySymbol: '₱',
    decimalDigits: 2,
  },
  {
    isoCode: 'PLN',
    currencyName: 'Polish Złoty',
    currencySymbol: 'zł',
    decimalDigits: 2,
  },
  {
    isoCode: 'SEK',
    currencyName: 'Swedish Krona',
    currencySymbol: 'kr',
    decimalDigits: 2,
  },
  {
    isoCode: 'SGD',
    currencyName: 'Singapore Dollar',
    currencySymbol: 'S$',
    decimalDigits: 2,
  },
  {
    isoCode: 'TRY',
    currencyName: 'Turkish Lira',
    currencySymbol: '₺',
    decimalDigits: 2,
  },
  {
    isoCode: 'USD',
    currencyName: 'US Dollar',
    currencySymbol: '$',
    decimalDigits: 2,
  },
  {
    isoCode: 'QAR',
    currencyName: 'Qatari Riyal',
    currencySymbol: 'QAR',
    decimalDigits: 2,
  },
];

export const cryptoCurrencies: Currency[] = [
  {
    isoCode: 'BTC',
    currencyName: 'Bitcoin',
    currencySymbol: '₿',
    decimalDigits: 8,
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
