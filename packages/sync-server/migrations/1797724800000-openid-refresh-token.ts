import { getAccountDb } from '../src/account-db';

export async function up() {
  getAccountDb().exec(`
    ALTER TABLE sessions
      ADD COLUMN refresh_token TEXT
        CHECK (refresh_token IS NULL OR auth_method = 'openid')
  `);
}

export async function down() {
  getAccountDb().exec('ALTER TABLE sessions DROP COLUMN refresh_token');
}
