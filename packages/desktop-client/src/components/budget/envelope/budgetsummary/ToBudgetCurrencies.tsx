import { Fragment } from 'react';
import type { CSSProperties } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import { send } from '@actual-app/core/platform/client/connection';
import type {
  ToBudgetCurrency,
  ToBudgetLine,
} from '@actual-app/core/server/budget/to-budget-currencies';
import {
  placeCurrencySymbol,
  resolveMoneyFormat,
} from '@actual-app/core/shared/currencies';
import {
  getNumberFormat,
  integerToCurrency,
  readAmountPrecision,
} from '@actual-app/core/shared/util';
import { useQuery } from '@tanstack/react-query';

import { FinancialText } from '#components/FinancialText';
import { PrivacyFilter } from '#components/PrivacyFilter';
import { useAccounts } from '#hooks/useAccounts';
import { useCategories } from '#hooks/useCategories';
import { useMulticurrencyAvailable } from '#hooks/useMulticurrencyAvailable';
import { useSyncedPref } from '#hooks/useSyncedPref';

const TABLE_LINES = [
  'available',
  'fx',
  'overspent',
  'budgeted',
  'next',
  'exchanged',
  'toBudget',
] as const satisfies ToBudgetLine[];

export function useHasToBudgetCurrencies() {
  const multicurrency = useMulticurrencyAvailable();
  const { data: accounts = [] } = useAccounts();
  const { data: { list: categories } = { list: [] } } = useCategories();
  return (
    multicurrency &&
    (accounts.some(account => account.currency && !account.offbudget) ||
      categories.some(category => category.currency))
  );
}

export function useToBudgetLabels(prevMonthName: string, incomplete: boolean) {
  const { t } = useTranslation();
  return {
    available: t('Available funds'),
    fx: incomplete ? t('FX changes (incomplete)') : t('FX changes'),
    overspent: t('Overspent in {{prevMonthName}}', { prevMonthName }),
    budgeted: t('Budgeted'),
    next: t('For next month'),
    exchanged: t('Exchanged'),
    toBudget: t('To Budget'),
  } satisfies Record<ToBudgetLine, string>;
}

// Fetched when a popup opens, so it always matches the budget's current cells
function useToBudgetCurrencies(month: string) {
  const { data = [] } = useQuery({
    queryKey: ['to-budget-currencies', month],
    queryFn: () => send('budget/to-budget-currencies', { month }),
  });
  return data;
}

function useMoney() {
  const [hideFraction] = useSyncedPref('hideFraction');
  const [currencySymbolPosition] = useSyncedPref('currencySymbolPosition');
  const [currencySpaceBetweenAmountAndSymbol] = useSyncedPref(
    'currencySpaceBetweenAmountAndSymbol',
  );
  const resolve = ({ currency, precision }: ToBudgetCurrency) =>
    resolveMoneyFormat(
      {
        defaultCurrencyCode: currency,
        hideFraction,
        currencySymbolPosition,
        currencySpaceBetweenAmountAndSymbol,
      },
      readAmountPrecision(String(precision)),
    );
  const place = (part: ToBudgetCurrency, amount: string) => {
    const { currency, symbolPosition, spaceBetween } = resolve(part);
    // Letters run into the digits without a space, as in KWD1
    const isWord = /^\p{L}+\.?$/u.test(currency.symbol);
    return placeCurrencySymbol(
      amount,
      currency.symbol,
      symbolPosition,
      spaceBetween || isWord,
    );
  };
  const decimal = (value: number, decimalPlaces: number) =>
    getNumberFormat({ decimalPlaces }).formatter.format(value);

  return {
    inBudgetCurrency: (base: ToBudgetCurrency, value: number) =>
      place(
        base,
        integerToCurrency(
          value,
          getNumberFormat({ decimalPlaces: resolve(base).inputDecimalPlaces })
            .formatter,
          base.precision,
        ),
      ),
    inOwnCurrency: (part: ToBudgetCurrency, value: number) =>
      place(
        part,
        integerToCurrency(
          value,
          getNumberFormat({ decimalPlaces: part.precision }).formatter,
          part.precision,
        ),
      ),
    rate: (base: ToBudgetCurrency, part: ToBudgetCurrency) => {
      // One yen or won is too small to read as a price
      const units = part.precision === 0 ? 100 : 1;
      const price = units / Number(part.rate);
      const digits = price < 1 ? 3 : 4;
      const places = Math.max(0, digits - Math.floor(Math.log10(price)));
      return `${place(part, decimal(units, 0))} ≈ ${place(base, decimal(price, places))}`;
    },
  };
}

function Amount({
  value,
  text,
  style,
}: {
  value: number;
  text: string;
  style?: CSSProperties;
}) {
  return (
    <View style={{ textAlign: 'right' }}>
      <PrivacyFilter>
        <FinancialText
          style={{
            whiteSpace: 'nowrap',
            ...(value === 0 && { color: theme.pageTextSubdued }),
            ...style,
          }}
        >
          {text}
        </FinancialText>
      </PrivacyFilter>
    </View>
  );
}

const gridStyle = {
  display: 'grid',
  columnGap: 14,
  rowGap: 3,
  alignItems: 'baseline',
} satisfies CSSProperties;

/** One line of the calculation, split by currency */
export function ToBudgetLineCurrencies({
  month,
  line,
}: {
  month: string;
  line: ToBudgetLine;
}) {
  const parts = useToBudgetCurrencies(month);
  const money = useMoney();
  return (
    <View style={{ ...gridStyle, gridTemplateColumns: 'repeat(3, auto)' }}>
      {parts.map(part => {
        const own = part.native[line];
        return (
          <Fragment key={`${part.currency}:${part.precision}`}>
            <Text>{part.currency}</Text>
            {own == null ? (
              <span />
            ) : (
              <Amount
                value={own}
                text={money.inOwnCurrency(part, own)}
                style={{ color: theme.pageTextSubdued }}
              />
            )}
            <Amount
              value={part.lines[line]}
              text={money.inBudgetCurrency(parts[0], part.lines[line])}
            />
          </Fragment>
        );
      })}
    </View>
  );
}

/** The whole calculation, with a column for each currency */
export function ToBudgetCurrencyTable({
  month,
  prevMonthName,
  incomplete,
}: {
  month: string;
  prevMonthName: string;
  incomplete: boolean;
}) {
  const parts = useToBudgetCurrencies(month);
  const labels = useToBudgetLabels(prevMonthName, incomplete);
  const money = useMoney();
  if (parts.length === 0) return null;

  const [base] = parts;
  const keyOf = (part: ToBudgetCurrency) =>
    `${part.currency}:${part.precision}`;
  return (
    <View
      style={{
        ...gridStyle,
        gridTemplateColumns: `repeat(${parts.length + 1}, auto)`,
      }}
    >
      <span />
      {parts.map(part => (
        <Text key={keyOf(part)} style={{ textAlign: 'right', fontWeight: 600 }}>
          {part.currency}
        </Text>
      ))}

      <Text>
        <Trans>Rate</Trans>
      </Text>
      {parts.map(part => (
        <FinancialText
          key={keyOf(part)}
          style={{ textAlign: 'right', whiteSpace: 'nowrap' }}
        >
          {part.rate && money.rate(base, part)}
        </FinancialText>
      ))}

      {TABLE_LINES.map(line => {
        const style = line === 'toBudget' ? { fontWeight: 600 } : undefined;
        return (
          <Fragment key={line}>
            <Text style={style}>{labels[line]}</Text>
            {parts.map(part => (
              <Amount
                key={keyOf(part)}
                value={part.lines[line]}
                text={money.inBudgetCurrency(base, part.lines[line])}
                style={style}
              />
            ))}
          </Fragment>
        );
      })}

      {/* To Budget again, in each currency's own units */}
      <span />
      {parts.map(part => {
        const own = part.native.toBudget;
        return own == null ? (
          <span key={keyOf(part)} />
        ) : (
          <Amount
            key={keyOf(part)}
            value={own}
            text={money.inOwnCurrency(part, own)}
            style={{ color: theme.pageTextSubdued }}
          />
        );
      })}
    </View>
  );
}
