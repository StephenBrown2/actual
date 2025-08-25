import React from 'react';

import { CellValue } from '@desktop-client/components/spreadsheet/CellValue';
import {
  type Binding,
  type SheetNames,
  type SheetFields,
} from '@desktop-client/spreadsheet';

type AccountBalanceProps<
  SheetName extends SheetNames,
  FieldName extends SheetFields<SheetName>,
> = {
  binding: Binding<SheetName, FieldName>;
  currency?: string;
  type?: 'financial' | 'financial-with-sign' | 'financial-no-decimals';
};

export function AccountBalance<
  SheetName extends SheetNames,
  FieldName extends SheetFields<SheetName>,
>({
  binding,
  currency,
  type = 'financial',
}: AccountBalanceProps<SheetName, FieldName>) {
  return (
    <CellValue
      binding={binding}
      type={type}
      currency={currency}
    />
  );
}
