import { getCurrency, getCurrencyList, type Currency } from './getCurrency';

export function integerToMonetaryUnit(
  amount: number,
  currencyCode?: string,
): MonetaryUnit {
  return new MonetaryUnit(amount, currencyCode);
}

export type MonetaryUnitDisplayFormat = {
  locale?: string; // 'en-US', etc
  hideFraction?: boolean;
  showSymbol?: boolean;
  showCurrencyCode?: boolean;
  postSymbol?: boolean; // true: "100 $", false: "$100"
};

export class MonetaryUnit {
  private amount: bigint;
  public readonly currency: Currency;

  constructor(amount: number | bigint | string, currencyCode?: string) {
    this.currency = getCurrency(currencyCode);

    if (typeof amount === 'bigint') {
      this.amount = amount;
    } else if (typeof amount === 'string') {
      // Parse string amount - remove non-numeric chars except decimal point and negative sign
      const cleaned = amount.replace(/[^\d.-]/g, '');
      const numericAmount = parseFloat(cleaned) || 0;
      this.amount = this.toInternalValue(numericAmount);
    } else {
      this.amount = this.toInternalValue(amount);
    }
  }

  private toInternalValue(amount: number): bigint {
    // Convert to high-precision integer representation
    // We use 10^14 precision to support up to 14 decimal places
    const precision = BigInt(10 ** 14);
    const scaledAmount = Math.round(amount * Number(precision));
    return BigInt(scaledAmount);
  }

  private fromInternalValue(value: bigint): number {
    const precision = BigInt(10 ** 14);
    return Number(value) / Number(precision);
  }

  public valueOf(): bigint {
    return this.amount;
  }

  public toNumber(): number {
    return this.fromInternalValue(this.amount);
  }

  public toString(format?: MonetaryUnitDisplayFormat): string {
    const amount = this.toNumber();
    const decimalPlaces = format?.hideFraction
      ? 0
      : this.currency.decimalDigits;

    // Create formatter with specified locale or default
    const locale = format?.locale || 'en-US';
    const formatter = new Intl.NumberFormat(locale, {
      minimumFractionDigits: decimalPlaces,
      maximumFractionDigits: decimalPlaces,
    });

    let formattedAmount = formatter.format(amount);

    // Apply currency symbol if requested
    if (format?.showSymbol && this.currency.currencySymbol) {
      const symbol = this.currency.currencySymbol;
      const isNegative = amount < 0;

      if (format?.postSymbol) {
        formattedAmount = `${formattedAmount} ${symbol}`;
      } else {
        // For negative amounts, place the negative sign before the currency symbol
        if (isNegative) {
          // Remove the negative sign from the formatted amount
          const positiveAmount = formattedAmount.replace('-', '');
          formattedAmount = `-${symbol}${positiveAmount}`;
        } else {
          formattedAmount = `${symbol}${formattedAmount}`;
        }
      }
    }

    // Apply currency code if requested
    if (format?.showCurrencyCode && this.currency.isoCode) {
      formattedAmount = `${formattedAmount} ${this.currency.isoCode}`;
    }

    return formattedAmount;
  }

  public convertTo(
    targetCurrency: Currency | string,
    exchangeRate: number,
  ): MonetaryUnit {
    const target =
      typeof targetCurrency === 'string'
        ? getCurrency(targetCurrency)
        : targetCurrency;
    const currentAmount = this.toNumber();
    const convertedAmount = currentAmount * exchangeRate;
    return new MonetaryUnit(convertedAmount, target.isoCode);
  }

  public add(other: MonetaryUnit): MonetaryUnit {
    if (this.currency.isoCode !== other.currency.isoCode) {
      throw new Error(
        `Cannot add different currencies: ${this.currency.isoCode} and ${other.currency.isoCode}`,
      );
    }
    const result = this.amount + other.amount;
    return new MonetaryUnit(
      this.fromInternalValue(result),
      this.currency.isoCode,
    );
  }

  public subtract(other: MonetaryUnit): MonetaryUnit {
    if (this.currency.isoCode !== other.currency.isoCode) {
      throw new Error(
        `Cannot subtract different currencies: ${this.currency.isoCode} and ${other.currency.isoCode}`,
      );
    }
    const result = this.amount - other.amount;
    return new MonetaryUnit(
      this.fromInternalValue(result),
      this.currency.isoCode,
    );
  }

  public multiply(factor: number): MonetaryUnit {
    const result =
      (this.amount * BigInt(Math.round(factor * 10000))) / BigInt(10000);
    return new MonetaryUnit(
      this.fromInternalValue(result),
      this.currency.isoCode,
    );
  }

  public divide(divisor: number): MonetaryUnit {
    if (divisor === 0) {
      throw new Error('Cannot divide by zero');
    }
    const result =
      (this.amount * BigInt(10000)) / BigInt(Math.round(divisor * 10000));
    return new MonetaryUnit(
      this.fromInternalValue(result),
      this.currency.isoCode,
    );
  }

  public equals(other: MonetaryUnit): boolean {
    return (
      this.currency.isoCode === other.currency.isoCode &&
      this.amount === other.amount
    );
  }

  public isPositive(): boolean {
    return this.amount > 0n;
  }

  public isNegative(): boolean {
    return this.amount < 0n;
  }

  public isZero(): boolean {
    return this.amount === 0n;
  }

  public abs(): MonetaryUnit {
    return new MonetaryUnit(
      this.fromInternalValue(this.amount < 0n ? -this.amount : this.amount),
      this.currency.isoCode,
    );
  }

  public negate(): MonetaryUnit {
    return new MonetaryUnit(
      this.fromInternalValue(-this.amount),
      this.currency.isoCode,
    );
  }

  // Convert to integer amount compatible with existing Actual Budget system
  public toIntegerAmount(targetDecimalPlaces?: number): number {
    const decimalPlaces = targetDecimalPlaces ?? this.currency.decimalDigits;
    const amount = this.toNumber();
    return Math.round(amount * Math.pow(10, decimalPlaces));
  }

  // Create from integer amount (reverse of toIntegerAmount)
  public static fromIntegerAmount(
    integerAmount: number,
    currencyCode?: string,
    sourceDecimalPlaces?: number,
  ): MonetaryUnit {
    const currency = getCurrency(currencyCode);
    const decimalPlaces = sourceDecimalPlaces ?? currency.decimalDigits;
    const amount = integerAmount / Math.pow(10, decimalPlaces);
    return new MonetaryUnit(amount, currencyCode);
  }

  // Future: Exchange rate functionality
  public getExchangeRate(): number {
    // TODO: Implement exchange rate retrieval
    throw new Error('Exchange rate functionality not yet implemented');
  }
}

export { getCurrency, getCurrencyList, type Currency };
