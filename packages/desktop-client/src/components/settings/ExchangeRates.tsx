import { useState } from 'react';
import type { FormEvent } from 'react';
import {
  Cell,
  Column,
  Row,
  Tab,
  Table,
  TableBody,
  TableHeader,
  TabList,
  TabPanel,
  Tabs,
} from 'react-aria-components';
import { Trans, useTranslation } from 'react-i18next';

import { Button, ButtonWithLoading } from '@actual-app/components/button';
import { FormError } from '@actual-app/components/form-error';
import { Input } from '@actual-app/components/input';
import { Select } from '@actual-app/components/select';
import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { spacing } from '@actual-app/components/tokens';
import { View } from '@actual-app/components/view';
import { send } from '@actual-app/core/platform/client/connection';
import {
  formatDisplayRate,
  invertRate,
  normalizeFrankfurterServerUrl,
  parseRate,
} from '@actual-app/core/shared/fx';
import { currentDay } from '@actual-app/core/shared/months';
import { getNumberFormat } from '@actual-app/core/shared/util';
import { css } from '@emotion/css';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { format as formatDate, parseISO } from 'date-fns';

import { ensureRates, EXCHANGE_RATES_QUERY_KEY } from '#accounts/ensureRates';
import { Checkbox } from '#components/forms';
import { useAccounts } from '#hooks/useAccounts';
import { useCategories } from '#hooks/useCategories';
import { useDateFormat } from '#hooks/useDateFormat';
import { useMetadataPref } from '#hooks/useMetadataPref';
import { useMulticurrencyAvailable } from '#hooks/useMulticurrencyAvailable';
import { useSyncedPref } from '#hooks/useSyncedPref';
import { addNotification } from '#notifications/notificationsSlice';
import { useDispatch } from '#redux';

import { useCurrencyOptions } from './Currency';
import { SettingsGroup } from './SettingsGroup';
import { SettingsRow } from './SettingsRow';

export function useExchangeRates(enabled = true) {
  return useQuery({
    queryKey: EXCHANGE_RATES_QUERY_KEY,
    queryFn: () => send('exchange-rates/list'),
    enabled,
  });
}

export function useBudgetCurrencyLocked() {
  const [defaultCurrencyCode] = useSyncedPref('defaultCurrencyCode');
  const selectedCurrencyCode = defaultCurrencyCode || '';
  const {
    data: accounts = [],
    isPending: accountsPending,
    isPlaceholderData: accountsPlaceholder,
  } = useAccounts();
  const { data: { list: categories } = { list: [] } } = useCategories();
  const { data: rates = [], isPending: ratesPending } = useExchangeRates(
    Boolean(selectedCurrencyCode),
  );

  const isLoading =
    accountsPending ||
    accountsPlaceholder ||
    (Boolean(selectedCurrencyCode) && ratesPending);
  const isLocked =
    Boolean(selectedCurrencyCode) &&
    ([...accounts, ...categories].some(a =>
      Boolean(a.currency && a.currency !== selectedCurrencyCode),
    ) ||
      rates.length > 0);

  return { isLocked, isLoading };
}

function normalizeDecimalRate(input: string) {
  const { thousandsSeparator, decimalSeparator } = getNumberFormat();
  const trimmed = input.trim();
  if (!trimmed) return '';
  const parts = trimmed.split(decimalSeparator);
  if (parts.length > 2) return '';
  const [intPart, fracPart] = parts;
  if (thousandsSeparator && intPart.includes(thousandsSeparator)) {
    const escaped = thousandsSeparator.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (!new RegExp(`^\\d{1,3}(?:${escaped}\\d{3})+$`).test(intPart)) {
      return '';
    }
  }
  const normalizedInt = thousandsSeparator
    ? intPart.split(thousandsSeparator).join('')
    : intPart;
  return fracPart != null ? `${normalizedInt}.${fracPart}` : normalizedInt;
}

export function ExchangeRatesSettings() {
  const available = useMulticurrencyAvailable();
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const queryClient = useQueryClient();
  const dateFormat = useDateFormat() || 'MM/dd/yyyy';
  const [defaultCurrencyCode] = useSyncedPref('defaultCurrencyCode');
  const baseCurrency = defaultCurrencyCode || '';
  const [frankfurterDisabled, setFrankfurterDisabled] = useMetadataPref(
    'frankfurterDisabled',
  );
  const [frankfurterServerUrl, setFrankfurterServerUrl] = useMetadataPref(
    'frankfurterServerUrl',
  );
  const { data: accounts = [] } = useAccounts();
  const { data: { list: categories } = { list: [] } } = useCategories();
  const { data: rates = [] } = useExchangeRates(available);
  const currencyOptions = useCurrencyOptions(8).filter(
    ([code]) => code !== '' && code !== baseCurrency,
  );
  const foreignCurrencies = [
    ...new Set(
      [...accounts, ...categories]
        .map(a => a.currency)
        .filter((c): c is string => Boolean(c && c !== baseCurrency)),
    ),
  ];

  const [selectedQuote, setSelectedQuote] = useState('');
  const [selectedHistoryCurrency, setSelectedHistoryCurrency] = useState('');
  const [date, setDate] = useState(() => currentDay());
  const [rateInput, setRateInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [serverUrlError, setServerUrlError] = useState<string | null>(null);

  const quoteCurrency =
    selectedQuote && currencyOptions.some(([code]) => code === selectedQuote)
      ? selectedQuote
      : (foreignCurrencies[0] ?? currencyOptions[0]?.[0] ?? '');

  if (!available) {
    return null;
  }

  const historyCurrencies = [
    ...new Set(rates.map(row => row.quote_currency)),
  ].sort();
  const historyCurrency = historyCurrencies.includes(selectedHistoryCurrency)
    ? selectedHistoryCurrency
    : historyCurrencies[0];
  const history = rates.filter(row => row.quote_currency === historyCurrency);

  function invalidateRates() {
    return queryClient.invalidateQueries({
      queryKey: EXCHANGE_RATES_QUERY_KEY,
    });
  }

  function onSaveServerUrl(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = new FormData(event.currentTarget).get('serverUrl');
    try {
      const url = normalizeFrankfurterServerUrl(String(input ?? ''));
      setFrankfurterServerUrl(url);
      setServerUrlError(null);
    } catch {
      setServerUrlError(t('Enter a valid HTTP or HTTPS server URL.'));
    }
  }

  async function onAddRate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    let storedRate: string;
    try {
      // Stored rates are quote-per-base with 15-digit reciprocal inversion.
      storedRate = invertRate(parseRate(normalizeDecimalRate(rateInput)));
    } catch {
      setError(t('Enter a positive exchange rate.'));
      return;
    }
    if (!quoteCurrency || !date) {
      setError(t('Choose a currency and date.'));
      return;
    }

    setSaving(true);
    try {
      await send('exchange-rates/save', {
        quoteCurrency,
        date,
        rate: storedRate,
      });
      setRateInput('');
      setSelectedHistoryCurrency(quoteCurrency);
      await invalidateRates();
    } catch {
      setError(t('Could not save the exchange rate.'));
    } finally {
      setSaving(false);
    }
  }

  async function onDeleteRate(id: string) {
    try {
      await send('exchange-rates/delete', { id });
      await invalidateRates();
    } catch {
      dispatch(
        addNotification({
          notification: {
            type: 'error',
            message: t('Could not delete the exchange rate.'),
          },
        }),
      );
    }
  }

  async function onFetchToday() {
    if (!foreignCurrencies.length) return;
    const today = currentDay();
    setFetching(true);
    try {
      const { failed } = await ensureRates(foreignCurrencies, [today], {
        force: true,
      });
      await invalidateRates();
      if (failed.length > 0) {
        const missing = [...new Set(failed.map(pair => pair.quoteCurrency))];
        dispatch(
          addNotification({
            notification: {
              type: 'error',
              message: t('Could not fetch exchange rates for {{currencies}}.', {
                currencies: missing.join(', '),
              }),
            },
          }),
        );
      }
    } catch {
      dispatch(
        addNotification({
          notification: {
            type: 'error',
            message: t('Could not fetch exchange rates.'),
          },
        }),
      );
    } finally {
      setFetching(false);
    }
  }

  const { decimalSeparator } = getNumberFormat();

  return (
    <SettingsGroup
      title={t('Exchange rates')}
      description={t(
        'Saved rates convert foreign-currency transactions into {{currency}}.',
        { currency: baseCurrency },
      )}
    >
      <SettingsRow
        htmlFor="settings-frankfurter-enabled"
        title={t('Fetch rates from Frankfurter')}
        control={
          <Checkbox
            id="settings-frankfurter-enabled"
            checked={!frankfurterDisabled}
            onChange={e => setFrankfurterDisabled(!e.currentTarget.checked)}
            style={{ marginRight: 0 }}
          />
        }
      />
      <form onSubmit={onSaveServerUrl}>
        <SettingsRow
          htmlFor="settings-frankfurter-url"
          title={t('Frankfurter server URL')}
          description={t('Leave blank to use the public Frankfurter server.')}
          control={
            <View style={{ flexDirection: 'row', gap: spacing.xs }}>
              <Input
                id="settings-frankfurter-url"
                name="serverUrl"
                type="url"
                defaultValue={frankfurterServerUrl}
                aria-invalid={Boolean(serverUrlError)}
                aria-describedby={
                  serverUrlError ? 'frankfurter-url-error' : undefined
                }
              />
              <Button type="submit">
                <Trans>Save URL</Trans>
              </Button>
            </View>
          }
        />
        {serverUrlError && (
          <View id="frankfurter-url-error">
            <FormError>{serverUrlError}</FormError>
          </View>
        )}
      </form>
      <SettingsRow
        title={t('Fetch latest rates')}
        description={
          foreignCurrencies.length > 0
            ? t('Currencies in use: {{currencies}}', {
                currencies: foreignCurrencies.join(', '),
              })
            : t('Create a foreign-currency account to fetch rates.')
        }
        control={
          <ButtonWithLoading
            isLoading={fetching}
            isDisabled={frankfurterDisabled || !foreignCurrencies.length}
            onPress={() => void onFetchToday()}
          >
            <Trans>Fetch rates</Trans>
          </ButtonWithLoading>
        }
      />

      <form onSubmit={e => void onAddRate(e)}>
        <SettingsRow
          title={t('Add manual rate')}
          description={
            quoteCurrency
              ? t('1 {{quote}} = amount in {{base}}', {
                  quote: quoteCurrency,
                  base: baseCurrency,
                })
              : undefined
          }
          control={
            <View
              style={{
                flexDirection: 'row',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: spacing.xs,
              }}
            >
              <Select
                aria-label={t('Currency')}
                value={quoteCurrency}
                options={currencyOptions}
                onChange={setSelectedQuote}
                style={{ maxWidth: 160 }}
              />
              <Input
                aria-label={t('Date')}
                type="date"
                value={date}
                onChangeValue={setDate}
                style={{ width: 135 }}
              />
              <Input
                aria-label={t('Rate')}
                inputMode="decimal"
                placeholder={`1${decimalSeparator}00`}
                value={rateInput}
                onChangeValue={value => {
                  setRateInput(value);
                  if (error) setError(null);
                }}
                style={{ width: 95 }}
              />
              <ButtonWithLoading
                type="submit"
                variant="primary"
                isLoading={saving}
              >
                <Trans>Save rate</Trans>
              </ButtonWithLoading>
            </View>
          }
        />
        {error && (
          <FormError style={{ padding: `0 ${spacing.md}px ${spacing.sm}px` }}>
            {error}
          </FormError>
        )}
      </form>

      {historyCurrency == null ? (
        <SettingsRow
          title={
            <Text style={{ color: theme.pageTextSubdued }}>
              <Trans>No exchange rates saved yet.</Trans>
            </Text>
          }
        />
      ) : (
        <Tabs
          selectedKey={historyCurrency}
          onSelectionChange={key => setSelectedHistoryCurrency(String(key))}
          style={{ padding: `0 ${spacing.lg}px ${spacing.lg}px` }}
        >
          <TabList
            aria-label={t('Exchange rate currencies')}
            style={{ display: 'flex', flexWrap: 'wrap', gap: spacing.xs }}
          >
            {historyCurrencies.map(currency => (
              <Tab
                key={currency}
                id={currency}
                className={css({
                  cursor: 'pointer',
                  padding: `${spacing.xs}px ${spacing.sm}px`,
                  borderBottom: '2px solid transparent',
                  '&[data-selected]': {
                    fontWeight: 600,
                    borderBottomColor: theme.formInputBorderSelected,
                  },
                  '&[data-focus-visible]': {
                    outline: `2px solid ${theme.formInputBorderSelected}`,
                    outlineOffset: -2,
                  },
                })}
              >
                {currency}
              </Tab>
            ))}
          </TabList>
          <TabPanel id={historyCurrency} style={{ overflowX: 'auto' }}>
            <Table
              aria-label={t('Exchange rates for {{currency}}', {
                currency: historyCurrency,
              })}
              className={css({
                width: '100%',
                borderCollapse: 'collapse',
                '& th, & td': {
                  textAlign: 'start',
                  padding: `${spacing.xs}px ${spacing.sm}px`,
                  borderBottom: `1px solid ${theme.tableBorder}`,
                  whiteSpace: 'nowrap',
                },
                '& [data-focus-visible]': {
                  outline: `2px solid ${theme.formInputBorderSelected}`,
                  outlineOffset: -2,
                },
              })}
            >
              <TableHeader>
                <Column isRowHeader>
                  <Trans>Date</Trans>
                </Column>
                <Column>
                  <Trans>Rate</Trans>
                </Column>
                <Column>
                  <Trans>Source</Trans>
                </Column>
                <Column>
                  <Trans>Actions</Trans>
                </Column>
              </TableHeader>
              <TableBody>
                {history.map(row => (
                  <Row key={row.id} id={row.id}>
                    <Cell>{formatDate(parseISO(row.date), dateFormat)}</Cell>
                    <Cell style={styles.tnum}>
                      {formatDisplayRate(
                        row.base_currency,
                        row.quote_currency,
                        row.rate,
                      ).replace('.', decimalSeparator)}
                    </Cell>
                    <Cell>
                      {row.kind === 'manual' ? t('Manual') : t('Fetched')}
                    </Cell>
                    <Cell>
                      <Button
                        size="small"
                        onPress={() => void onDeleteRate(row.id)}
                      >
                        <Trans>Delete</Trans>
                      </Button>
                    </Cell>
                  </Row>
                ))}
              </TableBody>
            </Table>
          </TabPanel>
        </Tabs>
      )}
    </SettingsGroup>
  );
}
