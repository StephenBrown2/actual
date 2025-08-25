import { useState, useCallback, useMemo, type ChangeEvent } from 'react';
import { Trans } from 'react-i18next';

import {
  MonetaryUnit,
  getCurrency,
  getCurrencyList,
} from 'loot-core/shared/currency';

import { useMultiCurrencyFormat } from '@desktop-client/hooks/useMultiCurrencyFormat';

type CurrencyInputProps = {
  value?: MonetaryUnit | number;
  currency?: string;
  placeholder?: string;
  onChange?: (amount: MonetaryUnit | null) => void;
  onCurrencyChange?: (currency: string) => void;
  allowedCurrencies?: string[];
  disabled?: boolean;
  className?: string;
  showCurrencySelector?: boolean;
  autoFocus?: boolean;
};

export function CurrencyInput({
  value,
  currency,
  placeholder = '0.00',
  onChange,
  onCurrencyChange,
  allowedCurrencies,
  disabled = false,
  className,
  showCurrencySelector = true,
  autoFocus = false,
}: CurrencyInputProps) {
  const {
    formatSingleCurrency,
    parseToIntegerAmount,
    baseCurrency,
    getAvailableCurrencies,
  } = useMultiCurrencyFormat();
  const [inputValue, setInputValue] = useState('');
  const [isEditing, setIsEditing] = useState(false);

  const currentCurrency = currency || baseCurrency;

  const displayValue = useMemo(() => {
    if (isEditing) return inputValue;

    if (value instanceof MonetaryUnit) {
      return formatSingleCurrency(value, undefined, { showSymbol: false });
    } else if (typeof value === 'number') {
      return formatSingleCurrency(value, currentCurrency, {
        showSymbol: false,
      });
    }

    return '';
  }, [value, currentCurrency, formatSingleCurrency, inputValue, isEditing]);

  const availableCurrencies = useMemo(() => {
    const allCurrenciesObj = getAvailableCurrencies();
    const allCurrencies = Object.values(allCurrenciesObj);
    if (allowedCurrencies) {
      return allCurrencies.filter(curr =>
        allowedCurrencies.includes(curr.isoCode),
      );
    }
    return allCurrencies;
  }, [getAvailableCurrencies, allowedCurrencies]);

  const handleInputChange = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      const newValue = e.target.value;
      setInputValue(newValue);

      if (newValue.trim() === '') {
        onChange?.(null);
        return;
      }

      try {
        const monetaryUnit = new MonetaryUnit(newValue, currentCurrency);
        onChange?.(monetaryUnit);
      } catch {
        // Invalid input, don't call onChange
      }
    },
    [currentCurrency, onChange],
  );

  const handleInputFocus = useCallback(() => {
    setIsEditing(true);
    setInputValue(displayValue);
  }, [displayValue]);

  const handleInputBlur = useCallback(() => {
    setIsEditing(false);
    setInputValue('');
  }, []);

  const handleCurrencyChange = useCallback(
    (e: ChangeEvent<HTMLSelectElement>) => {
      const newCurrency = e.target.value;
      onCurrencyChange?.(newCurrency);

      // Convert existing value to new currency if needed
      if (
        value instanceof MonetaryUnit &&
        value.currency.isoCode !== newCurrency
      ) {
        // For now, just change currency without conversion
        // In a real implementation, this would use exchange rates
        const newValue = new MonetaryUnit(value.toNumber(), newCurrency);
        onChange?.(newValue);
      }
    },
    [value, onChange, onCurrencyChange],
  );

  const currencySymbol = useMemo(() => {
    try {
      return getCurrency(currentCurrency).currencySymbol;
    } catch {
      return currentCurrency;
    }
  }, [currentCurrency]);

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        opacity: disabled ? 0.6 : 1,
      }}
      className={className}
    >
      <div style={{ position: 'relative', flex: 1 }}>
        <input
          type="text"
          value={displayValue}
          onChange={handleInputChange}
          onFocus={handleInputFocus}
          onBlur={handleInputBlur}
          placeholder={placeholder}
          disabled={disabled}
          autoFocus={autoFocus}
          style={{
            width: '100%',
            textAlign: 'right',
            paddingLeft: '32px', // Space for currency symbol
            padding: '8px',
            border: '1px solid #ccc',
            borderRadius: '4px',
            fontSize: '14px',
          }}
        />
        <div
          style={{
            position: 'absolute',
            left: '8px',
            top: '50%',
            transform: 'translateY(-50%)',
            color: '#666',
            pointerEvents: 'none',
            fontSize: '14px',
          }}
        >
          {currencySymbol}
        </div>
      </div>

      {showCurrencySelector && (
        <select
          value={currentCurrency}
          onChange={handleCurrencyChange}
          disabled={disabled}
          style={{
            minWidth: '80px',
            padding: '8px',
            border: '1px solid #ccc',
            borderRadius: '4px',
            fontSize: '14px',
          }}
        >
          {availableCurrencies.map(curr => (
            <option key={curr.isoCode} value={curr.isoCode}>
              {curr.isoCode}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

type MultiCurrencyAllocationProps = {
  allocations: Array<{
    currency: string;
    amount: MonetaryUnit;
  }>;
  onAllocationChange: (
    allocations: Array<{ currency: string; amount: MonetaryUnit }>,
  ) => void;
  allowedCurrencies?: string[];
  totalBudgeted?: MonetaryUnit; // In base currency
  disabled?: boolean;
};

export function MultiCurrencyAllocation({
  allocations,
  onAllocationChange,
  allowedCurrencies,
  totalBudgeted,
  disabled = false,
}: MultiCurrencyAllocationProps) {
  const { formatSingleCurrency, formatMultiCurrency, baseCurrency } =
    useMultiCurrencyFormat();
  const [showAddCurrency, setShowAddCurrency] = useState(false);

  const handleAmountChange = useCallback(
    (index: number, amount: MonetaryUnit | null) => {
      const newAllocations = [...allocations];
      if (amount === null) {
        newAllocations.splice(index, 1);
      } else {
        newAllocations[index] = { ...newAllocations[index], amount };
      }
      onAllocationChange(newAllocations);
    },
    [allocations, onAllocationChange],
  );

  const handleCurrencyChange = useCallback(
    (index: number, currency: string) => {
      const newAllocations = [...allocations];
      newAllocations[index] = {
        ...newAllocations[index],
        currency,
        amount: new MonetaryUnit(
          newAllocations[index].amount.toNumber(),
          currency,
        ),
      };
      onAllocationChange(newAllocations);
    },
    [allocations, onAllocationChange],
  );

  const handleAddCurrency = useCallback(
    (e: ChangeEvent<HTMLSelectElement>) => {
      const currency = e.target.value;
      if (currency) {
        const newAllocations = [
          ...allocations,
          {
            currency,
            amount: new MonetaryUnit(0, currency),
          },
        ];
        onAllocationChange(newAllocations);
        setShowAddCurrency(false);
        e.target.value = '';
      }
    },
    [allocations, onAllocationChange],
  );

  const handleRemoveAllocation = useCallback(
    (index: number) => {
      const newAllocations = allocations.filter((_, i) => i !== index);
      onAllocationChange(newAllocations);
    },
    [allocations, onAllocationChange],
  );

  const usedCurrencies = useMemo(
    () => new Set(allocations.map(a => a.currency)),
    [allocations],
  );

  const availableNewCurrencies = useMemo(() => {
    const all = allowedCurrencies || ['USD', 'EUR', 'GBP', 'JPY', 'CAD', 'AUD'];
    return all.filter(currency => !usedCurrencies.has(currency));
  }, [allowedCurrencies, usedCurrencies]);

  const totalDisplay = useMemo(() => {
    if (allocations.length === 0) return null;

    const multiCurrencyAmounts = allocations.map(({ currency, amount }) => ({
      currency,
      amount: amount.toNumber(),
      isBaseCurrency: currency === baseCurrency,
    }));

    return formatMultiCurrency(multiCurrencyAmounts, {
      combineDisplay: true,
      sortBaseCurrencyFirst: true,
    });
  }, [allocations, baseCurrency, formatMultiCurrency]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      {allocations.map((allocation, index) => (
        <div
          key={`${allocation.currency}-${index}`}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '8px',
            border: '1px solid #e0e0e0',
            borderRadius: '4px',
          }}
        >
          <CurrencyInput
            value={allocation.amount}
            currency={allocation.currency}
            onChange={amount => handleAmountChange(index, amount)}
            onCurrencyChange={currency => handleCurrencyChange(index, currency)}
            allowedCurrencies={allowedCurrencies}
            disabled={disabled}
          />

          {allocations.length > 1 && (
            <button
              type="button"
              onClick={() => handleRemoveAllocation(index)}
              disabled={disabled}
              style={{
                background: 'none',
                border: 'none',
                color: '#cc0000',
                padding: '4px 8px',
                fontSize: '16px',
                cursor: disabled ? 'default' : 'pointer',
              }}
            >
              ×
            </button>
          )}
        </div>
      ))}

      {availableNewCurrencies.length > 0 && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          {!showAddCurrency ? (
            <button
              type="button"
              onClick={() => setShowAddCurrency(true)}
              disabled={disabled}
              style={{
                background: 'none',
                border: 'none',
                color: '#0066cc',
                fontSize: '14px',
                cursor: disabled ? 'default' : 'pointer',
                textDecoration: 'underline',
              }}
            >
              + Add Currency
            </button>
          ) : (
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <select
                onChange={handleAddCurrency}
                disabled={disabled}
                style={{
                  padding: '8px',
                  border: '1px solid #ccc',
                  borderRadius: '4px',
                  fontSize: '14px',
                }}
              >
                <option value="">Select currency...</option>
                {availableNewCurrencies.map(currency => (
                  <option key={currency} value={currency}>
                    {currency}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setShowAddCurrency(false)}
                disabled={disabled}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: disabled ? 'default' : 'pointer',
                  fontSize: '14px',
                }}
              >
                <Trans>Cancel</Trans>
              </button>
            </div>
          )}
        </div>
      )}

      {totalDisplay && (
        <div
          style={{
            marginTop: '8px',
            padding: '12px',
            backgroundColor: '#f5f5f5',
            borderRadius: '4px',
            fontSize: '14px',
            fontWeight: 'bold',
          }}
        >
          Total: {totalDisplay}
        </div>
      )}
    </div>
  );
}
