import {
  getCldrCurrencyInfo,
  stripBidiAndNormalizeSpaces,
  VALID_NUMBER_FORMATS,
} from './cldr';
import type { CldrCurrencyInfo, CurrencyNumberFormat } from './cldr';

export type CurrencyEntry = {
  code: string;
  name: string;
  symbol: string;
  decimalPlaces: number;
  numberFormat: string;
  symbolFirst: boolean;
};

export type ValidationResult = {
  errors: string[];
  checkedCount: number;
};

/**
 * Grandfathered display names in currencies.ts that differ from CLDR 49's
 * English displayName. New currencies should use CLDR 49's displayName.
 */
const ACCEPTED_ALTERNATE_NAMES: Record<string, readonly string[]> = {
  ARS: ['Argentinian Peso'],
  CNY: ['Yuan Renminbi'],
  GBP: ['Pound Sterling'],
  UZS: ['Uzbek Soum'],
};

/**
 * Accepted conventional symbols where Actual uses an established abbreviation
 * or Unicode sign not verbatim in CLDR's symbol fields.
 */
const ACCEPTED_ALTERNATE_SYMBOLS: Record<string, readonly string[]> = {
  ARS: ['Arg$'],
  CLP: ['CLP$'],
  COP: ['Col$'],
  IRR: ['﷼'],
  JMD: ['J$'],
  RSD: ['дин'],
  SGD: ['S$'],
  UYU: ['$U'],
};

/**
 * Existing currencies in currencies.ts that currently keep decimalPlaces: 2
 * (ISO 4217 / legacy Actual behavior) while CLDR 49 specifies 0 digits.
 * Both the CLDR 49 value and 2 are accepted for these existing entries.
 */
const GRANDFATHERED_TWO_DECIMAL_CURRENCIES = new Set([
  'CLP',
  'COP',
  'HUF',
  'IDR',
]);

/**
 * Currencies allowed to use bare '$' as their symbol. Other dollar-denominated
 * currencies must use a disambiguated symbol (e.g. CA$, A$, NZ$).
 */
const BARE_DOLLAR_ALLOWED_CURRENCIES = new Set(['USD', 'MXN']);

function unescapeSingleQuoted(value: string): string {
  return value.replace(/\\'/g, "'").replace(/\\\\/g, '\\');
}

function escapeSingleQuoted(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function normalizeNameForComparison(name: string): string {
  return name
    .replace(/United Arab Emirates/gi, 'UAE')
    .replace(/[Łł]/g, 'l')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function normalizeSymbolForComparison(symbol: string): string {
  return stripBidiAndNormalizeSpaces(symbol).replace(/\.+$/, '');
}

export function parseCurrenciesSource(content: string): CurrencyEntry[] {
  const match = content.match(
    /export const currencies: Currency\[\] = \[([\s\S]*?)\];/,
  );
  if (!match) {
    throw new Error('Could not find currencies array in currencies.ts');
  }

  const arrayContent = match[1];
  const entries: CurrencyEntry[] = [];
  const currencyRegex =
    /\{\s*code:\s*'((?:\\'|[^'])*)'\s*,\s*name:\s*'((?:\\'|[^'])*)'\s*,\s*symbol:\s*'((?:\\'|[^'])*)'\s*,\s*decimalPlaces:\s*(\d+)\s*,\s*numberFormat:\s*'((?:\\'|[^'])*)'\s*,\s*symbolFirst:\s*(true|false)\s*\}/g;

  let currencyMatch = currencyRegex.exec(arrayContent);
  while (currencyMatch !== null) {
    entries.push({
      code: unescapeSingleQuoted(currencyMatch[1]),
      name: unescapeSingleQuoted(currencyMatch[2]),
      symbol: unescapeSingleQuoted(currencyMatch[3]),
      decimalPlaces: Number.parseInt(currencyMatch[4], 10),
      numberFormat: unescapeSingleQuoted(currencyMatch[5]),
      symbolFirst: currencyMatch[6] === 'true',
    });
    currencyMatch = currencyRegex.exec(arrayContent);
  }

  return entries;
}

export function parseCurrencyTranslationsSource(
  content: string,
): Map<string, string> {
  const match = content.match(/new Map<string, string>\(\[([\s\S]*?)\]\)/);
  if (!match) {
    throw new Error('Could not find currencyTranslations Map in Currency.tsx');
  }

  const mapContent = match[1];
  const translations = new Map<string, string>();
  const entryRegex = /\['((?:\\'|[^'])*)',\s*t\('((?:\\'|[^'])*)'\)\]/g;

  let entryMatch = entryRegex.exec(mapContent);
  while (entryMatch !== null) {
    translations.set(
      unescapeSingleQuoted(entryMatch[1]),
      unescapeSingleQuoted(entryMatch[2]),
    );
    entryMatch = entryRegex.exec(mapContent);
  }

  return translations;
}

export function insertCurrencyIntoSource(
  content: string,
  currency: {
    code: string;
    name: string;
    symbol: string;
    decimalPlaces: number;
    numberFormat: CurrencyNumberFormat;
    symbolFirst: boolean;
  },
): string {
  const match = content.match(
    /export const currencies: Currency\[\] = \[([\s\S]*?)\];/,
  );
  if (!match) {
    throw new Error('Could not find currencies array in currencies.ts');
  }

  const arrayContent = match[1];
  const currencyRegex =
    /(\{\s*code:\s*'((?:\\'|[^'])*)'\s*,\s*name:\s*'(?:\\'|[^'])*'\s*,\s*symbol:\s*'(?:\\'|[^'])*'\s*,\s*decimalPlaces:\s*\d+\s*,\s*numberFormat:\s*'(?:\\'|[^'])*'\s*,\s*symbolFirst:\s*(?:true|false)\s*\})/g;

  const currencyRows: Array<{ code: string; text: string }> = [];
  let rowMatch = currencyRegex.exec(arrayContent);
  while (rowMatch !== null) {
    currencyRows.push({
      code: unescapeSingleQuoted(rowMatch[2]),
      text: rowMatch[1],
    });
    rowMatch = currencyRegex.exec(arrayContent);
  }

  if (currencyRows.some(row => row.code === currency.code)) {
    throw new Error(
      `Currency ${currency.code} already exists in currencies.ts`,
    );
  }

  const newRowText = `{ code: '${escapeSingleQuoted(currency.code)}', name: '${escapeSingleQuoted(currency.name)}', symbol: '${escapeSingleQuoted(currency.symbol)}', decimalPlaces: ${currency.decimalPlaces}, numberFormat: '${currency.numberFormat}', symbolFirst: ${currency.symbolFirst} }`;
  currencyRows.push({ code: currency.code, text: newRowText });
  currencyRows.sort((a, b) => a.code.localeCompare(b.code));

  const newArrayContent = `\n  ${currencyRows.map(row => row.text).join(',\n  ')},\n`;
  return content.replace(
    /export const currencies: Currency\[\] = \[[\s\S]*?\];/,
    () => `export const currencies: Currency[] = [${newArrayContent}];`,
  );
}

export function insertTranslationIntoSource(
  content: string,
  code: string,
  name: string,
): string {
  const match = content.match(/new Map<string, string>\(\[([\s\S]*?)\]\)/);
  if (!match) {
    throw new Error('Could not find currencyTranslations Map in Currency.tsx');
  }

  const mapContent = match[1];
  const entryRegex = /(\['((?:\\'|[^'])*)',\s*t\('(?:\\'|[^'])*'\)\])/g;

  const rows: Array<{ code: string; text: string }> = [];
  let rowMatch = entryRegex.exec(mapContent);
  while (rowMatch !== null) {
    rows.push({
      code: unescapeSingleQuoted(rowMatch[2]),
      text: rowMatch[1],
    });
    rowMatch = entryRegex.exec(mapContent);
  }

  if (rows.some(row => row.code === code)) {
    throw new Error(
      `Currency ${code} translation already exists in Currency.tsx`,
    );
  }

  rows.push({
    code,
    text: `['${escapeSingleQuoted(code)}', t('${escapeSingleQuoted(name)}')]`,
  });
  rows.sort((a, b) => a.code.localeCompare(b.code));

  const newMapContent = `\n        ${rows.map(row => row.text).join(',\n        ')},\n      `;
  return content.replace(
    /new Map<string, string>\(\[[\s\S]*?\]\)/,
    () => `new Map<string, string>([${newMapContent}])`,
  );
}

function getAcceptedSymbols(
  code: string,
  cldr: CldrCurrencyInfo,
): { raw: string[]; normalized: Set<string> } {
  const rawCandidates = [
    cldr.symbol,
    cldr.enSymbol,
    cldr.enNarrowSymbol,
    cldr.localeSymbol,
    cldr.localeNarrowSymbol,
    ...(ACCEPTED_ALTERNATE_SYMBOLS[code] ?? []),
  ].filter((candidate): candidate is string => Boolean(candidate));

  const filtered = rawCandidates.filter(
    candidate => candidate !== '$' || BARE_DOLLAR_ALLOWED_CURRENCIES.has(code),
  );

  const uniqueRaw = [...new Set(filtered)];
  const normalized = new Set(
    uniqueRaw.map(symbol => normalizeSymbolForComparison(symbol)),
  );

  return { raw: uniqueRaw, normalized };
}

function validateSingleCurrency(
  currency: CurrencyEntry,
  errors: string[],
): void {
  if (
    !(VALID_NUMBER_FORMATS as readonly string[]).includes(currency.numberFormat)
  ) {
    errors.push(
      `${currency.code || '(None)'}: invalid numberFormat '${currency.numberFormat}' - expected one of ${VALID_NUMBER_FORMATS.join(', ')}`,
    );
  }

  if (currency.code === '') {
    return;
  }

  const cldr = getCldrCurrencyInfo(currency.code);
  if (!cldr) {
    errors.push(`Currency ${currency.code} not found in CLDR data`);
    return;
  }

  // Validate decimal places against CLDR currencyData.fractions
  const acceptedDecimalPlaces = GRANDFATHERED_TWO_DECIMAL_CURRENCIES.has(
    currency.code,
  )
    ? [...new Set([cldr.decimalPlaces, 2])]
    : [cldr.decimalPlaces];

  if (!acceptedDecimalPlaces.includes(currency.decimalPlaces)) {
    errors.push(
      `${currency.code}: decimalPlaces mismatch - expected ${acceptedDecimalPlaces.join(' or ')} (CLDR), got ${currency.decimalPlaces}`,
    );
  }

  // Validate name against CLDR en displayName (or displayName-count-one)
  const acceptedNames = [
    cldr.name,
    ...(cldr.displayNameOne ? [cldr.displayNameOne] : []),
    ...(ACCEPTED_ALTERNATE_NAMES[currency.code] ?? []),
  ];
  const normalizedActualName = normalizeNameForComparison(currency.name);
  const matchesName = acceptedNames.some(
    candidate => normalizeNameForComparison(candidate) === normalizedActualName,
  );

  if (!matchesName) {
    errors.push(
      `${currency.code}: name mismatch - expected '${cldr.name}' (CLDR), got '${currency.name}'`,
    );
  }

  // Validate symbol against CLDR symbols (rejecting ambiguous bare '$' for non-USD/MXN)
  const { raw: acceptedRawSymbols, normalized: acceptedNormalizedSymbols } =
    getAcceptedSymbols(currency.code, cldr);
  const actualNormalizedSymbol = normalizeSymbolForComparison(currency.symbol);

  const isDisallowedBareDollar =
    currency.symbol === '$' &&
    !BARE_DOLLAR_ALLOWED_CURRENCIES.has(currency.code);

  if (
    isDisallowedBareDollar ||
    !acceptedNormalizedSymbols.has(actualNormalizedSymbol)
  ) {
    const expectedList = acceptedRawSymbols
      .map(symbol => `'${symbol}'`)
      .join(' or ');
    errors.push(
      `${currency.code}: symbol mismatch - expected ${expectedList} (CLDR), got '${currency.symbol}'`,
    );
  }
}

export function validateCurrenciesData(
  currencies: CurrencyEntry[],
  translations: Map<string, string>,
): ValidationResult {
  const errors: string[] = [];

  // 1. Check for duplicate codes
  const seenCodes = new Set<string>();
  for (const currency of currencies) {
    if (seenCodes.has(currency.code)) {
      errors.push(`Duplicate currency code '${currency.code}'`);
    }
    seenCodes.add(currency.code);
  }

  // 2. Check alphabetical order by code ('' sorts first)
  const codes = currencies.map(currency => currency.code);
  const sortedCodes = [...codes].sort((a, b) => a.localeCompare(b));
  for (let i = 0; i < codes.length; i++) {
    if (codes[i] !== sortedCodes[i]) {
      errors.push(
        `Currencies not in alphabetical order: found '${codes[i]}' at position ${i}, expected '${sortedCodes[i]}'`,
      );
      break;
    }
  }

  // 3. Check translation coverage in both directions
  const currencyCodes = new Set(codes);
  for (const currency of currencies) {
    if (!translations.has(currency.code)) {
      errors.push(
        `Missing translation entry in Currency.tsx for '${currency.code}'`,
      );
    } else {
      const translatedName = translations.get(currency.code);
      if (!translatedName || translatedName.trim() === '') {
        errors.push(`${currency.code}: translation in Currency.tsx is empty`);
      } else if (translatedName !== currency.name) {
        errors.push(
          `${currency.code}: translation mismatch - expected '${currency.name}', got '${translatedName}'`,
        );
      }
    }
  }

  for (const translatedCode of translations.keys()) {
    if (!currencyCodes.has(translatedCode)) {
      errors.push(
        `Unused translation entry in Currency.tsx for '${translatedCode}' (not in currencies.ts)`,
      );
    }
  }

  // 4. Validate each currency against CLDR 49 metadata
  for (const currency of currencies) {
    validateSingleCurrency(currency, errors);
  }

  return {
    errors,
    checkedCount: currencies.length,
  };
}
