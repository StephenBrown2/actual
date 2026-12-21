BEGIN TRANSACTION;

ALTER TABLE accounts ADD COLUMN currency TEXT;
ALTER TABLE accounts ADD COLUMN currency_precision INTEGER;
ALTER TABLE transactions ADD COLUMN native_amount INTEGER;

CREATE TABLE exchange_rates (
  id TEXT PRIMARY KEY,
  base_currency TEXT,
  quote_currency TEXT,
  date INTEGER,
  rate TEXT,
  kind TEXT,
  tombstone INTEGER DEFAULT 0
);

CREATE INDEX exchange_rates_lookup
  ON exchange_rates(base_currency, quote_currency, date);

COMMIT;
