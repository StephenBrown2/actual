import React, { useMemo, useState, useEffect } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Input } from '@actual-app/components/input';
import { Select } from '@actual-app/components/select';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import { css } from '@emotion/css';

import { send } from 'loot-core/platform/client/fetch';
import { currencies, getCurrency } from 'loot-core/shared/currencies';

import { Column, Setting } from './UI';

import { Warning, Error } from '@desktop-client/components/alerts';
import { Link } from '@desktop-client/components/common/Link';
import { Checkbox, FormLabel } from '@desktop-client/components/forms';
import { useSyncedPref } from '@desktop-client/hooks/useSyncedPref';

export function CurrencySettings() {
  const { t } = useTranslation();

  const currencyTranslations = useMemo(
    () =>
      new Map<string, string>([
      new Map<string, string>([
        ['', t('None')],
        ['AED', t('UAE Dirham')],
        ['AFN', t('Afghan Afghani')],
        ['ALL', t('Albanian Lek')],
        ['AMD', t('Armenian Dram')],
        ['ANG', t('Netherlands Antillean Guilder')],
        ['AOA', t('Angolan Kwanza')],
        ['ARS', t('Argentine Peso')],
        ['AUD', t('Australian Dollar')],
        ['AWG', t('Aruban Florin')],
        ['AZN', t('Azerbaijani Manat')],
        ['BAM', t('Bosnia-Herzegovina Convertible Mark')],
        ['BBD', t('Barbadian Dollar')],
        ['BDT', t('Bangladeshi Taka')],
        ['BGN', t('Bulgarian Lev')],
        ['BHD', t('Bahraini Dinar')],
        ['BIF', t('Burundian Franc')],
        ['BMD', t('Bermudan Dollar')],
        ['BND', t('Brunei Dollar')],
        ['BOB', t('Bolivian Boliviano')],
        ['BRL', t('Brazilian Real')],
        ['BSD', t('Bahamian Dollar')],
        ['BTN', t('Bhutanese Ngultrum')],
        ['BWP', t('Botswanan Pula')],
        ['BYN', t('Belarusian Ruble')],
        ['BZD', t('Belize Dollar')],
        ['CAD', t('Canadian Dollar')],
        ['CDF', t('Congolese Franc')],
        ['CHF', t('Swiss Franc')],
        ['CLP', t('Chilean Peso')],
        ['CNH', t('Chinese Yuan (Offshore)')],
        ['CNY', t('Yuan Renminbi')],
        ['COP', t('Colombian Peso')],
        ['CRC', t('Costa Rican Colón')],
        ['CUP', t('Cuban Peso')],
        ['CVE', t('Cape Verdean Escudo')],
        ['CZK', t('Czech Republic Koruna')],
        ['DJF', t('Djiboutian Franc')],
        ['DKK', t('Danish Krone')],
        ['DOP', t('Dominican Peso')],
        ['DZD', t('Algerian Dinar')],
        ['EGP', t('Egyptian Pound')],
        ['ERN', t('Eritrean Nakfa')],
        ['ETB', t('Ethiopian Birr')],
        ['EUR', t('Euro')],
        ['FJD', t('Fijian Dollar')],
        ['FKP', t('Falkland Islands Pound')],
        ['GBP', t('Pound Sterling')],
        ['GEL', t('Georgian Lari')],
        ['GGP', t('Guernsey Pound')],
        ['GHS', t('Ghanaian Cedi')],
        ['GIP', t('Gibraltar Pound')],
        ['GMD', t('Gambian Dalasi')],
        ['GNF', t('Guinean Franc')],
        ['GTQ', t('Guatemalan Quetzal')],
        ['GYD', t('Guyanaese Dollar')],
        ['HKD', t('Hong Kong Dollar')],
        ['HNL', t('Honduran Lempira')],
        ['HTG', t('Haitian Gourde')],
        ['HUF', t('Hungarian Forint')],
        ['IDR', t('Indonesian Rupiah')],
        ['ILS', t('Israeli New Sheqel')],
        ['IMP', t('Manx Pound')],
        ['INR', t('Indian Rupee')],
        ['IQD', t('Iraqi Dinar')],
        ['IRR', t('Iranian Rial')],
        ['ISK', t('Icelandic Króna')],
        ['JEP', t('Jersey Pound')],
        ['JMD', t('Jamaican Dollar')],
        ['JOD', t('Jordanian Dinar')],
        ['JPY', t('Japanese Yen')],
        ['KES', t('Kenyan Shilling')],
        ['KGS', t('Kyrgystani Som')],
        ['KHR', t('Cambodian Riel')],
        ['KMF', t('Comorian Franc')],
        ['KPW', t('North Korean Won')],
        ['KRW', t('South Korean Won')],
        ['KWD', t('Kuwaiti Dinar')],
        ['KYD', t('Cayman Islands Dollar')],
        ['KZT', t('Kazakhstani Tenge')],
        ['LAK', t('Laotian Kip')],
        ['LBP', t('Lebanese Pound')],
        ['LKR', t('Sri Lankan Rupee')],
        ['LRD', t('Liberian Dollar')],
        ['LSL', t('Lesotho Loti')],
        ['LYD', t('Libyan Dinar')],
        ['MAD', t('Moroccan Dirham')],
        ['MDL', t('Moldovan Leu')],
        ['MGA', t('Malagasy Ariary')],
        ['MKD', t('Macedonian Denar')],
        ['MMK', t('Myanma Kyat')],
        ['MNT', t('Mongolian Tugrik')],
        ['MOP', t('Macanese Pataca')],
        ['MRU', t('Mauritanian Ouguiya')],
        ['MUR', t('Mauritian Rupee')],
        ['MVR', t('Maldivian Rufiyaa')],
        ['MWK', t('Malawian Kwacha')],
        ['MXN', t('Mexican Peso')],
        ['MYR', t('Malaysian Ringgit')],
        ['MZN', t('Mozambican Metical')],
        ['NAD', t('Namibian Dollar')],
        ['NGN', t('Nigerian Naira')],
        ['NIO', t('Nicaraguan Córdoba')],
        ['NOK', t('Norwegian Krone')],
        ['NPR', t('Nepalese Rupee')],
        ['NZD', t('New Zealand Dollar')],
        ['OMR', t('Omani Rial')],
        ['PAB', t('Panamanian Balboa')],
        ['PEN', t('Peruvian Nuevo Sol')],
        ['PGK', t('Papua New Guinean Kina')],
        ['PHP', t('Philippine Peso')],
        ['PKR', t('Pakistani Rupee')],
        ['PLN', t('Polish Złoty')],
        ['PYG', t('Paraguayan Guarani')],
        ['QAR', t('Qatari Riyal')],
        ['RON', t('Romanian Leu')],
        ['RSD', t('Serbian Dinar')],
        ['RUB', t('Russian Ruble')],
        ['RWF', t('Rwandan Franc')],
        ['SAR', t('Saudi Riyal')],
        ['SBD', t('Solomon Islands Dollar')],
        ['SCR', t('Seychellois Rupee')],
        ['SDG', t('Sudanese Pound')],
        ['SEK', t('Swedish Krona')],
        ['SGD', t('Singapore Dollar')],
        ['SHP', t('Saint Helena Pound')],
        ['SLE', t('Sierra Leonean Leone')],
        ['SOS', t('Somali Shilling')],
        ['SRD', t('Surinamese Dollar')],
        ['SSP', t('South Sudanese Pound')],
        ['STN', t('São Tomé and Príncipe Dobra')],
        ['SVC', t('Salvadoran Colón')],
        ['SYP', t('Syrian Pound')],
        ['SZL', t('Swazi Lilangeni')],
        ['THB', t('Thai Baht')],
        ['TJS', t('Tajikistani Somoni')],
        ['TMT', t('Turkmenistani Manat')],
        ['TND', t('Tunisian Dinar')],
        ['TOP', t('Tongan Paʻanga')],
        ['TRY', t('Turkish Lira')],
        ['TTD', t('Trinidad and Tobago Dollar')],
        ['TWD', t('New Taiwan Dollar')],
        ['TZS', t('Tanzanian Shilling')],
        ['UAH', t('Ukrainian Hryvnia')],
        ['UGX', t('Ugandan Shilling')],
        ['USD', t('US Dollar')],
        ['UYU', t('Uruguayan Peso')],
        ['UZS', t('Uzbekistan Som')],
        ['VES', t('Venezuelan Bolívar Soberano')],
        ['VND', t('Vietnamese Dong')],
        ['VUV', t('Vanuatu Vatu')],
        ['WST', t('Samoan Tala')],
        ['XAF', t('CFA Franc BEAC')],
        ['XAG', t('Silver Ounce')],
        ['XAU', t('Gold Ounce')],
        ['XCD', t('East Caribbean Dollar')],
        ['XOF', t('CFA Franc BCEAO')],
        ['XPD', t('Palladium Ounce')],
        ['XPF', t('CFP Franc')],
        ['XPT', t('Platinum Ounce')],
        ['YER', t('Yemeni Rial')],
        ['ZAR', t('South African Rand')],
        ['ZMW', t('Zambian Kwacha')],
        ['ZWG', t('Zimbabwean ZiG')],
        ['ZWL', t('Zimbabwean Dollar')],
        ['BTC', t('Bitcoin')],
      ]),
    [t],
  );

  const [defaultCurrencyCode, setDefaultCurrencyCodePref] = useSyncedPref(
    'defaultCurrencyCode',
  );
  const selectedCurrencyCode = defaultCurrencyCode || '';

  const [symbolPosition, setSymbolPositionPref] = useSyncedPref(
    'currencySymbolPosition',
  );
  const [spaceEnabled, setSpaceEnabledPref] = useSyncedPref(
    'currencySpaceBetweenAmountAndSymbol',
  );
  const [, setNumberFormatPref] = useSyncedPref('numberFormat');
  const [, setHideFractionPref] = useSyncedPref('hideFraction');
  const [enableMultiCurrency, setEnableMultiCurrencyPref] = useSyncedPref(
    'enableMultiCurrency',
  );
  const [openExchangeRatesAppId, setOpenExchangeRatesAppIdPref] = useSyncedPref(
    'openExchangeRatesAppId',
  );
  const [mempoolSpaceBaseUrl, setMempoolSpaceBaseUrlPref] = useSyncedPref(
    'mempoolSpaceBaseUrl',
  );

  const [usageData, setUsageData] = useState<{
    planName: string;
    quota: string;
    requests: number;
    requestsQuota: number;
    requestsRemaining: number;
    daysRemaining: number;
    dailyAverage: number;
  } | null>(null);
  const [usageWarning, setUsageWarning] = useState<string | null>(null);
  const [usageError, setUsageError] = useState<string | null>(null);

  // Validate App ID format (32 hexadecimal characters)
  const isValidAppId = (appId: string): boolean => {
    return /^[0-9a-fA-F]{32}$/.test(appId);
  };

  // Fetch usage data when App ID changes
  useEffect(() => {
    const fetchUsage = async () => {
      if (openExchangeRatesAppId) {
        // Validate App ID format before making API call
        if (!isValidAppId(openExchangeRatesAppId)) {
          setUsageData(null);
          setUsageWarning(
            'Invalid App ID format. Must be 32 hexadecimal characters (0-9, A-F).',
          );
          setUsageError(null);
          return;
        }

        try {
          const result = await send('get-openexchangerates-usage');
          if (result) {
            setUsageData(result);
            setUsageWarning(null);
            setUsageError(null);
          } else {
            setUsageData(null);
            setUsageWarning(null);
            setUsageError('Invalid App ID or unable to fetch usage data');
          }
        } catch (error) {
          console.error('Failed to fetch usage data:', error);
          setUsageData(null);
          setUsageWarning(null);
          setUsageError(
            'Failed to fetch usage data. Please check your App ID.',
          );
        }
      } else {
        setUsageData(null);
        setUsageWarning(null);
        setUsageError(null);
      }
    };

    fetchUsage();
  }, [openExchangeRatesAppId]);

  const handleOXRAppIdChange = (appId: string) => {
    setOpenExchangeRatesAppIdPref(appId);
  };

  const selectButtonClassName = css({
    '&[data-hovered]': {
      backgroundColor: theme.buttonNormalBackgroundHover,
    },
  });

  const currencyOptions: [string, string][] = currencies
    .filter(currency => {
      // Hide "None" option when multi-currency is enabled
      // since all accounts should have specific currencies
      if (enableMultiCurrency === 'true' && currency.code === '') {
        return false;
      }
      return true;
    })
    .map(currency => {
      const translatedName =
        currencyTranslations.get(currency.code) ?? currency.name;
      if (currency.code === '') {
        return [currency.code, translatedName];
      }
      return [
        currency.code,
        `${currency.code} - ${translatedName} (${currency.symbol})`,
      ];
    });

  const handleCurrencyChange = (code: string) => {
    setDefaultCurrencyCodePref(code);
    if (code !== '') {
      const cur = getCurrency(code);
      setNumberFormatPref(cur.numberFormat);
      setHideFractionPref(cur.decimalPlaces === 0 ? 'true' : 'false');
      setSpaceEnabledPref(cur.symbolFirst ? 'false' : 'true');
      setSymbolPositionPref(cur.symbolFirst ? 'before' : 'after');
    }
  };

  // Auto-select USD if "None" is selected when multi-currency is enabled
  const effectiveSelectedCurrencyCode = useMemo(() => {
    if (enableMultiCurrency === 'true' && selectedCurrencyCode === '') {
      // Auto-switch to USD when multi-currency is enabled and None was selected
      const usdAvailable = currencies.some(c => c.code === 'USD');
      if (usdAvailable) {
        setDefaultCurrencyCodePref('USD');
        return 'USD';
      }
      // Fallback to first non-empty currency if USD not available
      const firstCurrency = currencies.find(c => c.code !== '');
      if (firstCurrency) {
        setDefaultCurrencyCodePref(firstCurrency.code);
        return firstCurrency.code;
      }
    }
    return selectedCurrencyCode;
  }, [selectedCurrencyCode, enableMultiCurrency, setDefaultCurrencyCodePref]);

  const symbolPositionOptions = useMemo(() => {
    const selectedCurrency = getCurrency(selectedCurrencyCode);
    const symbol = selectedCurrency.symbol || '$';
    const space = spaceEnabled === 'true' ? ' ' : '';

    return [
      {
        value: 'before',
        label: `${t('Before amount')} (${t('e.g.')} ${symbol}${space}100)`,
      },
      {
        value: 'after',
        label: `${t('After amount')} (${t('e.g.')} 100${space}${symbol})`,
      },
    ];
  }, [selectedCurrencyCode, spaceEnabled, t]);

  return (
    <Setting
      primaryAction={
        <View
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '1.5em',
            width: '100%',
          }}
        >
          <View style={{ display: 'flex', flexDirection: 'row', gap: '1.5em' }}>
            <Column title={t('Default Currency')}>
              <Select
                value={effectiveSelectedCurrencyCode}
                onChange={handleCurrencyChange}
                options={currencyOptions}
                className={selectButtonClassName}
                style={{ width: '100%' }}
              />
            </Column>

            <Column
              title={t('Symbol Position')}
              style={{
                visibility:
                  effectiveSelectedCurrencyCode === '' ? 'hidden' : 'visible',
              }}
            >
              <Select
                value={symbolPosition || 'before'}
                onChange={value => setSymbolPositionPref(value)}
                options={symbolPositionOptions.map(f => [f.value, f.label])}
                className={selectButtonClassName}
                style={{ width: '100%' }}
                disabled={effectiveSelectedCurrencyCode === ''}
                enableTypeAhead={true}
              />
            </Column>
          </View>

          {effectiveSelectedCurrencyCode !== '' && (
            <View
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '1em',
              }}
            >
              <View
                style={{
                  display: 'flex',
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'flex-start',
                }}
              >
                <Checkbox
                  id="settings-spaceEnabled"
                  checked={spaceEnabled === 'true'}
                  onChange={e =>
                    setSpaceEnabledPref(e.target.checked ? 'true' : 'false')
                  }
                />
                <label
                  htmlFor="settings-spaceEnabled"
                  style={{ marginLeft: '0.5em' }}
                >
                  <Trans>Add space between amount and symbol</Trans>
                </label>
              </View>

              <View
                style={{
                  display: 'flex',
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'flex-start',
                }}
              >
                <Checkbox
                  id="settings-enableMultiCurrency"
                  checked={enableMultiCurrency === 'true'}
                  onChange={e =>
                    setEnableMultiCurrencyPref(
                      e.target.checked ? 'true' : 'false',
                    )
                  }
                />
                <label
                  htmlFor="settings-enableMultiCurrency"
                  style={{ marginLeft: '0.5em' }}
                >
                  <Trans>Enable multi-currency support (Experimental)</Trans>
                </label>
              </View>

              {enableMultiCurrency === 'true' && (
                <View
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '1em',
                    marginTop: '1em',
                    padding: '1em',
                    backgroundColor: theme.tableBackground,
                    borderRadius: '6px',
                    border: `1px solid ${theme.tableBorder}`,
                  }}
                >
                  <Text
                    style={{ fontSize: '0.9em', color: theme.pageTextLight }}
                  >
                    <Trans>
                      Configure API keys and settings for exchange rate
                      providers.
                    </Trans>
                  </Text>

                  <View
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.5em',
                    }}
                  >
                    <FormLabel title={t('Mempool.space Base URL')} />
                    <Input
                      value={mempoolSpaceBaseUrl || 'https://mempool.space'}
                      onChange={e => setMempoolSpaceBaseUrlPref(e.target.value)}
                      placeholder="https://mempool.space"
                      style={{ fontSize: '0.9em' }}
                    />
                    <Text
                      style={{ fontSize: '0.8em', color: theme.pageTextLight }}
                    >
                      <Trans>
                        Base URL for Mempool.space API. Change to use a
                        self-hosted instance.
                        <br />
                        Default provider for USD, JPY, GBP, EUR, CHF, CAD, BTC,
                        AUD
                      </Trans>
                    </Text>
                  </View>

                  <View
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.5em',
                    }}
                  >
                    <FormLabel title={t('Open Exchange Rates App ID')} />
                    <Input
                      value={openExchangeRatesAppId || ''}
                      onChange={e => handleOXRAppIdChange(e.target.value)}
                      placeholder={t('Enter App ID from openexchangerates.org')}
                      style={{ fontSize: '0.9em' }}
                    />
                    <Text
                      style={{ fontSize: '0.8em', color: theme.pageTextLight }}
                    >
                      <Trans>
                        Open Exchange Rates provides exchange rate data for many
                        currencies, collected from multiple reliable providers.{' '}
                        <Link
                          variant="external"
                          to="https://openexchangerates.org/signup"
                        >
                          Sign up for a free account
                        </Link>{' '}
                        to get your App ID.
                      </Trans>
                    </Text>

                    {usageWarning && (
                      <Warning style={{ marginTop: '0.5em' }}>
                        {usageWarning}
                      </Warning>
                    )}

                    {usageError && (
                      <Error style={{ marginTop: '0.5em' }}>{usageError}</Error>
                    )}

                    {usageData && (
                      <View
                        style={{
                          marginTop: '0.5em',
                          padding: '0.75em',
                          backgroundColor: theme.menuItemBackground,
                          borderRadius: '4px',
                          border: `1px solid ${theme.tableBorder}`,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: '0.85em',
                            fontWeight: 600,
                            marginBottom: '0.5em',
                          }}
                        >
                          <Trans>Current Usage</Trans>
                        </Text>
                        <View
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '0.25em',
                          }}
                        >
                          <Text style={{ fontSize: '0.8em' }}>
                            <Trans>Plan:</Trans>{' '}
                            <strong>{usageData.planName}</strong> (
                            {usageData.quota})
                          </Text>
                          <Text style={{ fontSize: '0.8em' }}>
                            <Trans>Requests:</Trans>{' '}
                            <strong>{usageData.requests}</strong> /{' '}
                            {usageData.requestsQuota} (
                            <strong>{usageData.requestsRemaining}</strong>{' '}
                            <Trans>remaining</Trans>)
                          </Text>
                          <Text style={{ fontSize: '0.8em' }}>
                            <Trans>Days Remaining:</Trans>{' '}
                            <strong>{usageData.daysRemaining}</strong>
                          </Text>
                          <Text style={{ fontSize: '0.8em' }}>
                            <Trans>Daily Average:</Trans>{' '}
                            <strong>{usageData.dailyAverage.toFixed(1)}</strong>{' '}
                            <Trans>requests/day</Trans>
                          </Text>
                          <Text style={{ fontSize: '0.8em' }}>
                            <Trans>Statistics:</Trans>{' '}
                            <Link
                              variant="external"
                              to="https://openexchangerates.org/account/usage"
                            >
                              openexchangerates.org
                            </Link>
                          </Text>
                        </View>
                      </View>
                    )}
                  </View>
                </View>
              )}
            </View>
          )}
        </View>
      }
    >
      <Text>
        <Trans>
          <strong>Currency settings</strong> affect how amounts are displayed
          throughout the application. Changing the currency will affect the
          number format, symbol position, and whether fractions are shown. These
          can be adjusted after the currency is set. Multi-currency support
          allows you to have accounts and transactions in different currencies
          with automatic exchange rate handling.
        </Trans>
      </Text>
    </Setting>
  );
}
