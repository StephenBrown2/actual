// Validates currency entries in packages/loot-core/src/shared/currencies.ts
// and their translations in packages/desktop-client/src/components/settings/Currency.tsx
// against Unicode CLDR 49 data.
//
// Run from the repo root: `yarn validate:currencies`.

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { CLDR_VERSION } from '../src/currencies/cldr';
import {
  parseCurrenciesSource,
  parseCurrencyTranslationsSource,
  validateCurrenciesData,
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

const [currenciesSource, translationsSource] = await Promise.all([
  readFile(currenciesPath, 'utf8'),
  readFile(translationsPath, 'utf8'),
]);

const currencies = parseCurrenciesSource(currenciesSource);
const translations = parseCurrencyTranslationsSource(translationsSource);
const { errors, checkedCount } = validateCurrenciesData(
  currencies,
  translations,
);

console.log(
  `Validated ${checkedCount} currencies and ${translations.size} translations against CLDR ${CLDR_VERSION}.`,
);

if (errors.length > 0) {
  console.error(`Found ${errors.length} currency validation error(s):`);
  for (const [index, err] of errors.entries()) {
    console.error(`  ${index + 1}. ${err}`);
  }
  process.exit(1);
}

console.log('All currency validation checks passed.');
