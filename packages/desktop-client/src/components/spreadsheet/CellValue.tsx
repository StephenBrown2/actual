// @ts-strict-ignore
import React, {
  type ComponentPropsWithoutRef,
  type ReactNode,
  type CSSProperties,
} from 'react';

import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';

import { PrivacyFilter } from '@desktop-client/components/PrivacyFilter';
import { type FormatType, useFormat } from '@desktop-client/hooks/useFormat';
import { useMultiCurrencyFormat } from '@desktop-client/hooks/useMultiCurrencyFormat';
import { useSheetName } from '@desktop-client/hooks/useSheetName';
import { useSheetValue } from '@desktop-client/hooks/useSheetValue';
import {
  type Binding,
  type SheetNames,
  type SheetFields,
  type Spreadsheets,
} from '@desktop-client/spreadsheet';

type CellValueProps<
  SheetName extends SheetNames,
  FieldName extends SheetFields<SheetName>,
> = {
  children?: ({
    type,
    name,
    value,
    currency,
  }: {
    type?: FormatType;
    name: string;
    value: Spreadsheets[SheetName][FieldName];
    currency?: string;
  }) => ReactNode;
  binding: Binding<SheetName, FieldName>;
  type?: FormatType;
  currency?: string; // Optional currency override for multi-currency support
};

export function CellValue<
  SheetName extends SheetNames,
  FieldName extends SheetFields<SheetName>,
>({
  type,
  binding,
  children,
  currency,
  ...props
}: CellValueProps<SheetName, FieldName>) {
  const { fullSheetName } = useSheetName(binding);
  const sheetValue = useSheetValue(binding);

  return typeof children === 'function' ? (
    <>{children({ type, name: fullSheetName, value: sheetValue, currency })}</>
  ) : (
    <CellValueText
      type={type}
      name={fullSheetName}
      value={sheetValue}
      currency={currency}
      {...props}
    />
  );
}

const PRIVACY_FILTER_TYPES = ['financial', 'financial-with-sign'];

type CellValueTextProps<
  SheetName extends SheetNames,
  FieldName extends SheetFields<SheetName>,
> = Omit<ComponentPropsWithoutRef<typeof Text>, 'value'> & {
  type?: FormatType;
  name: string;
  value: Spreadsheets[SheetName][FieldName];
  style?: CSSProperties;
  currency?: string; // Optional currency override for multi-currency support
  formatter?: (
    value: Spreadsheets[SheetName][FieldName],
    type?: FormatType,
  ) => string;
};

export function CellValueText<
  SheetName extends SheetNames,
  FieldName extends SheetFields<SheetName>,
>({
  type,
  name,
  value,
  formatter,
  style,
  currency,
  ...props
}: CellValueTextProps<SheetName, FieldName>) {
  const format = useFormat();
  const { formatFromIntegerAmount } = useMultiCurrencyFormat();

  // Use custom currency formatter if currency is provided and type is financial
  const isFinancial =
    type === 'financial' ||
    type === 'financial-with-sign' ||
    type === 'financial-no-decimals';

  const customFormatter =
    currency && isFinancial
      ? (val: unknown, formatType?: FormatType) => {
          // Handle the financial formatting with specific currency
          if (typeof val === 'number') {
            let formattedValue = formatFromIntegerAmount(val, currency);

            // Add sign prefix for financial-with-sign type
            if (formatType === 'financial-with-sign' && val >= 0) {
              formattedValue = '+' + formattedValue;
            }

            return formattedValue;
          }
          return format(val, formatType);
        }
      : undefined;

  const activeFormatter = customFormatter || formatter || format;

  return (
    <Text
      style={{
        ...(isFinancial && styles.tnum),
        ...(isFinancial && { whiteSpace: 'nowrap' }),
        ...style,
      }}
      data-testid={name}
      data-cellname={name}
      {...props}
    >
      <PrivacyFilter activationFilters={[PRIVACY_FILTER_TYPES.includes(type)]}>
        {activeFormatter(value, type)}
      </PrivacyFilter>
    </Text>
  );
}
