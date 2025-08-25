export function amountToInteger(n, decimalPlaces = 2) {
  const multiplier = Math.pow(10, decimalPlaces);
  return Math.round(n * multiplier);
}

export function integerToAmount(n, decimalPlaces = 2) {
  const divisor = Math.pow(10, decimalPlaces);
  return parseFloat((n / divisor).toFixed(decimalPlaces));
}
