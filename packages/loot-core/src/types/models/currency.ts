export interface ExchangeRateEntity {
  id: string;
  from_currency: string;
  to_currency: string;
  rate: number;
  date: string; // ISO date (YYYY-MM-DD)
  timestamp: string; // ISO datetime when rate was fetched
  source: 'api' | 'manual';
}

export interface CurrencyBudgetEntity {
  id: string;
  month: number;
  category: string;
  currency: string;
  amount: number; // Amount in currency's native precision (integer)
}
