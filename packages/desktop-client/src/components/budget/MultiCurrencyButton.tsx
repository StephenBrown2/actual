import React, { type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { SvgGlobe } from '@actual-app/components/icons/v1';
import { theme } from '@actual-app/components/theme';
import { cx, css } from '@emotion/css';

import { type CategoryEntity } from 'loot-core/types/models';

import { useMultiCurrency } from '@desktop-client/hooks/useMultiCurrency';
import { useOnBudgetCurrencies } from '@desktop-client/hooks/useOnBudgetCurrencies';

type MultiCurrencyButtonProps = {
  category: CategoryEntity;
  width?: number;
  height?: number;
  defaultColor?: string;
  style?: CSSProperties;
  showPlaceholder?: boolean;
  onToggleMultiCurrency?: (categoryId: string) => void;
};

export function MultiCurrencyButton({
  category,
  width = 12,
  height = 12,
  defaultColor = theme.buttonNormalText,
  style,
  showPlaceholder = false,
  onToggleMultiCurrency,
}: MultiCurrencyButtonProps) {
  const { t } = useTranslation();
  const { isMultiCurrencyEnabled } = useMultiCurrency();
  const { currencies, isLoading } = useOnBudgetCurrencies();

  // Only show button if:
  // 1. Multi-currency is enabled globally
  // 2. Not an income category
  // 3. There are multiple currencies available from on-budget accounts
  if (
    !isMultiCurrencyEnabled ||
    category.is_income ||
    isLoading ||
    currencies.length <= 1
  ) {
    return null;
  }

  return (
    <Button
      variant="bare"
      aria-label={t('Toggle multi-currency budgeting')}
      className={cx(
        'hover-visible',
        css({
          color: defaultColor,
          opacity: showPlaceholder ? 1 : 0.7,
          '&:hover': {
            opacity: 1,
          },
          ...style,
        }),
      )}
      onPress={() => {
        console.log(
          'MultiCurrencyButton: Button clicked for category:',
          category.id,
        );
        onToggleMultiCurrency?.(category.id);
      }}
    >
      <SvgGlobe style={{ width, height, flexShrink: 0 }} />
    </Button>
  );
}
