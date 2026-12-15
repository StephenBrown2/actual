import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { Select } from '@actual-app/components/select';
import {
  defaultCurrencySpacing,
  placeCurrencySymbol,
} from '@actual-app/core/shared/currencies';
import type { Currency } from '@actual-app/core/shared/currencies';

import { Checkbox } from '#components/forms';

import { SettingsRow } from './SettingsRow';

export function CurrencySymbolFields({
  currency,
  symbolPosition,
  spaceBetween,
  onPositionChange,
  onSpacingChange,
}: {
  currency: Currency;
  symbolPosition: string;
  spaceBetween?: boolean;
  onPositionChange: (value: 'before' | 'after') => void;
  onSpacingChange?: (value: string) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const spacingId = useId();
  function positionOption(side: 'before' | 'after', label: string) {
    const preview = placeCurrencySymbol(
      '100',
      currency.symbol,
      side,
      spaceBetween ?? defaultCurrencySpacing(currency, side === 'before'),
    );
    return [side, `${label} (${t('e.g.')} ${preview})`] as const;
  }

  return (
    <>
      <SettingsRow
        htmlFor={id}
        titleId={id + '-label'}
        title={t('Symbol position')}
        control={
          <Select
            id={id}
            aria-labelledby={id + '-label ' + id}
            value={symbolPosition === 'after' ? 'after' : 'before'}
            onChange={onPositionChange}
            options={[
              positionOption('before', t('Before amount')),
              positionOption('after', t('After amount')),
            ]}
            style={{ maxWidth: '100%' }}
          />
        }
      />

      {onSpacingChange && (
        <SettingsRow
          htmlFor={spacingId}
          title={t('Add space between amount and symbol')}
          control={
            <Checkbox
              id={spacingId}
              checked={spaceBetween}
              onChange={e =>
                onSpacingChange(e.target.checked ? 'true' : 'false')
              }
              style={{ marginRight: 0 }}
            />
          }
        />
      )}
    </>
  );
}
