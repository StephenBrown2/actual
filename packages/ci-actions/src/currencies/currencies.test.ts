import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  CLDR_VERSION,
  getCldrCurrencyInfo,
  resolveCurrencyLocale,
} from './cldr';
import {
  insertCurrencyIntoSource,
  insertTranslationIntoSource,
  parseCurrenciesSource,
  parseCurrencyTranslationsSource,
  validateCurrenciesData,
} from './files';
import type { CurrencyEntry } from './files';

const repoRoot = fileURLToPath(new URL('../../../..', import.meta.url));
const currenciesSource = readFileSync(
  join(repoRoot, 'packages/loot-core/src/shared/currencies.ts'),
  'utf8',
);
const translationsSource = readFileSync(
  join(
    repoRoot,
    'packages/desktop-client/src/components/settings/Currency.tsx',
  ),
  'utf8',
);

describe('CLDR 49 currency metadata', () => {
  it('uses CLDR version 49', () => {
    expect(CLDR_VERSION).toBe('49');
  });

  it('resolves primary locales including English territories and territoryInfo fallbacks', () => {
    expect(resolveCurrencyLocale('USD')).toBe('en');
    expect(resolveCurrencyLocale('EUR')).toBe('de');
    expect(resolveCurrencyLocale('CHF')).toBe('de-CH');
    expect(resolveCurrencyLocale('ZAR')).toBe('en-ZA');
    expect(resolveCurrencyLocale('NZD')).toBe('en-NZ');
    expect(resolveCurrencyLocale('PYG')).toBe('es-PY');
  });

  it('derives accurate CLDR 49 metadata for unadded and existing currencies', () => {
    expect(getCldrCurrencyInfo('NZD')).toMatchObject({
      code: 'NZD',
      name: 'New Zealand Dollar',
      symbol: 'NZ$',
      decimalPlaces: 2,
      numberFormat: 'comma-dot',
      symbolFirst: true,
    });

    expect(getCldrCurrencyInfo('VND')).toMatchObject({
      code: 'VND',
      name: 'Vietnamese Dong',
      symbol: '₫',
      decimalPlaces: 0,
      numberFormat: 'dot-comma',
      symbolFirst: false,
    });

    expect(getCldrCurrencyInfo('KWD')).toMatchObject({
      code: 'KWD',
      name: 'Kuwaiti Dinar',
      decimalPlaces: 3,
      symbolFirst: false,
    });

    expect(getCldrCurrencyInfo('JPY')).toMatchObject({
      code: 'JPY',
      name: 'Japanese Yen',
      symbol: '¥',
      decimalPlaces: 0,
      numberFormat: 'comma-dot',
      symbolFirst: true,
    });

    expect(getCldrCurrencyInfo('INR')).toMatchObject({
      code: 'INR',
      name: 'Indian Rupee',
      symbol: '₹',
      decimalPlaces: 2,
      numberFormat: 'comma-dot-in',
      symbolFirst: true,
    });

    expect(getCldrCurrencyInfo('ZZZ')).toBeNull();
  });
});

describe('validateCurrenciesData', () => {
  it('passes against the repository currencies.ts and Currency.tsx files', () => {
    const currencies = parseCurrenciesSource(currenciesSource);
    const translations = parseCurrencyTranslationsSource(translationsSource);
    const result = validateCurrenciesData(currencies, translations);

    expect(currencies.length).toBeGreaterThan(50);
    expect(result.errors).toEqual([]);
  });

  it('detects alphabetical order errors, missing translations, and unused translations', () => {
    const currencies: CurrencyEntry[] = [
      {
        code: '',
        name: 'None',
        symbol: '',
        decimalPlaces: 2,
        numberFormat: 'comma-dot',
        symbolFirst: true,
      },
      {
        code: 'USD',
        name: 'US Dollar',
        symbol: '$',
        decimalPlaces: 2,
        numberFormat: 'comma-dot',
        symbolFirst: true,
      },
      {
        code: 'EUR',
        name: 'Euro',
        symbol: '€',
        decimalPlaces: 2,
        numberFormat: 'dot-comma',
        symbolFirst: false,
      },
    ];
    const translations = new Map<string, string>([
      ['', 'None'],
      ['USD', 'US Dollar'],
      ['GBP', 'British Pound'],
    ]);

    const { errors } = validateCurrenciesData(currencies, translations);
    expect(errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('not in alphabetical order'),
        expect.stringContaining(
          "Missing translation entry in Currency.tsx for 'EUR'",
        ),
        expect.stringContaining(
          "Unused translation entry in Currency.tsx for 'GBP'",
        ),
      ]),
    );
  });

  it('rejects ambiguous bare $ for non-USD/MXN currencies and mismatched decimalPlaces', () => {
    const currencies: CurrencyEntry[] = [
      {
        code: '',
        name: 'None',
        symbol: '',
        decimalPlaces: 2,
        numberFormat: 'comma-dot',
        symbolFirst: true,
      },
      {
        code: 'NZD',
        name: 'New Zealand Dollar',
        symbol: '$',
        decimalPlaces: 2,
        numberFormat: 'comma-dot',
        symbolFirst: true,
      },
      {
        code: 'VND',
        name: 'Vietnamese Dong',
        symbol: '₫',
        decimalPlaces: 2,
        numberFormat: 'dot-comma',
        symbolFirst: false,
      },
    ];
    const translations = new Map<string, string>([
      ['', 'None'],
      ['NZD', 'New Zealand Dollar'],
      ['VND', 'Vietnamese Dong'],
    ]);

    const { errors } = validateCurrenciesData(currencies, translations);
    expect(errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('NZD: symbol mismatch'),
        expect.stringContaining('VND: decimalPlaces mismatch'),
      ]),
    );
  });
});

describe('source file insertion helpers', () => {
  it('inserts a currency and its translation in alphabetical order and passes validation', () => {
    const nzd = getCldrCurrencyInfo('NZD');
    expect(nzd).not.toBeNull();
    if (!nzd) {
      return;
    }

    const updatedCurrenciesSource = insertCurrencyIntoSource(currenciesSource, {
      code: nzd.code,
      name: nzd.name,
      symbol: nzd.symbol,
      decimalPlaces: nzd.decimalPlaces,
      numberFormat: nzd.numberFormat,
      symbolFirst: nzd.symbolFirst,
    });
    const updatedTranslationsSource = insertTranslationIntoSource(
      translationsSource,
      nzd.code,
      nzd.name,
    );

    const parsedCurrencies = parseCurrenciesSource(updatedCurrenciesSource);
    const parsedTranslations = parseCurrencyTranslationsSource(
      updatedTranslationsSource,
    );

    expect(parsedCurrencies.find(c => c.code === 'NZD')).toEqual({
      code: 'NZD',
      name: 'New Zealand Dollar',
      symbol: 'NZ$',
      decimalPlaces: 2,
      numberFormat: 'comma-dot',
      symbolFirst: true,
    });
    expect(parsedTranslations.get('NZD')).toBe('New Zealand Dollar');
    expect(
      validateCurrenciesData(parsedCurrencies, parsedTranslations).errors,
    ).toEqual([]);
  });

  it('rejects inserting a duplicate currency', () => {
    expect(() =>
      insertCurrencyIntoSource(currenciesSource, {
        code: 'USD',
        name: 'US Dollar',
        symbol: '$',
        decimalPlaces: 2,
        numberFormat: 'comma-dot',
        symbolFirst: true,
      }),
    ).toThrow(/already exists/);
  });
});
