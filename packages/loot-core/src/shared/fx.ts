import { MAX_SAFE_NUMBER } from './util';

function pow10(n: number) {
  return 10n ** BigInt(n);
}

function abs(n: bigint) {
  return n < 0n ? -n : n;
}

export function roundHalfAwayFromZero(n: bigint, d: bigint): bigint {
  const sign = n < 0n !== d < 0n ? -1n : 1n;
  const a = abs(n);
  const b = abs(d);
  return sign * ((a + b / 2n) / b);
}

// Rates are positive quote units per base unit. Move the decimal point
// in the text so even long manual rates never pass through a float.
export function parseRate(input: string | number) {
  const match = /^(\d*)(?:\.(\d*))?(?:e([+-]?\d{1,3}))?$/i.exec(
    String(input).trim(),
  );
  if (!match) throw new Error('rate-invalid');
  const [, whole, fraction = '', exponent = '0'] = match;
  const digits = whole + fraction;
  if (!/[1-9]/.test(digits)) throw new Error('rate-invalid');
  return decimal(digits, fraction.length - Number(exponent));
}

function decimal(digits: string, scale: number) {
  const padded = digits.padStart(scale + 1, '0');
  const point = padded.length - Math.max(0, scale);
  const whole = padded.slice(0, point).replace(/^0+(?=\d)/, '');
  const fraction = padded.slice(point).replace(/0+$/, '');
  return fraction
    ? whole + '.' + fraction
    : whole + '0'.repeat(Math.max(0, -scale));
}

export function rateRatio(rate: string, nativeDp = 0, baseDp = 0) {
  const [whole, fraction = ''] = parseRate(rate).split('.');
  const native = BigInt(whole + fraction) * pow10(nativeDp);
  return { native, base: pow10(fraction.length + baseDp) };
}

// Round a positive ratio once, at the requested number of significant digits.
function divide(n: bigint, d: bigint, digits = 15) {
  const order = n.toString().length - d.toString().length;
  const atLeastPower =
    n * pow10(Math.max(-order, 0)) >= d * pow10(Math.max(order, 0));
  const scale = digits - order - (atLeastPower ? 1 : 0);
  const units = roundHalfAwayFromZero(
    n * pow10(Math.max(scale, 0)),
    d * pow10(Math.max(-scale, 0)),
  );
  return decimal(units.toString(), scale);
}

function convert(amount: number, n: bigint, d: bigint) {
  if (!Number.isInteger(amount) || Math.abs(amount) > MAX_SAFE_NUMBER) {
    throw new Error('amount-out-of-range');
  }
  const result = roundHalfAwayFromZero(BigInt(amount) * n, d);
  if (abs(result) > MAX_SAFE_NUMBER) throw new Error('amount-out-of-range');
  return Number(result);
}

export function toBase(
  amount: number,
  nativeDp: number,
  baseDp: number,
  rate: string,
) {
  const { native, base } = rateRatio(rate, nativeDp, baseDp);
  return convert(amount, base, native);
}

export function toNative(
  amount: number,
  baseDp: number,
  nativeDp: number,
  rate: string,
) {
  const { native, base } = rateRatio(rate, nativeDp, baseDp);
  return convert(amount, native, base);
}

export function invertRate(rate: string, digits = 15) {
  const { native, base } = rateRatio(rate);
  return divide(base, native, digits);
}

export function formatDisplayRate(base: string, quote: string, rate: string) {
  return `1 ${quote} = ${invertRate(rate, 6)} ${base}`;
}

export function normalizeFrankfurterServerUrl(input: string): string {
  if (!input.trim()) return '';

  const url = new URL(input.trim());
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error('Invalid Frankfurter server URL');
  }
  return url.href.replace(/\/+$/, '');
}
