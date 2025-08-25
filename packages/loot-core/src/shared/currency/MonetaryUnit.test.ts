import {
  MonetaryUnit,
  getCurrency,
  getCurrencyList,
  integerToMonetaryUnit,
} from './MonetaryUnit';

describe('MonetaryUnit', () => {
  test('should create monetary unit with default currency', () => {
    const amount = new MonetaryUnit(100);
    expect(amount.currency.isoCode).toBe('');
    expect(amount.toNumber()).toBe(100);
  });

  test('should create monetary unit with specific currency', () => {
    const amount = new MonetaryUnit(100, 'USD');
    expect(amount.currency.isoCode).toBe('USD');
    expect(amount.currency.currencySymbol).toBe('$');
    expect(amount.toNumber()).toBe(100);
  });

  test('should format currency correctly', () => {
    const amount = new MonetaryUnit(1234.56, 'USD');

    // Basic formatting
    expect(amount.toString()).toBe('1,234.56');

    // With symbol
    expect(amount.toString({ showSymbol: true })).toBe('$1,234.56');

    // With currency code
    expect(amount.toString({ showCurrencyCode: true })).toBe('1,234.56 USD');

    // Hide fraction
    expect(amount.toString({ hideFraction: true })).toBe('1,235');
  });

  test('should format negative currency correctly', () => {
    const negativeAmount = new MonetaryUnit(-1234.56, 'USD');

    // Basic formatting
    expect(negativeAmount.toString()).toBe('-1,234.56');

    // With symbol - negative sign should be before the symbol
    expect(negativeAmount.toString({ showSymbol: true })).toBe('-$1,234.56');

    // With currency code
    expect(negativeAmount.toString({ showCurrencyCode: true })).toBe(
      '-1,234.56 USD',
    );

    // Test with other currencies
    const negativeBtc = new MonetaryUnit(-0.01234567, 'BTC');
    expect(negativeBtc.toString({ showSymbol: true })).toBe('-₿0.01234567');

    // Test with post symbol
    expect(
      negativeAmount.toString({ showSymbol: true, postSymbol: true }),
    ).toBe('-1,234.56 $');
  });

  test('should perform arithmetic operations', () => {
    const amount1 = new MonetaryUnit(100, 'USD');
    const amount2 = new MonetaryUnit(50, 'USD');

    const sum = amount1.add(amount2);
    expect(sum.toNumber()).toBe(150);
    expect(sum.currency.isoCode).toBe('USD');

    const difference = amount1.subtract(amount2);
    expect(difference.toNumber()).toBe(50);

    const product = amount1.multiply(2);
    expect(product.toNumber()).toBe(200);

    const quotient = amount1.divide(2);
    expect(quotient.toNumber()).toBe(50);
  });

  test('should throw error for operations with different currencies', () => {
    const usdAmount = new MonetaryUnit(100, 'USD');
    const eurAmount = new MonetaryUnit(100, 'EUR');

    expect(() => usdAmount.add(eurAmount)).toThrow();
    expect(() => usdAmount.subtract(eurAmount)).toThrow();
  });

  test('should convert to integer amount for compatibility', () => {
    const amount = new MonetaryUnit(123.45, 'USD');
    expect(amount.toIntegerAmount()).toBe(12345); // 2 decimal places

    const jpyAmount = new MonetaryUnit(123, 'JPY');
    expect(jpyAmount.toIntegerAmount()).toBe(123); // 0 decimal places
  });

  test('should create from integer amount', () => {
    const amount = MonetaryUnit.fromIntegerAmount(12345, 'USD');
    expect(amount.toNumber()).toBe(123.45);
    expect(amount.currency.isoCode).toBe('USD');
  });

  test('should handle currency conversion', () => {
    const usdAmount = new MonetaryUnit(100, 'USD');
    const eurAmount = usdAmount.convertTo('EUR', 0.85);

    expect(eurAmount.toNumber()).toBe(85);
    expect(eurAmount.currency.isoCode).toBe('EUR');
  });
});

describe('Currency utilities', () => {
  test('should get currency by code', () => {
    const usd = getCurrency('USD');
    expect(usd.isoCode).toBe('USD');
    expect(usd.currencyName).toBe('US Dollar');
    expect(usd.currencySymbol).toBe('$');
    expect(usd.decimalDigits).toBe(2);
  });

  test('should get currency list', () => {
    const iso4217 = getCurrencyList('iso4217');
    expect(Object.keys(iso4217)).toContain('USD');
    expect(Object.keys(iso4217)).toContain('EUR');

    const crypto = getCurrencyList('crypto');
    expect(Object.keys(crypto)).toContain('BTC');
    expect(Object.keys(crypto)).toContain('ETH');
  });

  test('should create monetary unit via helper function', () => {
    const amount = integerToMonetaryUnit(12345, 'USD');
    expect(amount.toNumber()).toBe(12345);
    expect(amount.currency.isoCode).toBe('USD');
  });
});
