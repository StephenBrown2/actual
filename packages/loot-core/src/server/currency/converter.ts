import { getCurrency } from '../../shared/currencies';
import { MonetaryUnit } from '../../shared/currency';
import * as db from '../db';
import { exchangeRateService } from '../exchange-rate';

import { getDefaultCurrency } from './prefs';

export interface CurrencyConversion {
  fromAmount: MonetaryUnit;
  toAmount: MonetaryUnit;
  rate: number;
  date: string;
  source: 'api' | 'manual' | 'fixed';
}

export class CurrencyConverter {
  async convert(
    amount: MonetaryUnit,
    toCurrency: string,
    date?: string,
    manualRate?: number,
  ): Promise<CurrencyConversion | null> {
    const targetCurrency = getCurrency(toCurrency);

    if (amount.currency.code === targetCurrency.code) {
      return {
        fromAmount: amount,
        toAmount: amount,
        rate: 1.0,
        date: date || new Date().toISOString().split('T')[0],
        source: 'fixed',
      };
    }

    let rate: number | null;
    let source: 'api' | 'manual' | 'fixed';

    if (manualRate !== undefined) {
      rate = manualRate;
      source = 'manual';
    } else {
      rate = await exchangeRateService.getRate(
        amount.currency.code,
        targetCurrency.code,
        date,
      );
      source = 'api';
    }

    if (rate === null) {
      return null;
    }

    const convertedAmount = amount.convertTo(targetCurrency, rate);

    return {
      fromAmount: amount,
      toAmount: convertedAmount,
      rate,
      date: date || new Date().toISOString().split('T')[0],
      source,
    };
  }

  async convertToBaseCurrency(
    amount: MonetaryUnit,
    date?: string,
  ): Promise<CurrencyConversion | null> {
    const baseCurrency = await this.getBaseCurrency();
    return this.convert(amount, baseCurrency, date);
  }

  async getBaseCurrency(): Promise<string> {
    const pref = await db.first<{ value: string }>(
      'SELECT value FROM preferences WHERE id = ?',
      ['baseCurrency'],
    );
    return pref?.value || (await getDefaultCurrency());
  }

  async convertTransactionAmount(
    amount: number,
    fromCurrency: string,
    toCurrency?: string,
    date?: string,
    manualRate?: number,
  ): Promise<{
    convertedAmount: number;
    rate: number;
    source: 'api' | 'manual' | 'fixed';
  } | null> {
    const targetCurrency = toCurrency || (await this.getBaseCurrency());
    const fromMonetary = new MonetaryUnit(amount, fromCurrency);

    const conversion = await this.convert(
      fromMonetary,
      targetCurrency,
      date,
      manualRate,
    );
    if (!conversion) {
      return null;
    }

    return {
      convertedAmount: conversion.toAmount.toNumber(),
      rate: conversion.rate,
      source: conversion.source,
    };
  }

  // Helper for converting integer amounts (Actual Budget's internal format)
  async convertIntegerAmount(
    integerAmount: number,
    fromCurrency: string,
    toCurrency?: string,
    date?: string,
  ): Promise<{
    convertedAmount: number;
    rate: number;
    source: 'api' | 'manual' | 'fixed';
  } | null> {
    const targetCurrency = toCurrency || (await this.getBaseCurrency());
    const fromCurrencyInfo = getCurrency(fromCurrency);

    // Convert integer to actual amount
    const actualAmount =
      integerAmount / Math.pow(10, fromCurrencyInfo.decimalPlaces);

    const result = await this.convertTransactionAmount(
      actualAmount,
      fromCurrency,
      targetCurrency,
      date,
    );

    if (!result) {
      return null;
    }

    // Convert back to integer format for target currency
    const toCurrencyInfo = getCurrency(targetCurrency);
    const convertedIntegerAmount = Math.round(
      result.convertedAmount * Math.pow(10, toCurrencyInfo.decimalPlaces),
    );

    return {
      convertedAmount: convertedIntegerAmount,
      rate: result.rate,
      source: result.source,
    };
  }

  // Get the rate between two currencies for a specific date
  async getExchangeRate(
    fromCurrency: string,
    toCurrency: string,
    date?: string,
  ): Promise<number | null> {
    return exchangeRateService.getRate(fromCurrency, toCurrency, date);
  }

  // Format currency amounts for display
  formatMultiCurrencyAmount(
    amounts: { amount: MonetaryUnit; isBaseCurrency?: boolean }[],
  ): string {
    if (amounts.length === 0) return '';
    if (amounts.length === 1) {
      return amounts[0].amount.toString({ showSymbol: true });
    }

    // Sort by base currency first, then alphabetically
    const sorted = amounts.sort((a, b) => {
      if (a.isBaseCurrency && !b.isBaseCurrency) return -1;
      if (!a.isBaseCurrency && b.isBaseCurrency) return 1;
      return a.amount.currency.code.localeCompare(b.amount.currency.code);
    });

    const formatted = sorted
      .map(({ amount }) => amount.toString({ showSymbol: true }))
      .join(', ');

    // If there's a base currency total, append it
    const baseCurrencyItem = sorted.find(item => item.isBaseCurrency);
    if (baseCurrencyItem && sorted.length > 1) {
      const total = baseCurrencyItem.amount.toString({ showSymbol: true });
      return `${formatted}: ${total}`;
    }

    return formatted;
  }
}

export const currencyConverter = new CurrencyConverter();
