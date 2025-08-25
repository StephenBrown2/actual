import React, { useMemo } from 'react';

import { Autocomplete } from './Autocomplete';

import { useAccounts } from '@desktop-client/hooks/useAccounts';

type CurrencyAutocompleteProps = {
  type: 'single' | 'multi';
  value: string | string[];
  onSelect: (value: string | string[]) => void;
  inputProps?: Record<string, unknown>;
};

export const CurrencyAutocomplete = ({
  type,
  value,
  onSelect,
  inputProps = {},
}: CurrencyAutocompleteProps) => {
  const accounts = useAccounts();

  const currencySuggestions = useMemo(() => {
    const currenciesInUse = new Set<string>();

    accounts.forEach(account => {
      if (account.currency) {
        currenciesInUse.add(account.currency);
      } else {
        // Default to USD if no currency is specified
        currenciesInUse.add('USD');
      }
    });

    return Array.from(currenciesInUse).sort().map(currency => ({
      id: currency,
      name: currency,
    }));
  }, [accounts]);

  return (
    <Autocomplete
      type={type}
      suggestions={currencySuggestions}
      value={value}
      onSelect={onSelect}
      inputProps={inputProps}
    />
  );
};
