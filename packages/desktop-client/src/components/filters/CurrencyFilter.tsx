import React, { useMemo } from 'react';

import { Select } from '@actual-app/components/select';

import { useAccounts } from '@desktop-client/hooks/useAccounts';

type CurrencyFilterValue = string | string[];

/** This component only supports single- or multi-select operations. */
type CurrencyFilterOp = 'is' | 'isNot' | 'oneOf' | 'notOneOf';

type CurrencyFilterProps = {
  /** The selected value(s) of the filter. This is a controlled component. */
  value: CurrencyFilterValue;

  /** To determine the use of a single- or multi-select input. */
  op: CurrencyFilterOp;

  /** Called whenever the selected value(s) of the filter change. */
  onChange: (value: CurrencyFilterValue) => void;
};

/**
 * Component to filter on account currency.
 */
export const CurrencyFilter = ({
  value,
  op,
  onChange,
}: CurrencyFilterProps) => {
  const accounts = useAccounts();

  const multi = ['oneOf', 'notOneOf'].includes(op);

  let coercedValue: CurrencyFilterValue = value;
  if (multi) {
    coercedValue = Array.isArray(value) ? value : [];
  } else {
    coercedValue = Array.isArray(value) ? (value[0] ?? '') : value;
  }

  const availableCurrencies = useMemo(() => {
    const currenciesInUse = new Set<string>();

    accounts.forEach(account => {
      if (account.currency) {
        currenciesInUse.add(account.currency);
      } else {
        // Default to USD if no currency is specified
        currenciesInUse.add('USD');
      }
    });

    return Array.from(currenciesInUse)
      .sort()
      .map(currency => [currency, currency] as [string, string]);
  }, [accounts]);

  return (
    <Select
      options={availableCurrencies}
      value={coercedValue}
      onChange={onChange}
      style={{ marginTop: 10 }}
    />
  );
};
