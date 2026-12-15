import type { ComponentProps } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { spacing } from '@actual-app/components/tokens';
import {
  currencyPreferences,
  getCurrency,
  placeCurrencySymbol,
} from '@actual-app/core/shared/currencies';

import type { NewBudgetDraft } from '#components/manager/CreateBudget';
import { CurrencySymbolFields } from '#components/settings/Currency';
import { FormatFields } from '#components/settings/FormatFields';
import { useDaysOfWeek } from '#hooks/useDaysOfWeek';
import { dateFormats, numberFormatOptions } from '#util/budgetFormats';

import { CollapsibleSection } from './CollapsibleSection';

type FormattingOptionsProps = Omit<
  ComponentProps<typeof FormatFields>,
  'idPrefix' | 'currencyFields' | 'decimalPlaces'
> & {
  currency: NewBudgetDraft['currency'];
  onCurrencyChange: (value: NewBudgetDraft['currency']) => void;
  isExpanded: boolean;
  onIsExpandedChange: (isExpanded: boolean) => void;
};

/**
 * How the new budget writes numbers and dates. Folded away until asked for,
 * as the values it starts on suit most: its heading says what they are.
 */
export function FormattingOptions({
  isExpanded,
  onIsExpandedChange,
  currency,
  onCurrencyChange,
  ...formats
}: FormattingOptionsProps) {
  const { t } = useTranslation();
  const daysOfWeek = useDaysOfWeek();

  const selected = getCurrency(currency?.defaultCurrencyCode ?? '');
  const numberFormat = numberFormatOptions(selected.decimalPlaces).find(
    ([value]) => value === formats.numberFormat,
  )?.[1];
  const dateFormat = dateFormats.find(
    format => format.value === formats.dateFormat,
  );
  const { currencySymbolPosition, currencySpaceBetweenAmountAndSymbol } =
    currencyPreferences(selected, currency?.currencySymbolPosition);
  const summary = [
    placeCurrencySymbol(
      numberFormat ?? '',
      selected.symbol,
      currencySymbolPosition,
      currencySpaceBetweenAmountAndSymbol === 'true',
    ),
    dateFormat?.label,
    daysOfWeek[Number(formats.firstDayOfWeekIdx)],
  ]
    .filter(part => part != null)
    .join(' · ');

  return (
    <CollapsibleSection
      title={t('Formatting')}
      summary={summary}
      isExpanded={isExpanded}
      onIsExpandedChange={onIsExpandedChange}
    >
      <Text
        style={{
          ...styles.smallText,
          // In line with the rows below it
          padding: `0 ${spacing.lg}px`,
          lineHeight: 1.5,
          color: theme.settingsCardTextSubdued,
        }}
      >
        <Trans>You can change these formats later in Settings.</Trans>
      </Text>
      <FormatFields
        idPrefix="new-budget"
        decimalPlaces={selected.decimalPlaces}
        {...formats}
        currencyFields={
          currency && (
            <CurrencySymbolFields
              currency={selected}
              symbolPosition={currencySymbolPosition}
              onPositionChange={position =>
                onCurrencyChange({
                  ...currency,
                  currencySymbolPosition: position,
                })
              }
            />
          )
        }
      />
    </CollapsibleSection>
  );
}
