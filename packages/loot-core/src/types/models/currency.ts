export interface CurrencyBudgetEntity {
  id: string;
  month: number;
  category: string;
  currency: string;
  amount: number; // Amount in currency's native precision (integer)
}
