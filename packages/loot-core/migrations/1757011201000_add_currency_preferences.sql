-- Add base currency preference to the preferences table
-- This will be used as the default currency for budget calculations and reporting

INSERT OR IGNORE INTO preferences (id, value) VALUES ('baseCurrency', 'USD');
INSERT OR IGNORE INTO preferences (id, value) VALUES ('displayCurrencySymbol', 'true');
INSERT OR IGNORE INTO preferences (id, value) VALUES ('enableMultiCurrency', 'false');
