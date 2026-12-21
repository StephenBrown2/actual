export type ExchangeRateKind = 'fetched' | 'manual';

// `rate` is quote-currency major units per one base-currency major unit.
export type ExchangeRateEntity = {
  id: string;
  base_currency: string;
  quote_currency: string;
  date: string;
  rate: string;
  kind: ExchangeRateKind;
};

export type ExchangeRateResolution =
  | {
      status: 'resolved';
      rate: string;
      kind: ExchangeRateKind;
      date: string;
      fallback: boolean;
    }
  | { status: 'unavailable' };
