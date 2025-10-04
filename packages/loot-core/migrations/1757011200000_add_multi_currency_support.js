// Migration to add multi-currency support columns to existing databases
// This is a JavaScript migration so we can conditionally add columns only if they don't exist

export default async function run(db) {
  // Helper to check if a column exists in a table
  async function columnExists(tableName, columnName) {
    const result = await db.runQuery(
      `SELECT COUNT(*) as count FROM pragma_table_info(?) WHERE name=?`,
      [tableName, columnName],
      true,
    );
    return result[0]?.count > 0;
  }

  // Helper to check if a table exists
  async function tableExists(tableName) {
    const result = await db.runQuery(
      `SELECT COUNT(*) as count FROM sqlite_master WHERE type='table' AND name=?`,
      [tableName],
      true,
    );
    return result[0]?.count > 0;
  }

  // Add currency column to accounts table if it doesn't exist
  if (!(await columnExists('accounts', 'currency'))) {
    await db.execQuery('ALTER TABLE accounts ADD COLUMN currency TEXT');
  }

  // Add currency column to zero_budgets table if table exists and column doesn't
  if (
    (await tableExists('zero_budgets')) &&
    !(await columnExists('zero_budgets', 'currency'))
  ) {
    await db.execQuery('ALTER TABLE zero_budgets ADD COLUMN currency TEXT');
  }

  // Add currency column to reflect_budgets table if table exists and column doesn't
  if (
    (await tableExists('reflect_budgets')) &&
    !(await columnExists('reflect_budgets', 'currency'))
  ) {
    await db.execQuery('ALTER TABLE reflect_budgets ADD COLUMN currency TEXT');
  }

  // Add exchange rate fields to transactions table if they don't exist
  if (!(await columnExists('transactions', 'original_currency'))) {
    await db.execQuery(
      'ALTER TABLE transactions ADD COLUMN original_currency TEXT',
    );
  }

  if (!(await columnExists('transactions', 'fx_rate_used'))) {
    await db.execQuery('ALTER TABLE transactions ADD COLUMN fx_rate_used REAL');
  }

  if (!(await columnExists('transactions', 'fx_source'))) {
    await db.execQuery('ALTER TABLE transactions ADD COLUMN fx_source TEXT');
  }

  if (!(await columnExists('transactions', 'fx_as_of'))) {
    await db.execQuery('ALTER TABLE transactions ADD COLUMN fx_as_of TEXT');
  }

  // Create exchange rates table if it doesn't exist
  await db.execQuery(`
    CREATE TABLE IF NOT EXISTS exchange_rates (
      id TEXT PRIMARY KEY,
      from_currency TEXT NOT NULL,
      to_currency TEXT NOT NULL,
      rate REAL NOT NULL,
      date TEXT NOT NULL,
      timestamp TEXT NOT NULL,
      source TEXT NOT NULL,
      UNIQUE(from_currency, to_currency, date)
    )
  `);

  // Create indexes for efficient rate lookups
  await db.execQuery(
    'CREATE INDEX IF NOT EXISTS idx_exchange_rates_lookup ON exchange_rates(from_currency, to_currency, date)',
  );
  await db.execQuery(
    'CREATE INDEX IF NOT EXISTS idx_exchange_rates_timestamp ON exchange_rates(timestamp)',
  );
}
