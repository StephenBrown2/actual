import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { Select } from '@actual-app/components/select';
import { theme } from '@actual-app/components/theme';
import { readAmountPrecision } from '@actual-app/core/shared/amounts';
import {
  currencies,
  currencyPreferences,
  getCurrency,
  placeCurrencySymbol,
} from '@actual-app/core/shared/currencies';
import { css } from '@emotion/css';

import { Checkbox } from '#components/forms';
import { useSyncedPref } from '#hooks/useSyncedPref';
import { saveSyncedPrefs } from '#prefs/prefsSlice';
import { useDispatch } from '#redux';

import { SettingsGroup } from './SettingsGroup';
import { SettingsRow } from './SettingsRow';

export function useCurrencyOptions(maxPrecision = 3) {
  const { t } = useTranslation();

  const currencyTranslations = useMemo(
    () =>
      new Map<string, string>([
        ['', t('None')],
        ['AED', t('UAE Dirham')],
        ['ARS', t('Argentinian Peso')],
        ['AUD', t('Australian Dollar')],
        ['BDT', t('Bangladeshi Taka')],
        ['BRL', t('Brazilian Real')],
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
        ['JPY', t('Japanese Yen')],
        ['KRW', t('South Korean Won')],
        ['LKR', t('Sri Lankan Rupee')],
        ['MDL', t('Moldovan Leu')],
        ['MKD', t('Macedonian Denar')],
        ['MXN', t('Mexican Peso')],
        ['MYR', t('Malaysian Ringgit')],
        ['NOK', t('Norwegian Krone')],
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
        ['TRY', t('Turkish Lira')],
        ['TWD', t('New Taiwan Dollar')],
        ['TZS', t('Tanzanian Shilling')],
        ['UAH', t('Ukrainian Hryvnia')],
        ['USD', t('US Dollar')],
        ['UYU', t('Uruguayan Peso')],
        ['UZS', t('Uzbek Soum')],
        ['ZAR', t('South African Rand')],
      ]),
    [t],
  );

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
  const selectButtonClassName = css({
    '&[data-hovered]': {
      backgroundColor: theme.buttonNormalBackgroundHover,
    },
  });

  function handleCurrencyChange(code: string) {
    const prefs = code
      ? currencyPreferences(getCurrency(code))
      : { defaultCurrencyCode: '', hideFraction: 'false' };
    void dispatch(saveSyncedPrefs({ prefs }));
  }

  const currency = getCurrency(selectedCurrencyCode);
  const spaceBetween =
    spaceEnabled == null
      ? !currency.symbolFirst || currency.symbol === currency.code
      : spaceEnabled === 'true';
  const symbolPositionOptions = useMemo(() => {
    const preview = (side: 'before' | 'after') =>
      placeCurrencySymbol('100', currency.symbol || '$', side, spaceBetween);

    return [
      {
        value: 'before',
        label: `${t('Before amount')} (${t('e.g.')} ${preview('before')})`,
      },
      {
        value: 'after',
        label: `${t('After amount')} (${t('e.g.')} ${preview('after')})`,
      },
    ];
  }, [currency, spaceBetween, t]);

  return (
    <SettingsGroup
      title={t('Currency')}
      description={t(
        "Changing currency updates formatting without converting balances. Only currencies that fit this file's decimal precision are available.",
      )}
    >
      <SettingsRow
        title={t('Default currency')}
        control={
          <Select
            value={selectedCurrencyCode}
            onChange={handleCurrencyChange}
            options={currencyOptions}
            className={selectButtonClassName}
            style={{ maxWidth: '100%' }}
          />
        }
      />
      {selectedCurrencyCode !== '' && (
        <SettingsRow
          title={t('Symbol position')}
          control={
            <Select
              value={
                symbolPosition || (currency.symbolFirst ? 'before' : 'after')
              }
              onChange={value => setSymbolPositionPref(value)}
              options={symbolPositionOptions.map(f => [f.value, f.label])}
              className={selectButtonClassName}
              style={{ maxWidth: '100%' }}
            />
          }
        />
      )}
      {selectedCurrencyCode !== '' && (
        <SettingsRow
          htmlFor="settings-spaceEnabled"
          title={t('Add space between amount and symbol')}
          control={
            <Checkbox
              id="settings-spaceEnabled"
              checked={spaceBetween}
              onChange={e =>
                setSpaceEnabledPref(e.target.checked ? 'true' : 'false')
              }
              style={{ marginRight: 0 }}
            />
          }
        />
      )}
    </SettingsGroup>
  );
}
