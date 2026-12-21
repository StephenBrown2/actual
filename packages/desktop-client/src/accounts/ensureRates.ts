import { send } from '@actual-app/core/platform/client/connection';

export const EXCHANGE_RATES_QUERY_KEY = ['exchange-rates'] as const;

export function ensureRates(
  quoteCurrencies: string | readonly string[],
  dates: readonly string[],
  options?: { force?: boolean },
) {
  const currencies = [
    ...new Set(
      (typeof quoteCurrencies === 'string'
        ? [quoteCurrencies]
        : quoteCurrencies
      ).filter(Boolean),
    ),
  ];
  const uniqueDates = [...new Set(dates.filter(Boolean))];
  if (!currencies.length || !uniqueDates.length) {
    return Promise.resolve({ fetched: [], failed: [] });
  }
  return send('exchange-rates/ensure', {
    pairs: currencies.flatMap(quoteCurrency =>
      uniqueDates.map(date => ({ quoteCurrency, date })),
    ),
    ...(options?.force ? { force: true } : {}),
  });
}
