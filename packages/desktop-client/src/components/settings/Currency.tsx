import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { Select } from '@actual-app/components/select';
import { theme } from '@actual-app/components/theme';
import {
  currencies,
  currencyPreferences,
  defaultCurrencySpacing,
  getCurrency,
  placeCurrencySymbol,
  resolveMoneyFormat,
} from '@actual-app/core/shared/currencies';
import type { Currency } from '@actual-app/core/shared/currencies';
import { readAmountPrecision } from '@actual-app/core/shared/util';
import { css } from '@emotion/css';

import { Checkbox } from '#components/forms';
import { useSyncedPref } from '#hooks/useSyncedPref';
import { saveSyncedPrefs } from '#prefs/prefsSlice';
import { useDispatch } from '#redux';

import { useBudgetCurrencyLocked } from './ExchangeRates';
import { SettingsGroup } from './SettingsGroup';
import { SettingsRow } from './SettingsRow';

export function CurrencySymbolFields({
  currency,
  symbolPosition,
  spaceBetween,
  onPositionChange,
  onSpacingChange,
}: {
  currency: Currency;
  symbolPosition: 'before' | 'after';
  spaceBetween?: boolean;
  onPositionChange: (value: 'before' | 'after') => void;
  onSpacingChange?: (value: string) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const spacingId = useId();
  const option = (side: 'before' | 'after', label: string) => {
    const preview = placeCurrencySymbol(
      '100',
      currency.symbol,
      side,
      spaceBetween ?? defaultCurrencySpacing(currency, side),
    );
    return [side, `${label} (${t('e.g.')} ${preview})`] as const;
  };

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
            value={symbolPosition}
            onChange={onPositionChange}
            options={[
              option('before', t('Before amount')),
              option('after', t('After amount')),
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

export function useCurrencyOptions(maxPrecision = 3) {
  const { t } = useTranslation();

  const currencyTranslations = new Map<string, string>([
    ['', t('None')],
    ['AED', t('UAE Dirham')],
    ['ARS', t('Argentinian Peso')],
    ['AUD', t('Australian Dollar')],
    ['BDT', t('Bangladeshi Taka')],
    ['BHD', t('Bahraini Dinar')],
    ['BRL', t('Brazilian Real')],
    ['BTC', t('Bitcoin')],
    ['BYN', t('Belarusian Ruble')],
    ['CAD', t('Canadian Dollar')],
    ['CHF', t('Swiss Franc')],
    ['CLP', t('Chilean Peso')],
    ['CNY', t('Yuan Renminbi')],
    ['COP', t('Colombian Peso')],
    ['CRC', t('Costa Rican Colón')],
    ['CZK', t('Czech Koruna')],
    ['DKK', t('Danish Krone')],
    ['DOP', t('Dominican Peso')],
    ['EGP', t('Egyptian Pound')],
    ['EUR', t('Euro')],
    ['GBP', t('Pound Sterling')],
    ['GTQ', t('Guatemalan Quetzal')],
    ['HKD', t('Hong Kong Dollar')],
    ['HUF', t('Hungarian Forint')],
    ['IDR', t('Indonesian Rupiah')],
    ['ILS', t('Israeli New Shekel')],
    ['INR', t('Indian Rupee')],
    ['IRR', t('Iranian Rial')],
    ['JMD', t('Jamaican Dollar')],
    ['JOD', t('Jordanian Dinar')],
    ['JPY', t('Japanese Yen')],
    ['KRW', t('South Korean Won')],
    ['KWD', t('Kuwaiti Dinar')],
    ['LKR', t('Sri Lankan Rupee')],
    ['LYD', t('Libyan Dinar')],
    ['MDL', t('Moldovan Leu')],
    ['MKD', t('Macedonian Denar')],
    ['MXN', t('Mexican Peso')],
    ['MYR', t('Malaysian Ringgit')],
    ['NOK', t('Norwegian Krone')],
    ['OMR', t('Omani Rial')],
    ['PEN', t('Peruvian Sol')],
    ['PHP', t('Philippine Peso')],
    ['PKR', t('Pakistani Rupee')],
    ['PLN', t('Polish Złoty')],
    ['QAR', t('Qatari Riyal')],
    ['RON', t('Romanian Leu')],
    ['RSD', t('Serbian Dinar')],
    ['RUB', t('Russian Ruble')],
    ['SAR', t('Saudi Riyal')],
    ['SEK', t('Swedish Krona')],
    ['SGD', t('Singapore Dollar')],
    ['THB', t('Thai Baht')],
    ['TND', t('Tunisian Dinar')],
    ['TRY', t('Turkish Lira')],
    ['TWD', t('New Taiwan Dollar')],
    ['TZS', t('Tanzanian Shilling')],
    ['UAH', t('Ukrainian Hryvnia')],
    ['USD', t('US Dollar')],
    ['UYU', t('Uruguayan Peso')],
    ['UZS', t('Uzbek Soum')],
    ['ZAR', t('South African Rand')],
  ]);

  return currencies
    .filter(
      currency => !currency.code || currency.decimalPlaces <= maxPrecision,
    )
    .map<[string, string]>(currency => {
      const translatedName =
        currencyTranslations.get(currency.code) ?? currency.name;
      if (!currency.code || currency.symbol === currency.code) {
        return [
          currency.code,
          currency.code
            ? currency.code + ' - ' + translatedName
            : translatedName,
        ];
      }
      return [
        currency.code,
        `${currency.code} - ${translatedName} (${currency.symbol})`,
      ];
    });
}

export function CurrencySettings() {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const [defaultCurrencyCode] = useSyncedPref('defaultCurrencyCode');
  const selectedCurrencyCode = defaultCurrencyCode || '';
  const [precision] = useSyncedPref('amountPrecision');
  const currencyOptions = useCurrencyOptions(readAmountPrecision(precision));
  const [symbolPosition, setSymbolPositionPref] = useSyncedPref(
    'currencySymbolPosition',
  );
  const [spaceEnabled, setSpaceEnabledPref] = useSyncedPref(
    'currencySpaceBetweenAmountAndSymbol',
  );
  const { isLocked: isCurrencyLocked } = useBudgetCurrencyLocked();
  const selectButtonClassName = css({
    '&[data-hovered]': {
      backgroundColor: theme.buttonNormalBackgroundHover,
    },
  });

  async function handleCurrencyChange(code: string) {
    if (isCurrencyLocked) return;
    const { defaultCurrencyCode: nextCode, ...rest } = code
      ? currencyPreferences(getCurrency(code))
      : { defaultCurrencyCode: '', hideFraction: 'false' };
    try {
      await dispatch(
        saveSyncedPrefs({ prefs: { defaultCurrencyCode: nextCode } }),
      ).unwrap();
      await dispatch(saveSyncedPrefs({ prefs: rest })).unwrap();
    } catch {
      // Server lock rejected the currency change; avoid committing display prefs.
    }
  }

  const {
    currency,
    symbolPosition: resolvedPosition,
    spaceBetween,
  } = resolveMoneyFormat(
    {
      defaultCurrencyCode: selectedCurrencyCode,
      currencySymbolPosition: symbolPosition,
      currencySpaceBetweenAmountAndSymbol: spaceEnabled,
    },
    readAmountPrecision(precision),
  );

  return (
    <SettingsGroup
      title={t('Currency')}
      description={t(
        "Changing currency updates formatting without converting balances. Only currencies that fit this file's decimal precision are available.",
      )}
    >
      <SettingsRow
        title={t('Default currency')}
        description={
          isCurrencyLocked
            ? t(
                'Locked while foreign-currency accounts or exchange rates exist.',
              )
            : undefined
        }
        control={
          <Select
            value={selectedCurrencyCode}
            onChange={code => void handleCurrencyChange(code)}
            options={currencyOptions}
            disabled={isCurrencyLocked}
            className={selectButtonClassName}
            style={{ maxWidth: '100%' }}
          />
        }
      />
      {selectedCurrencyCode && (
        <CurrencySymbolFields
          currency={currency}
          symbolPosition={resolvedPosition}
          spaceBetween={spaceBetween}
          onPositionChange={setSymbolPositionPref}
          onSpacingChange={setSpaceEnabledPref}
        />
      )}
    </SettingsGroup>
  );
}
