import React, { useMemo } from 'react';

import { Autocomplete } from './Autocomplete';

import { useAccounts } from '@desktop-client/hooks/useAccounts';

type SingleCurrencyAutocompleteProps = {
  type?: 'single';
  value: string | null;
  onSelect: (id: string, value: string) => void;
  inputProps?: Record<string, unknown>;
};

type MultiCurrencyAutocompleteProps = {
  type: 'multi';
  value: string[] | null;
  onSelect: (ids: string[], id?: string) => void;
  inputProps?: Record<string, unknown>;
};

type CurrencyAutocompleteProps =
  | SingleCurrencyAutocompleteProps
  | MultiCurrencyAutocompleteProps;

export const CurrencyAutocomplete = (props: CurrencyAutocompleteProps) => {
  const accounts = useAccounts();

  const currencySuggestions = useMemo(() => {
    const currenciesInUse = new Set<string>();

    accounts.forEach(account => {
      if (account.closed === 0 && account.currency) {
        currenciesInUse.add(account.currency);
      }
    });

    return Array.from(currenciesInUse).map(currency => ({
      id: currency,
      name: currency,
    }));
  }, [accounts]);

  if (props.type === 'multi') {
    return (
      <Autocomplete
        type="multi"
        suggestions={currencySuggestions}
        value={props.value}
        onSelect={props.onSelect}
        inputProps={props.inputProps}
      />
    );
  }

  return (
    <Autocomplete
      suggestions={currencySuggestions}
      value={props.value}
      onSelect={props.onSelect}
      inputProps={props.inputProps}
    />
  );
};
