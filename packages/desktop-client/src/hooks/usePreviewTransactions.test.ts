import { send } from '@actual-app/core/platform/client/connection';
import type {
  AccountEntity,
  PayeeEntity,
  TransactionEntity,
} from '@actual-app/core/types/models';
import { describe, expect, test, vi } from 'vitest';

import {
  comparePreviewTransactions,
  convertPreviews,
} from './usePreviewTransactions';

vi.mock('#accounts/ensureRates', () => ({ ensureRates: vi.fn() }));
vi.mock('@actual-app/core/platform/client/connection', () => ({
  send: vi.fn(),
}));

describe('convertPreviews', () => {
  test('estimates the budget amount and both sides of a transfer', async () => {
    const rates: Record<string, string> = { EUR: '0.8', JPY: '150' };
    vi.mocked(send).mockImplementation(async (name, args) =>
      name === 'exchange-rates/resolve' && args && 'quoteCurrency' in args
        ? { status: 'resolved', rate: rates[String(args.quoteCurrency)] }
        : { fetched: [], failed: [] },
    );
    const accounts = [
      { id: 'usd' },
      { id: 'eur', currency: 'EUR', currency_precision: 2 },
      { id: 'jpy', currency: 'JPY', currency_precision: 0 },
    ] as AccountEntity[];
    const payees = [{ id: 'to-jpy', transfer_acct: 'jpy' }] as PayeeEntity[];
    const rows = [
      {
        id: 'a',
        account: 'eur',
        payee: 'to-jpy',
        amount: -800,
        native_amount: -800,
      },
      { id: 'b', account: 'usd', payee: 'to-jpy', amount: -1000 },
      { id: 'c', account: 'usd', amount: -1000 },
    ] as TransactionEntity[];

    expect(await convertPreviews(rows, accounts, payees)).toEqual([
      { ...rows[0], amount: -1000, transfer_native_amount: 1500 },
      { ...rows[1], transfer_native_amount: 1500 },
      rows[2],
    ]);
  });
});

describe('comparePreviewTransactions', () => {
  test('sorts by date descending first', () => {
    const a = { date: '2024-01-01', amount: 100, sort_order: 0 };
    const b = { date: '2024-01-05', amount: 100, sort_order: 0 };
    expect(comparePreviewTransactions(a, b)).toBeGreaterThan(0);
    expect(comparePreviewTransactions(b, a)).toBeLessThan(0);
  });

  test('same date: sorts by sort_order descending', () => {
    const a = { date: '2024-01-01', amount: 100, sort_order: 5 };
    const b = { date: '2024-01-01', amount: 100, sort_order: 10 };
    expect(comparePreviewTransactions(a, b)).toBeGreaterThan(0);
    expect(comparePreviewTransactions(b, a)).toBeLessThan(0);
  });

  test('same date, null/equal sort_order: falls back to amount ascending', () => {
    const a = { date: '2024-01-01', amount: 200, sort_order: null };
    const b = { date: '2024-01-01', amount: 100, sort_order: null };
    expect(comparePreviewTransactions(a, b)).toBeGreaterThan(0);
    expect(comparePreviewTransactions(b, a)).toBeLessThan(0);
  });

  test('same date, one sort_order undefined treated as 0', () => {
    const a = { date: '2024-01-01', amount: 100, sort_order: undefined };
    const b = { date: '2024-01-01', amount: 999, sort_order: 5 };
    // b has higher sort_order (5 > 0), so b sorts first regardless of amount
    expect(comparePreviewTransactions(a, b)).toBeGreaterThan(0);
  });
});
