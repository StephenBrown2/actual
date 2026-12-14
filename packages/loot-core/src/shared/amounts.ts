// A file's scale is fixed at creation. Files predating this field always
// stored hundredths, including files displaying whole yen.
export type AmountPrecision = 0 | 2 | 3;

export function readAmountPrecision(value?: string): AmountPrecision {
  switch (value) {
    case undefined:
    case '2':
      return 2;
    case '0':
      return 0;
    case '3':
      return 3;
    default:
      throw new Error('Unsupported amount precision: ' + value);
  }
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
