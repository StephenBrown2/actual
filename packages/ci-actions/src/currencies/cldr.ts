import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

export type CurrencyNumberFormat =
  | 'comma-dot'
  | 'dot-comma'
  | 'space-comma'
  | 'apostrophe-dot'
  | 'comma-dot-in';

export const VALID_NUMBER_FORMATS: readonly CurrencyNumberFormat[] = [
  'comma-dot',
  'dot-comma',
  'space-comma',
  'apostrophe-dot',
  'comma-dot-in',
];

export type CldrCurrencyInfo = {
  code: string;
  name: string;
  displayNameOne: string | null;
  symbol: string;
  decimalPlaces: number;
  numberFormat: CurrencyNumberFormat;
  symbolFirst: boolean;
  locale: string;
  enSymbol: string | null;
  enNarrowSymbol: string | null;
  localeSymbol: string | null;
  localeNarrowSymbol: string | null;
};

type CldrFractionEntry = {
  _digits?: string;
  _rounding?: string;
  _cashDigits?: string;
  _cashRounding?: string;
};

type CldrRegionCurrencyEntry = Record<
  string,
  {
    _from?: string;
    _to?: string;
    _tender?: string;
  }
>;

type CldrCurrencyDataFile = {
  supplemental: {
    version: {
      _cldrVersion: string;
    };
    currencyData: {
      fractions: Record<string, CldrFractionEntry>;
      region: Record<string, Array<CldrRegionCurrencyEntry>>;
    };
  };
};

type CldrLikelySubtagsFile = {
  supplemental: {
    likelySubtags: Record<string, string>;
  };
};

type CldrTerritoryInfoFile = {
  supplemental: {
    territoryInfo: Record<
      string,
      {
        languagePopulation?: Record<
          string,
          {
            _populationPercent?: string;
            _officialStatus?: string;
          }
        >;
      }
    >;
  };
};

type CldrAvailableLocalesFile = {
  availableLocales: {
    full: string[];
  };
};

type CldrCurrencyLocaleEntry = {
  displayName?: string;
  'displayName-count-one'?: string;
  symbol?: string;
  'symbol-alt-narrow'?: string;
  'symbol-alt-variant'?: string;
};

type CldrCurrenciesFile = {
  main: Record<
    string,
    {
      numbers: {
        currencies: Record<string, CldrCurrencyLocaleEntry>;
      };
    }
  >;
};

type CldrNumbersFile = {
  main: Record<
    string,
    {
      numbers: {
        'symbols-numberSystem-latn'?: {
          decimal?: string;
          group?: string;
        };
        'currencyFormats-numberSystem-latn'?: {
          standard?: string;
        };
      };
    }
  >;
};

function readJsonFile<T>(resolvedPath: string): T {
  return JSON.parse(readFileSync(resolvedPath, 'utf8'));
}

const currencyDataFile = readJsonFile<CldrCurrencyDataFile>(
  require.resolve('cldr-core/supplemental/currencyData.json'),
);
const likelySubtagsFile = readJsonFile<CldrLikelySubtagsFile>(
  require.resolve('cldr-core/supplemental/likelySubtags.json'),
);
const territoryInfoFile = readJsonFile<CldrTerritoryInfoFile>(
  require.resolve('cldr-core/supplemental/territoryInfo.json'),
);
const availableLocalesFile = readJsonFile<CldrAvailableLocalesFile>(
  require.resolve('cldr-core/availableLocales.json'),
);
const enCurrenciesFile = readJsonFile<CldrCurrenciesFile>(
  require.resolve('cldr-numbers-full/main/en/currencies.json'),
);

export const CLDR_VERSION = currencyDataFile.supplemental.version._cldrVersion;

const currencyData = currencyDataFile.supplemental.currencyData;
const likelySubtags = likelySubtagsFile.supplemental.likelySubtags;
const territoryInfo = territoryInfoFile.supplemental.territoryInfo;
const availableLocales = new Set(availableLocalesFile.availableLocales.full);
const enCurrencies = enCurrenciesFile.main.en.numbers.currencies;

const localeCurrenciesCache = new Map<
  string,
  Record<string, CldrCurrencyLocaleEntry>
>();
const localeNumbersCache = new Map<
  string,
  CldrNumbersFile['main'][string]['numbers']
>();

const activeRegionsByCurrency = new Map<string, string[]>();
const historicalRegionsByCurrency = new Map<string, string[]>();

for (const [region, entries] of Object.entries(currencyData.region)) {
  for (const entry of entries) {
    for (const [code, info] of Object.entries(entry)) {
      if (info._tender === 'false') {
        continue;
      }

      if (!info._to) {
        const list = activeRegionsByCurrency.get(code) ?? [];
        list.push(region);
        activeRegionsByCurrency.set(code, list);
      } else {
        const list = historicalRegionsByCurrency.get(code) ?? [];
        list.push(region);
        historicalRegionsByCurrency.set(code, list);
      }
    }
  }
}

export function stripBidiAndNormalizeSpaces(value: string): string {
  return value
    .replace(/[\u200e\u200f\u061c]/g, '')
    .replace(/[\u00a0\u202f]/g, ' ')
    .trim();
}

function findAvailableLocale(
  lang: string,
  script: string | undefined,
  region: string,
): string | null {
  const candidates = [
    script ? `${lang}-${script}-${region}` : null,
    `${lang}-${region}`,
    script ? `${lang}-${script}` : null,
    lang,
  ];

  for (const candidate of candidates) {
    if (candidate && availableLocales.has(candidate)) {
      return candidate;
    }
  }

  return null;
}

function getLocaleForRegion(region: string): string {
  const likelyTag = likelySubtags[`und-${region}`] ?? `en-Latn-${region}`;
  const [lang, script, territory] = likelyTag.split('-');
  const primaryLocale = findAvailableLocale(lang, script, territory ?? region);
  if (primaryLocale) {
    return primaryLocale;
  }

  const info = territoryInfo[region];
  if (info?.languagePopulation) {
    const rankedLanguages = Object.entries(info.languagePopulation)
      .map(([rawLang, stats]) => ({
        lang: rawLang.split('_')[0],
        isOfficial: stats._officialStatus === 'official',
        percent: Number.parseFloat(stats._populationPercent ?? '0'),
      }))
      .sort((a, b) => {
        if (a.isOfficial !== b.isOfficial) {
          return a.isOfficial ? -1 : 1;
        }
        return b.percent - a.percent;
      });

    for (const item of rankedLanguages) {
      const candidate = findAvailableLocale(item.lang, undefined, region);
      if (candidate) {
        return candidate;
      }
    }
  }

  return 'en';
}

export function resolveCurrencyLocale(code: string): string {
  if (code === 'EUR') {
    return 'de';
  }

  const activeRegions = activeRegionsByCurrency.get(code) ?? [];
  const regions =
    activeRegions.length > 0
      ? activeRegions
      : (historicalRegionsByCurrency.get(code) ?? []);

  if (regions.length === 0) {
    return 'en';
  }

  const codePrefix = code.slice(0, 2);
  const primaryRegion = regions.includes(codePrefix) ? codePrefix : regions[0];
  return getLocaleForRegion(primaryRegion);
}

function getLocaleCurrencies(
  locale: string,
): Record<string, CldrCurrencyLocaleEntry> {
  const cached = localeCurrenciesCache.get(locale);
  if (cached) {
    return cached;
  }

  const file = readJsonFile<CldrCurrenciesFile>(
    require.resolve(`cldr-numbers-full/main/${locale}/currencies.json`),
  );
  const currencies = file.main[locale]?.numbers.currencies ?? {};
  localeCurrenciesCache.set(locale, currencies);
  return currencies;
}

function getLocaleNumbers(
  locale: string,
): CldrNumbersFile['main'][string]['numbers'] {
  const cached = localeNumbersCache.get(locale);
  if (cached) {
    return cached;
  }

  const file = readJsonFile<CldrNumbersFile>(
    require.resolve(`cldr-numbers-full/main/${locale}/numbers.json`),
  );
  const numbers = file.main[locale]?.numbers ?? {};
  localeNumbersCache.set(locale, numbers);
  return numbers;
}

function deriveNumberFormat(
  numbers: CldrNumbersFile['main'][string]['numbers'],
): CurrencyNumberFormat {
  const symbols = numbers['symbols-numberSystem-latn'];
  const standardPattern =
    numbers['currencyFormats-numberSystem-latn']?.standard ?? '';
  const positivePattern = standardPattern.split(';')[0] ?? '';

  const decimal = symbols?.decimal;
  const group = symbols?.group;

  if (positivePattern.includes('#,##,##0') && decimal === '.') {
    return 'comma-dot-in';
  }
  if (group === '.' && decimal === ',') {
    return 'dot-comma';
  }
  if (
    (group === '\u00a0' || group === '\u202f' || group === ' ') &&
    decimal === ','
  ) {
    return 'space-comma';
  }
  if ((group === "'" || group === '\u2019') && decimal === '.') {
    return 'apostrophe-dot';
  }

  return 'comma-dot';
}

function deriveSymbolFirst(
  numbers: CldrNumbersFile['main'][string]['numbers'],
): boolean {
  const standardPattern =
    numbers['currencyFormats-numberSystem-latn']?.standard ?? '';
  const positivePattern = standardPattern.split(';')[0] ?? '';
  const currencyIdx = positivePattern.indexOf('¤');
  const digitIdx = positivePattern.indexOf('0');

  if (currencyIdx === -1 || digitIdx === -1) {
    return true;
  }

  return currencyIdx < digitIdx;
}

function selectSymbol(
  code: string,
  enSymbol: string | null,
  enNarrowSymbol: string | null,
  localeSymbol: string | null,
): string {
  if (code === 'USD') {
    return '$';
  }

  // Prefer distinct English narrow symbol (e.g. halfwidth ¥, €, £, ₹, ₫, ₦, ₩, ฿)
  // over fullwidth or verbose regional variants when it is not ambiguous '$' or bare code.
  if (enNarrowSymbol && enNarrowSymbol !== '$' && enNarrowSymbol !== code) {
    return enNarrowSymbol;
  }

  // Prefer native locale symbol when it is not ambiguous '$' or bare code.
  if (localeSymbol && localeSymbol !== '$' && localeSymbol !== code) {
    return localeSymbol;
  }

  // Fall back to disambiguated English symbol (e.g. CA$, A$, NZ$, HK$, NT$, CHF).
  if (enSymbol) {
    return enSymbol;
  }

  return code;
}

export function getCldrCurrencyInfo(code: string): CldrCurrencyInfo | null {
  const enEntry = enCurrencies[code];
  if (!enEntry?.displayName) {
    return null;
  }

  const locale = resolveCurrencyLocale(code);
  const localeCurrencies = getLocaleCurrencies(locale);
  const localeEntry = localeCurrencies[code];
  const localeNumbers = getLocaleNumbers(locale);

  const enSymbol = enEntry.symbol
    ? stripBidiAndNormalizeSpaces(enEntry.symbol)
    : null;
  const enNarrowSymbol = enEntry['symbol-alt-narrow']
    ? stripBidiAndNormalizeSpaces(enEntry['symbol-alt-narrow'])
    : null;
  const localeSymbol = localeEntry?.symbol
    ? stripBidiAndNormalizeSpaces(localeEntry.symbol)
    : null;
  const localeNarrowSymbol = localeEntry?.['symbol-alt-narrow']
    ? stripBidiAndNormalizeSpaces(localeEntry['symbol-alt-narrow'])
    : null;

  const fraction =
    currencyData.fractions[code] ?? currencyData.fractions.DEFAULT;
  const decimalPlaces = Number.parseInt(fraction?._digits ?? '2', 10);

  return {
    code,
    name: enEntry.displayName,
    displayNameOne: enEntry['displayName-count-one'] ?? null,
    symbol: selectSymbol(code, enSymbol, enNarrowSymbol, localeSymbol),
    decimalPlaces,
    numberFormat: deriveNumberFormat(localeNumbers),
    symbolFirst: deriveSymbolFirst(localeNumbers),
    locale,
    enSymbol,
    enNarrowSymbol,
    localeSymbol,
    localeNarrowSymbol,
  };
}
