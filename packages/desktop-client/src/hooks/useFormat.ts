import { useEffect, useMemo } from 'react';

import { evalArithmetic } from '@actual-app/core/shared/arithmetic';
import {
  placeCurrencySymbol,
  resolveMoneyFormat,
} from '@actual-app/core/shared/currencies';
import type { Currency } from '@actual-app/core/shared/currencies';
import {
  amountToInteger,
  currencyToAmount,
  currencyToInteger,
  getNumberFormat,
  integerToAmount,
  integerToCurrency,
  parseNumberFormat,
  readAmountPrecision,
  setNumberFormat,
} from '@actual-app/core/shared/util';
import type {
  AmountPrecision,
  IntegerAmount,
} from '@actual-app/core/shared/util';

import { useAccountCurrency } from './currencyFormatContext';
import type { Account } from './currencyFormatContext';
import { useSyncedPref } from './useSyncedPref';

export type FormatType =
  | 'string'
  | 'number'
  | 'percentage'
  | 'financial'
  | 'financial-with-sign'
  | 'financial-no-decimals';

export type UseFormatResult = {
  (value: unknown, type?: FormatType): string;
  forEdit: (value: IntegerAmount) => string;
  fromEdit: (
    value: string,
    defaultValue?: number | null,
  ) => IntegerAmount | null;
  currency: Currency;
  inputDecimalPlaces: AmountPrecision;
  precision: AmountPrecision;
};

export type FormatResult = {
  numericValue?: number;
  formattedString: string;
};

function format(
  value: unknown,
  type: FormatType,
  formatter: { format: (value: number) => string },
  precision: AmountPrecision,
  thousandsSeparator: string,
): FormatResult {
  switch (type) {
    case 'string': {
      const val = JSON.stringify(value);

      if (val.charAt(0) === '"' && val.charAt(val.length - 1) === '"') {
        return { formattedString: val.slice(1, -1) };
      }
      return { formattedString: val };
    }
    case 'number':
      if (typeof value !== 'number') {
        throw new Error(
          'Value is not a number (' + typeof value + '): ' + value,
        );
      }
      return { numericValue: value, formattedString: formatter.format(value) };
    case 'percentage':
      return { formattedString: value + '%' };
    case 'financial-with-sign':
    case 'financial-no-decimals':
    case 'financial': {
      let localValue = value;
      if (localValue == null || localValue === '') {
        localValue = 0;
      } else if (typeof localValue === 'string') {
        // Spreadsheet values arrive as integer strings. A formatted amount
        // with separators is already in major units.
        const parsed = /^-?\d+$/.test(localValue.trim())
          ? Number(localValue)
          : currencyToInteger(localValue, precision, thousandsSeparator);
        if (parsed == null) {
          throw new Error(`Invalid numeric value: ${localValue}`);
        }
        localValue = parsed;
      }

      if (typeof localValue !== 'number') {
        throw new Error(
          'Value is not a number (' + typeof localValue + '): ' + localValue,
        );
      }

      return {
        numericValue: localValue,
        formattedString: integerToCurrency(localValue, formatter, precision),
      };
    }
    default:
      throw new Error('Unknown format type: ' + type);
  }
}

/** Formats for `forAccount`, or else for the account the component is in. */
export function useFormat(forAccount?: Account): UseFormatResult {
  const context = useAccountCurrency();
  const account = forAccount?.currency ? forAccount : context;
  const [filePrecision] = useSyncedPref('amountPrecision');

  const [numberFormatPref] = useSyncedPref('numberFormat');
  const [hideFractionPref] = useSyncedPref('hideFraction');
  const [defaultCurrencyCodePref] = useSyncedPref('defaultCurrencyCode');
  const [symbolPositionPref] = useSyncedPref('currencySymbolPosition');
  const [spaceEnabledPref] = useSyncedPref(
    'currencySpaceBetweenAmountAndSymbol',
  );

  const {
    currency: activeCurrency,
    precision,
    inputDecimalPlaces: displayPlaces,
    symbolPosition,
    spaceBetween,
  } = resolveMoneyFormat(
    {
      defaultCurrencyCode: account?.currency ?? defaultCurrencyCodePref,
      hideFraction: hideFractionPref,
      currencySymbolPosition: symbolPositionPref,
      currencySpaceBetweenAmountAndSymbol: spaceEnabledPref,
    },
    account?.currency_precision ?? readAmountPrecision(filePrecision),
  );

  const inputDecimalPlaces = account ? precision : displayPlaces;

  const { format: numberFormat, hideFraction } = parseNumberFormat({
    format: numberFormatPref,
    hideFraction: hideFractionPref === 'true',
  });

  const { thousandsSeparator } = getNumberFormat({
    format: numberFormat,
    hideFraction,
  });

  useEffect(() => {
    setNumberFormat({ format: numberFormat, hideFraction });
  }, [numberFormat, hideFraction]);

  return useMemo(() => {
    const formatDisplay = (
      value: unknown,
      type: FormatType = 'string',
    ): string => {
      const isFinancialType =
        type === 'financial' ||
        type === 'financial-with-sign' ||
        type === 'financial-no-decimals';

      const displayDecimalPlaces =
        type === 'financial-no-decimals'
          ? 0
          : isFinancialType
            ? inputDecimalPlaces
            : undefined;
      const intlFormatter = getNumberFormat({
        format: numberFormat,
        decimalPlaces: displayDecimalPlaces,
      }).formatter;

      const { numericValue, formattedString } = format(
        value,
        type,
        intlFormatter,
        precision,
        thousandsSeparator,
      );

      let styledValue = formattedString;
      if (isFinancialType && activeCurrency && activeCurrency.code !== '') {
        styledValue = placeCurrencySymbol(
          formattedString,
          activeCurrency.symbol,
          symbolPosition,
          spaceBetween,
        );
      }

      if (
        type === 'financial-with-sign' &&
        numericValue != null &&
        numericValue >= 0
      ) {
        return '+' + styledValue;
      }
      return styledValue;
    };

    const forEdit = (value: IntegerAmount) => {
      const amount = integerToAmount(value, precision);
      // Preserve a stored fraction when the display currency has fewer places.
      const decimalPlaces =
        value % 10 ** (precision - inputDecimalPlaces) === 0
          ? inputDecimalPlaces
          : precision;
      const editFormatter = getNumberFormat({
        format: numberFormat,
        decimalPlaces,
      }).formatter;
      return editFormatter.format(amount);
    };

    const fromEdit = (
      value: string,
      defaultValue: number | null = null,
    ): IntegerAmount | null => {
      if (value == null) {
        return defaultValue;
      }

      const trimmed = value.trim();
      if (trimmed === '') {
        return defaultValue;
      }

      // strip directional formatting characters and letters
      const normalized = trimmed
        .replaceAll(activeCurrency.symbol, '')
        .replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '')
        .replace(/\p{L}+/gu, '');
      let numericValue: number | null = evalArithmetic(
        normalized,
        null,
        thousandsSeparator,
      );

      if (numericValue === null || isNaN(numericValue)) {
        numericValue = currencyToAmount(normalized, thousandsSeparator);
      }

      if (numericValue !== null && !isNaN(numericValue)) {
        return amountToInteger(numericValue, precision);
      }

      return defaultValue;
    };

    return Object.assign(formatDisplay, {
      forEdit,
      fromEdit,
      currency: activeCurrency,
      precision,
      inputDecimalPlaces,
    });
  }, [
    activeCurrency,
    numberFormat,
    symbolPosition,
    spaceBetween,
    inputDecimalPlaces,
    precision,
    thousandsSeparator,
  ]);
}
