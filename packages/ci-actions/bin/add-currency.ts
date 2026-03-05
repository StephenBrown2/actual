// Adds a new currency entry to packages/loot-core/src/shared/currencies.ts
// and a matching translation entry to
// packages/desktop-client/src/components/settings/Currency.tsx
// using Unicode CLDR 49 metadata.
//
// Run from the repo root:
//   yarn add:currency -- NZD
//   CODE=NZD yarn add:currency

import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { CLDR_VERSION, getCldrCurrencyInfo } from '../src/currencies/cldr';
import {
  insertCurrencyIntoSource,
  insertTranslationIntoSource,
  parseCurrenciesSource,
} from '../src/currencies/files';

const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));
const currenciesPath = join(
  repoRoot,
  'packages/loot-core/src/shared/currencies.ts',
);
const translationsPath = join(
  repoRoot,
  'packages/desktop-client/src/components/settings/Currency.tsx',
);

function parseCodeArg(): string | null {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--code' && args[i + 1]) {
      return args[i + 1].trim().toUpperCase();
    }
    if (arg.startsWith('--code=')) {
      return arg.slice('--code='.length).trim().toUpperCase();
    }
    if (!arg.startsWith('-')) {
      return arg.trim().toUpperCase();
    }
  }

  return process.env.CODE ? process.env.CODE.trim().toUpperCase() : null;
}

const code = parseCodeArg();

if (!code) {
  console.error(
    'Currency code is required. Usage: yarn add:currency -- USD (or CODE=USD yarn add:currency)',
  );
  process.exit(1);
}

if (!/^[A-Z]{3}$/.test(code)) {
  console.error(
    `Invalid currency code '${code}': expected 3 uppercase ISO 4217 letters.`,
  );
  process.exit(1);
}

const [currenciesSource, translationsSource] = await Promise.all([
  readFile(currenciesPath, 'utf8'),
  readFile(translationsPath, 'utf8'),
]);

const existingCurrencies = parseCurrenciesSource(currenciesSource);
if (existingCurrencies.some(currency => currency.code === code)) {
  console.error(`Currency ${code} already exists in currencies.ts`);
  process.exit(1);
}

const cldrInfo = getCldrCurrencyInfo(code);
if (!cldrInfo) {
  console.error(`Currency ${code} not found in CLDR ${CLDR_VERSION} data`);
  process.exit(1);
}

const updatedCurrenciesSource = insertCurrencyIntoSource(currenciesSource, {
  code: cldrInfo.code,
  name: cldrInfo.name,
  symbol: cldrInfo.symbol,
  decimalPlaces: cldrInfo.decimalPlaces,
  numberFormat: cldrInfo.numberFormat,
  symbolFirst: cldrInfo.symbolFirst,
});

const updatedTranslationsSource = insertTranslationIntoSource(
  translationsSource,
  cldrInfo.code,
  cldrInfo.name,
);

await Promise.all([
  writeFile(currenciesPath, updatedCurrenciesSource, 'utf8'),
  writeFile(translationsPath, updatedTranslationsSource, 'utf8'),
]);

console.log(
  `Added ${cldrInfo.code} (${cldrInfo.name}) from CLDR ${CLDR_VERSION} [locale=${cldrInfo.locale}, symbol=${cldrInfo.symbol}, decimalPlaces=${cldrInfo.decimalPlaces}, numberFormat=${cldrInfo.numberFormat}, symbolFirst=${cldrInfo.symbolFirst}].`,
);
