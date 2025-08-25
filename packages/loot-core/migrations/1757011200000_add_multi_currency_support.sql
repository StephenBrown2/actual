-- Add multi-currency support to the database schema
-- Add currency field to accounts table
ALTER TABLE accounts ADD COLUMN currency TEXT;

-- Add exchange rate fields to transactions table for multi-currency support
ALTER TABLE transactions ADD COLUMN original_currency TEXT;
ALTER TABLE transactions ADD COLUMN fx_rate_used REAL;
ALTER TABLE transactions ADD COLUMN fx_source TEXT; -- 'api', 'manual', 'fixed'
ALTER TABLE transactions ADD COLUMN fx_as_of TEXT; -- ISO date when rate was fetched

-- Create exchange rates table for rate caching
CREATE TABLE IF NOT EXISTS exchange_rates (
  id TEXT PRIMARY KEY,
  from_currency TEXT NOT NULL,
  to_currency TEXT NOT NULL,
  rate REAL NOT NULL,
  date TEXT NOT NULL,  -- ISO date (YYYY-MM-DD)
  timestamp TEXT NOT NULL,  -- ISO datetime when rate was fetched
  source TEXT NOT NULL, -- 'api', 'manual'
  UNIQUE(from_currency, to_currency, date)
);

-- Create index for efficient rate lookups
CREATE INDEX IF NOT EXISTS idx_exchange_rates_lookup ON exchange_rates(from_currency, to_currency, date);
CREATE INDEX IF NOT EXISTS idx_exchange_rates_timestamp ON exchange_rates(timestamp);

-- Create table for storing currency budget allocations
CREATE TABLE IF NOT EXISTS currency_budgets (
  id TEXT PRIMARY KEY,
  month INTEGER NOT NULL,
  category TEXT NOT NULL,
  currency TEXT NOT NULL,
  amount INTEGER NOT NULL, -- Amount in currency's native precision
  FOREIGN KEY(category) REFERENCES categories(id),
  UNIQUE(month, category, currency)
);

CREATE INDEX IF NOT EXISTS idx_currency_budgets_lookup ON currency_budgets(month, category);
