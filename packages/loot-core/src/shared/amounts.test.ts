import {
  amountToInteger,
  getBudgetPrecision,
  integerToAmount,
  readAmountPrecision,
  setBudgetPrecision,
} from './amounts';
import {
  appendDecimals,
  currencyToInteger,
  integerToCurrency,
  looselyParseAmount,
  setNumberFormat,
} from './util';

afterEach(() => {
  setBudgetPrecision();
  setNumberFormat({ format: 'comma-dot', hideFraction: false });
});

it.each([
  ['0', 1234, '1,234'],
  ['2', 12.34, '12.34'],
  ['3', 1.234, '1.234'],
] as const)(
  'round trips typed digits at precision %s',
  (precision, amount, text) => {
    setBudgetPrecision(precision);
    expect(appendDecimals('1234')).toBe(text);
    expect(integerToCurrency(1234)).toBe(text);
    expect(currencyToInteger(text)).toBe(1234);
    expect(integerToAmount(-1234)).toBe(-amount);
    expect(amountToInteger(-amount)).toBe(-1234);
  },
);

it('preserves legacy scale and rejects unknown scales', () => {
  expect(readAmountPrecision()).toBe(2);
  expect(() => readAmountPrecision('4')).toThrow();
});

it.each([
  [0, 1.5],
  [2, 1.005],
  [3, 1.2345],
])('rounds ties symmetrically at %i places', (places, tie) => {
  expect(amountToInteger(-tie, places)).toBe(-amountToInteger(tie, places));
});

it('uses explicit row precision independently of the file', () => {
  setBudgetPrecision('0');
  expect(amountToInteger(1.005, 2)).toBe(101);
  expect(amountToInteger(1.2345, 3)).toBe(1235);
  expect(integerToAmount(1234, 3)).toBe(1.234);
  expect(getBudgetPrecision()).toBe(0);
});

it('distinguishes imported thousandths from grouping', () => {
  expect(looselyParseAmount('1.234')).toBe(1234);
  setBudgetPrecision('3');
  expect(looselyParseAmount('1.234 KWD')).toBe(1.234);
  expect(looselyParseAmount('1,234')).toBe(1234);
  expect(looselyParseAmount('(1,234.567)')).toBe(-1234.567);
  expect(looselyParseAmount('1.234.567')).toBe(1234567);
  setNumberFormat({ format: 'dot-comma', hideFraction: false });
  expect(looselyParseAmount('1,234')).toBe(1.234);
  expect(currencyToInteger('1.234,567')).toBe(1234567);
});
