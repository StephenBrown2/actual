import { getCurrency } from './currency';
import {
  looselyParseAmount,
  getNumberFormat,
  setNumberFormat,
  currencyToAmount,
  titleFirst,
  formatIntegerAmountWithCurrency,
  formatAmountWithCurrency,
  integerToCurrency,
  amountToCurrency,
} from './util';

describe('utility functions', () => {
  test('looseParseAmount works with basic numbers', () => {
    // Parsing is currently limited to 1,2 decimal places or 5-9.
    // Ignoring 3 places removes the possibility of improper parse
    //  of amounts without decimal amounts included.
    expect(looselyParseAmount('3')).toBe(3);
    expect(looselyParseAmount('3.4')).toBe(3.4);
    expect(looselyParseAmount('3.45')).toBe(3.45);
    // cant tell if this next case should be decimal or different format
    // so we set as full numbers
    expect(looselyParseAmount('3.456')).toBe(3456); // the expected failing case
    expect(looselyParseAmount('3.4500')).toBe(3.45);
    expect(looselyParseAmount('3.45000')).toBe(3.45);
    expect(looselyParseAmount('3.450000')).toBe(3.45);
    expect(looselyParseAmount('3.4500000')).toBe(3.45);
    expect(looselyParseAmount('3.45000000')).toBe(3.45);
    expect(looselyParseAmount('3.450000000')).toBe(3.45);
  });

  test('looseParseAmount works with alternate formats', () => {
    expect(looselyParseAmount('3,45')).toBe(3.45);
    expect(looselyParseAmount('3,456')).toBe(3456); //expected failing case
    expect(looselyParseAmount('3,4500')).toBe(3.45);
    expect(looselyParseAmount('3,45000')).toBe(3.45);
    expect(looselyParseAmount('3,450000')).toBe(3.45);
    expect(looselyParseAmount('3,4500000')).toBe(3.45);
    expect(looselyParseAmount('3,45000000')).toBe(3.45);
    expect(looselyParseAmount('3,450000000')).toBe(3.45);
    expect(looselyParseAmount("3'456.78")).toBe(3456.78);
    expect(looselyParseAmount("3'456.78000")).toBe(3456.78);
    expect(looselyParseAmount('1,00,000.99')).toBe(100000.99);
    expect(looselyParseAmount('1,00,000.99000')).toBe(100000.99);
  });

  test('looseParseAmount works with leading decimal characters', () => {
    expect(looselyParseAmount('.45')).toBe(0.45);
    expect(looselyParseAmount(',45')).toBe(0.45);
  });

  test('looseParseAmount works with negative numbers', () => {
    expect(looselyParseAmount('-3')).toBe(-3);
    expect(looselyParseAmount('-3.45')).toBe(-3.45);
    expect(looselyParseAmount('-3,45')).toBe(-3.45);
  });

  test('looseParseAmount works with parentheses (negative)', () => {
    expect(looselyParseAmount('(3.45)')).toBe(-3.45);
    expect(looselyParseAmount('(3)')).toBe(-3);
  });

  test('looseParseAmount ignores non-numeric characters', () => {
    // This is strange behavior because it does not work for just
    // `3_45_23` (it needs a decimal amount). This function should be
    // thought through more.
    expect(looselyParseAmount('3_45_23.10')).toBe(34523.1);
    expect(looselyParseAmount('(1 500.99)')).toBe(-1500.99);
  });

  test('number formatting works with comma-dot format', () => {
    setNumberFormat({ format: 'comma-dot', hideFraction: false });
    let formatter = getNumberFormat().formatter;
    expect(formatter.format(Number('1234.56'))).toBe('1,234.56');

    setNumberFormat({ format: 'comma-dot', hideFraction: true });
    formatter = getNumberFormat().formatter;
    expect(formatter.format(Number('1234.56'))).toBe('1,235');
  });

  test('number formatting works with comma-dot-in format', () => {
    setNumberFormat({ format: 'comma-dot-in', hideFraction: false });
    let formatter = getNumberFormat().formatter;
    expect(formatter.format(Number('1234567.89'))).toBe('12,34,567.89');

    setNumberFormat({ format: 'comma-dot-in', hideFraction: true });
    formatter = getNumberFormat().formatter;
    expect(formatter.format(Number('1234567.89'))).toBe('12,34,568');
  });

  test('number formatting works with dot-comma format', () => {
    setNumberFormat({ format: 'dot-comma', hideFraction: false });
    let formatter = getNumberFormat().formatter;
    expect(formatter.format(Number('1234.56'))).toBe('1.234,56');

    setNumberFormat({ format: 'dot-comma', hideFraction: true });
    formatter = getNumberFormat().formatter;
    expect(formatter.format(Number('1234.56'))).toBe('1.235');
  });

  test('number formatting works with space-comma format', () => {
    setNumberFormat({ format: 'space-comma', hideFraction: false });
    let formatter = getNumberFormat().formatter;
    // grouping separator space char is a non-breaking space, or UTF-16 \xa0
    expect(formatter.format(Number('1234.56'))).toBe('1\xa0234,56');

    setNumberFormat({ format: 'space-comma', hideFraction: true });
    formatter = getNumberFormat().formatter;
    expect(formatter.format(Number('1234.56'))).toBe('1\xa0235');
  });

  test('number formatting works with apostrophe-dot format', () => {
    setNumberFormat({ format: 'apostrophe-dot', hideFraction: false });
    let formatter = getNumberFormat().formatter;
    expect(formatter.format(Number('1234.56'))).toBe('1’234.56');

    setNumberFormat({ format: 'apostrophe-dot', hideFraction: true });
    formatter = getNumberFormat().formatter;
    expect(formatter.format(Number('1234.56'))).toBe('1’235');
  });

  test('number formatting works with sat-comma-dot format', () => {
    setNumberFormat({ format: 'sat-comma-dot', hideFraction: false });
    let formatter = getNumberFormat().formatter;
    expect(formatter.format(Number('0.12345678'))).toBe('0.12\xa0345\xa0678');

    setNumberFormat({ format: 'sat-comma-dot', hideFraction: true });
    formatter = getNumberFormat().formatter;
    expect(formatter.format(Number('0.12345678'))).toBe('12,345,678');
  });

  test('currencyToAmount works with basic numbers', () => {
    expect(currencyToAmount('3')).toBe(3);
    expect(currencyToAmount('3.4')).toBe(3.4);
    expect(currencyToAmount('3.45')).toBe(3.45);
    expect(currencyToAmount('3.45060')).toBe(3.4506);
  });

  test('currencyToAmount works with varied formats', () => {
    setNumberFormat({ format: 'comma-dot', hideFraction: true });
    expect(currencyToAmount('3,45')).toBe(3.45);
    expect(currencyToAmount('3,456')).toBe(3456);
    expect(currencyToAmount('3,45000')).toBe(345000);
    expect(currencyToAmount("3'456.78")).toBe(3456.78);
    expect(currencyToAmount("3'456.78000")).toBe(3456.78);
    expect(currencyToAmount('1,00,000.99')).toBe(100000.99);
    expect(currencyToAmount('1,00,000.99000')).toBe(100000.99);
  });

  test('currencyToAmount works with leading decimal characters', () => {
    expect(currencyToAmount('.45')).toBe(0.45);
    expect(currencyToAmount(',45')).toBe(0.45);
  });

  test('currencyToAmount works with negative numbers', () => {
    expect(currencyToAmount('-3')).toBe(-3);
    expect(currencyToAmount('-3.45')).toBe(-3.45);
    expect(currencyToAmount('-3,45')).toBe(-3.45);
  });

  test('currencyToAmount works with non-fractional numbers', () => {
    setNumberFormat({ format: 'comma-dot', hideFraction: false });
    expect(currencyToAmount('3.')).toBe(3);
    expect(currencyToAmount('3,')).toBe(3);
    expect(currencyToAmount('3,000')).toBe(3000);
    expect(currencyToAmount('3,000.')).toBe(3000);
  });

  test('currencyToAmount works with hidden fractions', () => {
    setNumberFormat({ format: 'comma-dot', hideFraction: true });
    expect(currencyToAmount('3.45')).toBe(3.45);
    expect(currencyToAmount('3.456')).toBe(3.456);
    expect(currencyToAmount('3.4500')).toBe(3.45);
    expect(currencyToAmount('3.')).toBe(3);
    expect(currencyToAmount('3,')).toBe(3);
    expect(currencyToAmount('3,000')).toBe(3000);
    expect(currencyToAmount('3,000.')).toBe(3000);
  });

  test('currencyToAmount works with dot-comma', () => {
    setNumberFormat({ format: 'dot-comma', hideFraction: false });
    expect(currencyToAmount('3,45')).toBe(3.45);
    expect(currencyToAmount('3,456')).toBe(3.456);
    expect(currencyToAmount('3,4500')).toBe(3.45);
    expect(currencyToAmount('3,')).toBe(3);
    expect(currencyToAmount('3.')).toBe(3);
    expect(currencyToAmount('3.000')).toBe(3000);
    expect(currencyToAmount('3.000,')).toBe(3000);
  });

  test('titleFirst works with all inputs', () => {
    expect(titleFirst('')).toBe('');
    expect(titleFirst(undefined)).toBe('');
    expect(titleFirst(null)).toBe('');
    expect(titleFirst('a')).toBe('A');
    expect(titleFirst('abc')).toBe('Abc');
  });

  test('currency-specific formatting works correctly', () => {
    // Test amount: 123456789 represents 1,234,567.89 for most currencies
    const testIntegerAmount = 123456789;
    const testAmount = 1234567.89;

    // Test USD (comma-dot format)
    const usd = getCurrency('USD');
    expect(formatIntegerAmountWithCurrency(testIntegerAmount, usd)).toBe('1,234,567.89');
    expect(formatAmountWithCurrency(testAmount, usd)).toBe('1,234,567.89');
    expect(integerToCurrency(testIntegerAmount, undefined, usd.decimalPlaces, usd)).toBe('1,234,567.89');
    expect(amountToCurrency(testAmount, usd)).toBe('1,234,567.89');

    // Test BRL (dot-comma format)
    const brl = getCurrency('BRL');
    expect(formatIntegerAmountWithCurrency(testIntegerAmount, brl)).toBe('1.234.567,89');
    expect(formatAmountWithCurrency(testAmount, brl)).toBe('1.234.567,89');
    expect(integerToCurrency(testIntegerAmount, undefined, brl.decimalPlaces, brl)).toBe('1.234.567,89');
    expect(amountToCurrency(testAmount, brl)).toBe('1.234.567,89');

    // Test INR (comma-dot-in format - Indian number system)
    const inr = getCurrency('INR');
    expect(formatIntegerAmountWithCurrency(testIntegerAmount, inr)).toBe('12,34,567.89');
    expect(formatAmountWithCurrency(testAmount, inr)).toBe('12,34,567.89');
    expect(integerToCurrency(testIntegerAmount, undefined, inr.decimalPlaces, inr)).toBe('12,34,567.89');
    expect(amountToCurrency(testAmount, inr)).toBe('12,34,567.89');

    // Test CHF (apostrophe-dot format)
    const chf = getCurrency('CHF');
    expect(formatIntegerAmountWithCurrency(testIntegerAmount, chf)).toBe("1'234'567.89");
    expect(formatAmountWithCurrency(testAmount, chf)).toBe("1'234'567.89");
    expect(integerToCurrency(testIntegerAmount, undefined, chf.decimalPlaces, chf)).toBe("1'234'567.89");
    expect(amountToCurrency(testAmount, chf)).toBe("1'234'567.89");

    // Test BTC (sat-comma-dot format)
    const btc = getCurrency('BTC');
    // For Bitcoin: 12345678 satoshis = 0.12345678 BTC
    const btcIntegerAmount = 12345678;
    const btcAmount = 0.12345678;
    
    // Should format with NBSP spacing after second decimal - using \xa0 for NBSP
    expect(formatIntegerAmountWithCurrency(btcIntegerAmount, btc)).toBe('0.12\xa0345\xa0678');
    expect(formatAmountWithCurrency(btcAmount, btc)).toBe('0.12\xa0345\xa0678');
    expect(integerToCurrency(btcIntegerAmount, undefined, btc.decimalPlaces, btc)).toBe('0.12\xa0345\xa0678');
    expect(amountToCurrency(btcAmount, btc)).toBe('0.12\xa0345\xa0678');

    // Test BTC with hideFraction=true (should show satoshis)
    expect(formatIntegerAmountWithCurrency(btcIntegerAmount, btc, true)).toBe('12,345,678');
    expect(formatAmountWithCurrency(btcAmount, btc, true)).toBe('12,345,678');
  });
});
