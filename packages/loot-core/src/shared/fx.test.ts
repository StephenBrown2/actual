import {
  formatDisplayRate,
  invertRate,
  parseRate,
  roundHalfAwayFromZero,
  toBase,
  toNative,
} from './fx';
import { MAX_SAFE_NUMBER } from './util';

describe('roundHalfAwayFromZero', () => {
  it('rounds ties away from zero for either sign', () => {
    expect(roundHalfAwayFromZero(5n, 2n)).toBe(3n);
    expect(roundHalfAwayFromZero(-5n, 2n)).toBe(-3n);
    expect(roundHalfAwayFromZero(7n, 3n)).toBe(2n);
    expect(roundHalfAwayFromZero(-8n, 3n)).toBe(-3n);
  });
});

describe('parseRate', () => {
  it('returns a canonical decimal', () => {
    expect(parseRate('0.920')).toBe('0.92');
    expect(parseRate(' 007.50 ')).toBe('7.5');
    expect(parseRate('1.5e3')).toBe('1500');
    expect(parseRate(1e-7)).toBe('0.0000001');
    expect(parseRate('1.00000000000000000001')).toBe('1.00000000000000000001');
  });

  it.each(['0', '-1', '1,5', NaN])('rejects %s', input => {
    expect(() => parseRate(input)).toThrow('rate-invalid');
  });
});

describe('conversion', () => {
  it('converts between precisions with quote-per-base rates', () => {
    // 1 USD = 0.92 EUR
    expect(toBase(9200, 2, 2, '0.92')).toBe(10000);
    expect(toNative(10000, 2, 2, '0.92')).toBe(9200);
    // 1 USD = 150 JPY
    expect(toBase(15000, 0, 2, '150')).toBe(10000);
    expect(toNative(10000, 2, 0, '150')).toBe(15000);
    // 1 USD = 0.307 of a three-decimal currency
    expect(toNative(10000, 2, 3, '0.307')).toBe(30700);
    expect(toBase(30700, 3, 2, '0.307')).toBe(10000);
    // A two-decimal native into a zero-decimal base
    expect(toBase(100, 2, 0, '0.0066666')).toBe(150);
  });

  it('rounds half away from zero in both signs', () => {
    expect(toBase(1, 2, 2, '2')).toBe(1);
    expect(toBase(-3, 2, 2, '2')).toBe(-2);
    expect(toNative(1, 2, 2, '0.50000000000000000001')).toBe(1);
    expect(toNative(3, 2, 2, '0.49999999999999999999')).toBe(1);
    expect(toNative(-25, 2, 0, '0.1')).toBe(0);
  });

  it('rejects amounts outside the safe range', () => {
    expect(() => toBase(MAX_SAFE_NUMBER, 2, 2, '0.5')).toThrow(
      'amount-out-of-range',
    );
    expect(() => toBase(1.5, 2, 2, '1')).toThrow('amount-out-of-range');
    expect(toBase(MAX_SAFE_NUMBER, 2, 2, '1')).toBe(MAX_SAFE_NUMBER);
  });
});

describe('invertRate', () => {
  it('inverts rates at full and display precision', () => {
    expect(invertRate('4')).toBe('0.25');
    expect(invertRate('0.92')).toBe('1.08695652173913');
    expect(invertRate('150')).toBe('0.00666666666666667');
    expect(invertRate('0.92', 6)).toBe('1.08696');
    expect(invertRate('0.0001', 6)).toBe('10000');
    expect(invertRate('0.0000001', 6)).toBe('10000000');
    expect(formatDisplayRate('USD', 'EUR', '0.8')).toBe('1 EUR = 1.25 USD');
  });
});
