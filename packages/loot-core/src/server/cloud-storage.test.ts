import type { Mock } from 'vitest';

import * as fs from '#platform/server/fs';
import * as sqlite from '#platform/server/sqlite';

import { exportBuffer } from './cloud-storage';
import * as db from './db';
import { handlers } from './main';
import {
  disableGlobalMutations,
  enableGlobalMutations,
  runHandler,
} from './mutators';
import { safeUnzip } from './util/zip';

const { mockedFetch, mockedGetItem, mockedRemoveItem } = vi.hoisted(
  (): { mockedFetch: Mock; mockedGetItem: Mock; mockedRemoveItem: Mock } => ({
    mockedFetch: vi.fn(),
    mockedGetItem: vi.fn(),
    mockedRemoveItem: vi.fn(),
  }),
);

vi.unmock('#server/post');
vi.unmock('./post');

vi.mock('#platform/server/fetch', () => ({
  fetch: mockedFetch,
}));

vi.mock('#platform/server/asyncStorage', () => ({
  getItem: mockedGetItem,
  removeItem: mockedRemoveItem,
}));

// Test files run in parallel workers, so the pid keeps two
// concurrent `vitest` runs over one checkout off each other.
const budgetId = `test-budget-cloud-storage-${process.pid}`;
const budgetPath = fs.join(__dirname, '/../mocks/files/budgets', budgetId);

const COUNT_MESSAGES = 'SELECT COUNT(*) AS count FROM messages_crdt';
const COUNT_DEAD_PAYEES =
  'SELECT COUNT(*) AS count FROM payees WHERE tombstone = 1';

// fflate stamps each entry with the current date in DOS format, which
// rejects the fake pre-1980 clock the test setup freezes `Date.now` to.
const testGlobal = global as unknown as {
  restoreDateNow: () => void;
  restoreFakeDateNow: () => void;
};

let originalDataDir: string | undefined;

beforeEach(async () => {
  // `exportDatabase` writes a scratch file
  originalDataDir = process.env.ACTUAL_DATA_DIR;
  process.env.ACTUAL_DATA_DIR ??= fs.join(budgetPath, '..');
  testGlobal.restoreDateNow();

  await global.emptyDatabase()();
  disableGlobalMutations();

  const templatePath = fs.join(
    __dirname,
    '/../mocks/files/default-budget-template',
  );
  fs._setDocumentDir(fs.join(budgetPath, '..'));
  await fs.mkdir(budgetPath);
  await fs.copyFile(
    fs.join(templatePath, 'metadata.json'),
    fs.join(budgetPath, 'metadata.json'),
  );
  await fs.copyFile(
    fs.join(templatePath, 'db.sqlite'),
    fs.join(budgetPath, 'db.sqlite'),
  );

  await runHandler(handlers['load-budget'], { id: budgetId });
}, 30000);

afterEach(async () => {
  await runHandler(handlers['close-budget']);
  enableGlobalMutations();
  testGlobal.restoreFakeDateNow();

  if (originalDataDir === undefined) {
    delete process.env.ACTUAL_DATA_DIR;
  } else {
    process.env.ACTUAL_DATA_DIR = originalDataDir;
  }

  await fs.removeDirRecursively(budgetPath);
});

describe('listRemoteFiles', () => {
  beforeEach(() => {
    vi.resetModules();
    mockedFetch.mockReset();
    mockedGetItem.mockReset().mockResolvedValue('stale-token');
    mockedRemoveItem.mockReset();
  });

  it('removes a token whose server session no longer exists', async () => {
    mockedFetch.mockResolvedValue(
      new Response(
        JSON.stringify({
          status: 'error',
          reason: 'unauthorized',
          details: 'token-not-found',
        }),
        {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        },
      ),
    );

    const { setServer } = await import('./server-config');
    setServer('https://test.env');
    const { listRemoteFiles } = await import('./cloud-storage');
    await listRemoteFiles();

    expect(mockedGetItem).toHaveBeenCalledWith('user-token');
    expect(mockedFetch).toHaveBeenCalledOnce();
    expect(mockedRemoveItem).toHaveBeenCalledWith('user-token');
  });

  it('removes an expired token reported by an older server', async () => {
    mockedFetch.mockResolvedValue(
      new Response(
        JSON.stringify({
          status: 'error',
          data: { reason: 'token-expired' },
        }),
        {
          status: 403,
          headers: { 'Content-Type': 'application/json' },
        },
      ),
    );

    const { setServer } = await import('./server-config');
    setServer('https://test.env');
    const { listRemoteFiles } = await import('./cloud-storage');
    await listRemoteFiles();

    expect(mockedRemoveItem).toHaveBeenCalledWith('user-token');
  });
});

async function countIn(zipped: Buffer, sql: string) {
  const entries = safeUnzip(zipped);
  const memDb = await sqlite.openDatabase(Buffer.from(entries['db.sqlite']));
  try {
    const rows = sqlite.runQuery(memDb, sql, [], true) as Array<{
      count: number;
    }>;
    return rows[0].count;
  } finally {
    sqlite.closeDatabase(memDb);
  }
}

async function countLocal(sql: string) {
  const row = await db.first<{ count: number }>(sql);
  return row!.count;
}

async function exportZip(options?: { dropSyncHistory: boolean }) {
  const exported = await exportBuffer(options);
  expect(exported).not.toBeNull();
  return exported!.data;
}

describe('exportBuffer', () => {
  beforeEach(async () => {
    await db.insertWithUUID('payees', { name: 'deleted payee', tombstone: 1 });
  });

  test('keeps the sync history by default (upload path)', async () => {
    const data = await exportZip();

    expect(await countIn(data, COUNT_MESSAGES)).toBeGreaterThan(0);
  });

  test('drops the sync history when asked', async () => {
    // Sanity check that the fixture actually has something to drop
    const messagesBefore = await countLocal(COUNT_MESSAGES);
    expect(messagesBefore).toBeGreaterThan(0);

    const data = await exportZip({ dropSyncHistory: true });
    expect(await countIn(data, COUNT_MESSAGES)).toBe(0);

    // The local database is untouched
    expect(await countLocal(COUNT_MESSAGES)).toBe(messagesBefore);
  });

  test('keeps deleted rows, which import dedupe still needs', async () => {
    for (const options of [undefined, { dropSyncHistory: true }]) {
      expect(await countIn(await exportZip(options), COUNT_DEAD_PAYEES)).toBe(
        1,
      );
    }
  });
});
