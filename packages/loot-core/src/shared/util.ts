// @ts-strict-ignore
import { formatDistanceToNow } from 'date-fns';
import type { Locale } from 'date-fns';

import { getDecimalPlaces } from './currencies';

export function last<T>(arr: Array<T>) {
  return arr[arr.length - 1];
}

export function getChangedValues<T extends { id?: string }>(obj1: T, obj2: T) {
  const diff: Partial<T> = {};
  const keys = Object.keys(obj2);
  let hasChanged = false;

  // Keep the id field because this is mostly used to diff database
  // objects
  if (obj1.id) {
    diff.id = obj1.id;
  }

  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];

    if (obj1[key] !== obj2[key]) {
      diff[key] = obj2[key];
      hasChanged = true;
    }
  }

  return hasChanged ? diff : null;
}

export function hasFieldsChanged<T extends object>(
  obj1: T,
  obj2: T,
  fields: Array<keyof T>,
) {
  let changed = false;
  for (let i = 0; i < fields.length; i++) {
    const field = fields[i];
    if (obj1[field] !== obj2[field]) {
      changed = true;
      break;
    }
  }
  return changed;
}

export type Diff<T extends { id: string }> = {
  added: T[];
  updated: Partial<T>[];
  deleted: Pick<T, 'id'>[];
};

export function applyChanges<T extends { id: string }>(
  changes: Diff<T>,
  items: T[],
) {
  items = [...items];

  if (changes.added) {
    changes.added.forEach(add => {
      items.push(add);
    });
  }

  if (changes.updated) {
    changes.updated.forEach(({ id, ...fields }) => {
      const idx = items.findIndex(t => t.id === id);
      items[idx] = {
        ...items[idx],
        ...fields,
      };
    });
  }

  if (changes.deleted) {
    changes.deleted.forEach(t => {
      const idx = items.findIndex(t2 => t.id === t2.id);
      if (idx !== -1) {
        items.splice(idx, 1);
      }
    });
  }

  return items;
}

export function partitionByField<T, K extends keyof T>(data: T[], field: K) {
  const res = new Map();
  for (let i = 0; i < data.length; i++) {
    const item = data[i];
    const key = item[field];

    const items = res.get(key) || [];
    items.push(item);

    res.set(key, items);
  }
  return res;
}

export function groupBy<T, K extends keyof T>(data: T[], field: K) {
  const res = new Map<T[K], T[]>();
  for (let i = 0; i < data.length; i++) {
    const item = data[i];
    const key = item[field];
    const existing = res.get(key) || [];
    res.set(key, existing.concat([item]));
  }
  return res;
}

// This should replace the existing `groupById` function, since a
// `Map` is better, but we can't swap it out because `Map` has a
// different API and we need to go through and update everywhere that
// uses it.
function _groupById<T extends { id: string }>(data: T[]) {
  const res = new Map<string, T>();
  for (let i = 0; i < data.length; i++) {
    const item = data[i];
    res.set(item.id, item);
  }
  return res;
}

export function diffItems<T extends { id: string }>(
  items: T[],
  newItems: T[],
): Diff<T> {
  const grouped = _groupById(items);
  const newGrouped = _groupById(newItems);
  const added: T[] = [];
  const updated: Partial<T>[] = [];

  const deleted: Pick<T, 'id'>[] = items
    .filter(item => !newGrouped.has(item.id))
    .map(item => ({ id: item.id }));

  newItems.forEach(newItem => {
    const item = grouped.get(newItem.id);
    if (!item) {
      added.push(newItem);
    } else {
      const changes = getChangedValues(item, newItem);
      if (changes) {
        updated.push(changes);
      }
    }
  });

  return { added, updated, deleted };
}

export function groupById<T extends { id: string }>(
  data: T[] | null | undefined,
): Record<string, T> {
  if (!data) {
    return {};
  }
  const res: { [key: string]: T } = {};
  for (let i = 0; i < data.length; i++) {
    const item = data[i];
    res[item.id] = item;
  }
  return res;
}

export function setIn(
  map: Map<string, unknown>,
  keys: string[],
  item: unknown,
): void {
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];

    if (i === keys.length - 1) {
      map.set(key, item);
    } else {
      if (!map.has(key)) {
        map.set(key, new Map<string, unknown>());
      }

      map = map.get(key) as Map<string, unknown>;
    }
  }
}

export function getIn(map, keys) {
  let item = map;
  for (let i = 0; i < keys.length; i++) {
    item = item.get(keys[i]);

    if (item == null) {
      return item;
    }
  }
  return item;
}

export function fastSetMerge<T>(set1: Set<T>, set2: Set<T>) {
  const finalSet = new Set(set1);
  const iter = set2.values();
  let value = iter.next();
  while (!value.done) {
    finalSet.add(value.value);
    value = iter.next();
  }
  return finalSet;
}

export function titleFirst(str: string | null | undefined) {
  if (!str || str.length <= 1) {
    return str?.toUpperCase() ?? '';
  }
  return str[0].toUpperCase() + str.slice(1);
}

export function appendDecimals(
  amountText: string,
  places: number = getBudgetPrecision(),
): string {
  // Whole-unit entry may still be editing a stored fractional amount.
  if (places === 0 && amountText.includes(getNumberFormat().decimalSeparator)) {
    return amountText;
  }
  const digits = amountText.replace(/\D/g, '');
  return getNumberFormat({ decimalPlaces: places }).formatter.format(
    integerToAmount(Number(digits), places),
  );
}

export const numberFormats = [
  'comma-dot',
  'dot-comma',
  'space-comma',
  'apostrophe-dot',
  'comma-dot-in',
] as const;

export type NumberFormats = (typeof numberFormats)[number];

function isNumberFormat(input: string = ''): input is NumberFormats {
  return (numberFormats as readonly string[]).includes(input);
}

let numberFormatConfig: {
  format: NumberFormats;
  hideFraction: boolean;
} = {
  format: 'comma-dot',
  hideFraction: false,
};

export function parseNumberFormat({
  format,
  hideFraction,
}: {
  format?: string;
  hideFraction?: string | boolean;
}) {
  return {
    format: isNumberFormat(format) ? format : 'comma-dot',
    hideFraction: String(hideFraction) === 'true',
  };
}

export function detectNumberFormat(locale?: string): NumberFormats {
  let parts: Intl.NumberFormatPart[];
  try {
    parts = new Intl.NumberFormat(locale, {
      numberingSystem: 'latn',
      minimumFractionDigits: 2,
    }).formatToParts(1234567.89);
  } catch {
    return 'comma-dot';
  }

  const group = parts.find(part => part.type === 'group')?.value;
  const decimal = parts.find(part => part.type === 'decimal')?.value;
  if (group === ',' && decimal === '.') {
    return parts.filter(part => part.type === 'integer').at(-2)?.value
      .length === 2
      ? 'comma-dot-in'
      : 'comma-dot';
  }
  if (group === '.' && decimal === ',') return 'dot-comma';
  if (group != null && /^\s$/u.test(group) && decimal === ',') {
    return 'space-comma';
  }
  // Swiss French writes plain numbers with ',' and money with '.'
  if (group === "'" || group === '\u2019') return 'apostrophe-dot';
  return 'comma-dot';
}

export function setNumberFormat(config: typeof numberFormatConfig) {
  numberFormatConfig = config;
}

// A file's scale is fixed at creation. Files predating this field always
// stored hundredths, including files displaying whole yen.
export type AmountPrecision = 0 | 2 | 3 | 8;

export function readAmountPrecision(value?: string): AmountPrecision {
  if (value === undefined || value === '2') return 2;
  if (value === '0') return 0;
  if (value === '3') return 3;
  if (value === '8') return 8;
  throw new Error('Unsupported amount precision: ' + value);
}

// Each engine loads one file. Callers handling a different unit (such as
// an account row) can pass its precision without changing the file default.
let budgetPrecision: AmountPrecision = 2;

export function setBudgetPrecision(value?: string) {
  budgetPrecision = readAmountPrecision(value);
}

export function getBudgetPrecision() {
  return budgetPrecision;
}

export function amountToInteger(
  amount: number,
  decimalPlaces: number = budgetPrecision,
) {
  // Shift the decimal point before rounding. Multiplication alone can
  // turn a tie such as 1.005 into 100.49999999999999.
  const scaled = amount * 10 ** decimalPlaces;
  if (Number.isInteger(scaled) || !Number.isFinite(scaled)) return scaled;
  const [digits, exponent = '0'] = String(amount).split('e');
  const shifted = Number(digits + 'e' + (Number(exponent) + decimalPlaces));
  // Round ties away from zero so equal charges and refunds cancel.
  return Math.sign(shifted) * Math.round(Math.abs(shifted));
}

export function integerToAmount(
  integer: number,
  decimalPlaces: number = budgetPrecision,
) {
  return integer / 10 ** decimalPlaces;
}

const NUMBER_FORMAT_SPECS: Record<
  NumberFormats,
  readonly [
    locale: string,
    thousandsSeparator: string,
    decimalSeparator: string,
  ]
> = {
  'space-comma': ['fr-FR', '\u202F', ','],
  'dot-comma': ['de-DE', '.', ','],
  // Intl may return U+0027 (Node <24.13.1/ICU 77)
  'apostrophe-dot': ['de-CH', '\u2019', '.'],
  'comma-dot-in': ['en-IN', ',', '.'],
  'comma-dot': ['en-US', ',', '.'],
};

const numberFormatters = new Map<string, Intl.NumberFormat>();

export function getNumberFormat({
  format = numberFormatConfig.format,
  hideFraction = numberFormatConfig.hideFraction,
  decimalPlaces,
}: {
  format?: NumberFormats;
  hideFraction?: boolean;
  decimalPlaces?: number;
} = numberFormatConfig) {
  const [locale, thousandsSeparator, decimalSeparator] =
    NUMBER_FORMAT_SPECS[format] ?? NUMBER_FORMAT_SPECS['comma-dot'];

  const digits = decimalPlaces ?? (hideFraction ? 0 : getBudgetPrecision());
  const key = locale + ':' + digits;
  let intlFormatter = numberFormatters.get(key);
  if (!intlFormatter) {
    intlFormatter = new Intl.NumberFormat(locale, {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
    numberFormatters.set(key, intlFormatter);
  }

  // Normalize apostrophe-dot to U+2019 for consistency across
  // Node/ICU versions (https://github.com/nodejs/node/issues/61861)
  const formatter = {
    format: (value: number) => {
      let formatted = intlFormatter.format(value);
      if (format === 'apostrophe-dot') {
        formatted = formatted.replace(/'/g, '\u2019');
      }
      // Rounding can produce negative zero at any display precision.
      return /^-0(?:[.,]0+)?$/.test(formatted) ? formatted.slice(1) : formatted;
    },
  };

  return {
    value: format,
    thousandsSeparator,
    decimalSeparator,
    formatter,
  };
}

// Number utilities

/**
 * The exact amount.
 */
export type Amount = number;
/**
 * The exact amount that is formatted based on the configured number format.
 * For example, 123.45 would be '123.45' or '123,45'.
 */
export type CurrencyAmount = string;
/**
 * The amount with the decimal point removed.
 * For example, 123.45 would be 12345.
 * The budget file determines the number of implied decimal places.
 */
export type IntegerAmount = number;

// We dont use `Number.MAX_SAFE_NUMBER` and such here because those
// numbers are so large that it's not safe to convert them to floats
// (i.e. N / 100). For example, `9007199254740987 / 100 ===
// 90071992547409.88`. While the internal arithemetic would be correct
// because we always do that on numbers, the app would potentially
// display wrong numbers. Instead of `2**53` we use `2**51` which
// gives division more room to be correct
export const MAX_SAFE_NUMBER = 2 ** 51 - 1;
const MIN_SAFE_NUMBER = -MAX_SAFE_NUMBER;

export function safeNumber(value: number) {
  if (!Number.isInteger(value)) {
    throw new Error(
      'safeNumber: number is not an integer: ' + JSON.stringify(value),
    );
  }
  if (value > MAX_SAFE_NUMBER || value < MIN_SAFE_NUMBER) {
    throw new Error(
      "safeNumber: can't safely perform arithmetic with number: " + value,
    );
  }
  return value;
}

export function toRelaxedNumber(currencyAmount: CurrencyAmount): Amount {
  return integerToAmount(currencyToInteger(currencyAmount) || 0);
}

export function integerToCurrency(
  integerAmount: IntegerAmount,
  formatter = getNumberFormat().formatter,
  precision: number = getBudgetPrecision(),
) {
  return formatter.format(
    integerToAmount(safeNumber(integerAmount), precision),
  );
}

export function integerToCurrencyWithDecimal(
  integerAmount: IntegerAmount,
  currencyCode?: string,
) {
  const precision = getBudgetPrecision();
  const places = currencyCode ? getDecimalPlaces(currencyCode) : precision;
  // A movement note must keep stored fractions even for whole-unit currencies.
  const hasExtraDigits =
    integerAmount % 10 ** Math.max(0, precision - places) !== 0;
  if (currencyCode === undefined && integerAmount % 10 ** precision === 0) {
    return integerToCurrency(integerAmount);
  }
  return integerToCurrency(
    integerAmount,
    getNumberFormat({ decimalPlaces: hasExtraDigits ? precision : places })
      .formatter,
  );
}

export function amountToCurrency(amount: Amount): CurrencyAmount {
  return getNumberFormat().formatter.format(amount);
}

export function currencyToAmount(
  currencyAmount: string,
  thousandsSeparator: string = getNumberFormat().thousandsSeparator,
): Amount | null {
  currencyAmount = currencyAmount.replace(/\u2212/g, '-');

  let integer, fraction;

  // match the last dot or comma in the string
  const match = currencyAmount.match(/[,.](?=[^.,]*$)/);

  if (
    !match ||
    (match[0] === thousandsSeparator &&
      match.index + 4 <= currencyAmount.length)
  ) {
    fraction = null;
    integer = currencyAmount.replace(/[^\d-]/g, '');
  } else {
    integer = currencyAmount.slice(0, match.index).replace(/[^\d-]/g, '');
    fraction = currencyAmount.slice(match.index + 1);
  }

  const amount = parseFloat(integer + '.' + fraction);
  return isNaN(amount) ? null : amount;
}

export function currencyToInteger(
  currencyAmount: CurrencyAmount,
  precision = getBudgetPrecision(),
  thousandsSeparator?: string,
): IntegerAmount | null {
  const amount = currencyToAmount(currencyAmount, thousandsSeparator);
  return amount == null ? null : amountToInteger(amount, precision);
}

export function stringToInteger(str: string): number | null {
  const amount = parseInt(
    str.replace(/\u2212/g, '-').replace(/[^-0-9.,]/g, ''),
  );
  if (!isNaN(amount)) {
    return amount;
  }
  return null;
}

// This is used when the input format could be anything (from
// financial files and we don't want to parse based on the user's
// number format, because the user could be importing from many
// currencies. We extract out the numbers and just ignore separators.
export function looselyParseAmount(
  amount: string,
  precision: number = getBudgetPrecision(),
) {
  function safeNumber(v: number): null | number {
    if (isNaN(v)) {
      return null;
    }

    const value = amountToInteger(v, precision);
    if (value > MAX_SAFE_NUMBER || value < MIN_SAFE_NUMBER) {
      return null;
    }

    return v;
  }

  function extractNumbers(v: string): string {
    return v.replace(/[^0-9-]/g, '');
  }

  amount = amount.trim();

  if (amount.startsWith('(') && amount.endsWith(')')) {
    // Remove Unicode minus inside parentheses before converting to ASCII minus
    amount = amount.replace(/\u2212/g, '');
    amount = amount.replace('(', '-').replace(')', '');
  } else {
    // Replace Unicode minus with ASCII minus for non-parenthesized amounts
    amount = amount.replace(/\u2212/g, '-');
  }

  const m = amount.match(/[.,](\d{1,9})[^\d.,]*$/);
  if (m?.[1].length === 3) {
    // A single separator is ambiguous. With three or more places use the
    // configured decimal marker. Repeated grouping stays grouping.
    const marker = m[0][0];
    const prefix = amount.slice(0, m.index);
    if (
      precision < 3 ||
      prefix.includes(marker) ||
      (!/[.,]/.test(prefix) && marker !== getNumberFormat().decimalSeparator)
    ) {
      return safeNumber(parseFloat(extractNumbers(amount)));
    }
  }
  if (!m || m.index === undefined) {
    return safeNumber(parseFloat(extractNumbers(amount)));
  }

  const left = extractNumbers(amount.slice(0, m.index));
  const right = extractNumbers(amount.slice(m.index + 1));

  return safeNumber(parseFloat(left + '.' + right));
}

export function sortByKey<T>(arr: T[], key: keyof T): T[] {
  return [...arr].sort((item1, item2) => {
    if (item1[key] < item2[key]) {
      return -1;
    } else if (item1[key] > item2[key]) {
      return 1;
    }
    return 0;
  });
}

// Date utilities

export function tsToRelativeTime(
  ts: string | null,
  locale: Locale,
  options: {
    capitalize: boolean;
  } = { capitalize: false },
): string {
  if (!ts) return 'Unknown';

  const parsed = new Date(parseInt(ts, 10));

  let distance = formatDistanceToNow(parsed, { addSuffix: true, locale });

  if (options.capitalize) {
    distance = distance.charAt(0).toUpperCase() + distance.slice(1);
  }

  return distance;
}

export function applyFindReplace(
  text: string | null | undefined,
  find: string,
  replace: string,
  useRegex: boolean,
): string {
  if (find === '') return text ?? '';
  if (!text) return '';

  try {
    const pattern = useRegex ? new RegExp(find, 'g') : find;
    return text.replaceAll(pattern, replace);
  } catch {
    return text;
  }
}
