import * as db from '#server/db';
import { ensureRates, resolveRateSync } from '#server/exchange-rates/app';
import { getPrefs } from '#server/prefs';
import * as sheet from '#server/sheet';
import { resolveName } from '#server/spreadsheet/util';
import {
  getDefaultCurrencyCodeSync,
  isMulticurrencyAvailable,
} from '#server/util/currency';
import { toBase } from '#shared/fx';
import * as monthUtils from '#shared/months';
import {
  getBudgetPrecision,
  readAmountPrecision,
  safeNumber,
} from '#shared/util';
import type { AmountPrecision } from '#shared/util';

import { resolveCategoryRates } from './currency-category';

type MonthlyHoldingRow = {
  currency: string;
  precision: number;
  month: number;
  native_sum: number;
  base_sum: number;
};

type CurrencyState = {
  currency: string;
  precision: AmountPrecision;
  nativeBal: number;
  bookedBase: number;
  lastGap: number;
  byMonth: Map<number, { native: number; base: number }>;
};

export type MonthlyFx = {
  changes: number;
  incomplete: boolean;
};

function dbMonthOf(month: string) {
  return parseInt(month.replace('-', ''), 10);
}

export function valuationDate(month: string, today: string) {
  const end = monthUtils.lastDayOfMonth(month);
  return end <= today ? end : today;
}

type MissingPair = { quoteCurrency: string; date: string };
type RateResolution = ReturnType<typeof resolveRateSync>;

const attemptedBySheet = new WeakMap<
  object,
  { serverUrl: string | undefined; pairs: Set<string> }
>();
let pendingEnsure: Promise<void> | null = null;
let recheckToday: string | null = null;

function evaluateCurrency(
  state: CurrencyState,
  rateDate: string,
  budgetPrecision: number,
  rateCache: Map<string, RateResolution>,
  missing?: Map<string, MissingPair>,
): { gap: number; incomplete: boolean } {
  if (state.nativeBal === 0) {
    // Zero native holding always has 0 market value; no exchange rate needed.
    const gap = safeNumber(-state.bookedBase);
    state.lastGap = gap;
    return { gap, incomplete: false };
  }

  const key = `${state.currency}:${rateDate}`;
  let resolved = rateCache.get(key);
  if (!resolved) {
    resolved = resolveRateSync({
      quoteCurrency: state.currency,
      date: rateDate,
    });
    rateCache.set(key, resolved);
  }
  if (resolved.status === 'unavailable') {
    missing?.set(key, {
      quoteCurrency: state.currency,
      date: rateDate,
    });
    // Carry the last known cumulative FX adjustment forward rather than
    // valuing the foreign balance at 0.
    return { gap: state.lastGap, incomplete: true };
  }

  const market = toBase(
    state.nativeBal,
    state.precision,
    budgetPrecision,
    resolved.rate,
  );
  const gap = safeNumber(market - state.bookedBase);
  state.lastGap = gap;
  return { gap, incomplete: false };
}

// Transactions on foreign accounts that To Budget counts, through a date. It
// leaves out uncategorized ones unless they transfer between on-budget accounts.
export const FOREIGN_FLOWS = `
  FROM v_transactions_internal_alive t
  JOIN accounts a ON a.id = t.account
  LEFT JOIN transactions other ON other.id = t.transfer_id
  LEFT JOIN accounts other_account ON other_account.id = other.acct
  LEFT JOIN categories c ON c.id = t.category
 WHERE a.tombstone = 0 AND a.offbudget = 0 AND t.is_parent = 0
   AND a.currency != '' AND a.currency != ? AND t.date <= ?
   AND (t.category IS NOT NULL OR other_account.offbudget = 0)`;

export type CurrencyHoldings = Record<string, { native: number; base: number }>;

// What each currency's accounts add to To Budget by the end of each month
function getCurrencyHoldings(
  months: readonly string[],
  gaps: Map<string, number>,
): Map<string, CurrencyHoldings> {
  const result = new Map<string, CurrencyHoldings>();
  const baseCurrency = getDefaultCurrencyCodeSync();
  if (!baseCurrency) return result;

  const sorted = [...months].sort();
  const rows = db.runQuery<MonthlyHoldingRow>(
    `SELECT a.currency, a.currency_precision AS precision,
            t.date / 100 AS month,
            SUM(t.native_amount) AS native_sum, SUM(t.amount) AS base_sum
     ${FOREIGN_FLOWS}
      GROUP BY a.currency, a.currency_precision, t.date / 100`,
    [baseCurrency, monthUtils.bounds(sorted[sorted.length - 1]).end],
    true,
  );
  for (const month of sorted) {
    const holdings: CurrencyHoldings = {};
    for (const [key, gap] of gaps) {
      if (key.startsWith(`${month}:`)) {
        holdings[key.slice(month.length + 1)] = { native: 0, base: gap };
      }
    }
    for (const row of rows) {
      if (row.month > dbMonthOf(month)) continue;
      const key = `${row.currency}:${row.precision ?? 2}`;
      const holding = (holdings[key] ??= { native: 0, base: 0 });
      holding.native = safeNumber(holding.native + (row.native_sum || 0));
      holding.base = safeNumber(holding.base + (row.base_sum || 0));
    }
    result.set(month, holdings);
  }
  return result;
}

// `gaps` collects each currency's market value less its booked value, keyed by
// month, currency and precision.
export function computeMonthlyFx(
  months: readonly string[],
  today: string = monthUtils.currentDay(),
  missing?: Map<string, MissingPair>,
  gaps?: Map<string, number>,
): Map<string, MonthlyFx> {
  const result = new Map<string, MonthlyFx>();
  const sorted = [...months].sort();
  if (sorted.length === 0) return result;

  const baseCurrency = getDefaultCurrencyCodeSync();
  const rows = baseCurrency
    ? db.runQuery<MonthlyHoldingRow>(
        `SELECT a.currency AS currency,
                a.currency_precision AS precision,
                t.date / 100 AS month,
                SUM(t.native_amount) AS native_sum,
                SUM(t.amount) AS base_sum
           FROM v_transactions_internal_alive t
           JOIN accounts a ON a.id = t.account
          WHERE a.tombstone = 0
            AND a.offbudget = 0
            AND a.currency IS NOT NULL
            AND a.currency != ''
            AND a.currency != ?
            AND t.is_parent = 0
            AND t.native_amount IS NOT NULL
            AND t.date <= ?
          GROUP BY a.currency, a.currency_precision, t.date / 100
          ORDER BY t.date / 100 ASC`,
        [baseCurrency, db.toDateRepr(today)],
        true,
      )
    : [];

  const firstDbMonth = dbMonthOf(sorted[0]);
  const groups = new Map<string, CurrencyState>();

  for (const row of rows) {
    const precision = readAmountPrecision(String(row.precision ?? 2));
    const key = `${row.currency}:${precision}`;
    let state = groups.get(key);
    if (!state) {
      state = {
        currency: row.currency,
        precision,
        nativeBal: 0,
        bookedBase: 0,
        lastGap: 0,
        byMonth: new Map(),
      };
      groups.set(key, state);
    }

    if (row.month < firstDbMonth) {
      state.nativeBal = safeNumber(state.nativeBal + (row.native_sum || 0));
      state.bookedBase = safeNumber(state.bookedBase + (row.base_sum || 0));
    } else {
      state.byMonth.set(row.month, {
        native: row.native_sum || 0,
        base: row.base_sum || 0,
      });
    }
  }

  const budgetPrecision = getBudgetPrecision();
  const rateCache = new Map<string, RateResolution>();
  let prevTotalGap = 0;

  // Establish starting cumulative gap before the first requested month if any
  // foreign transactions predate the requested window.
  const priorMonth = monthUtils.prevMonth(sorted[0]);
  const priorDate = valuationDate(priorMonth, today);
  for (const [key, state] of groups) {
    const { gap } = evaluateCurrency(
      state,
      priorDate,
      budgetPrecision,
      rateCache,
      missing,
    );
    prevTotalGap = safeNumber(prevTotalGap + gap);
    gaps?.set(`${priorMonth}:${key}`, gap);
  }

  for (const month of sorted) {
    const dbMonth = dbMonthOf(month);
    const rateDate = valuationDate(month, today);
    let totalGap = 0;
    let incomplete = false;

    for (const [key, state] of groups) {
      const delta = state.byMonth.get(dbMonth);
      if (delta) {
        state.nativeBal = safeNumber(state.nativeBal + delta.native);
        state.bookedBase = safeNumber(state.bookedBase + delta.base);
      }
      const evaluated = evaluateCurrency(
        state,
        rateDate,
        budgetPrecision,
        rateCache,
        missing,
      );
      totalGap = safeNumber(totalGap + evaluated.gap);
      gaps?.set(`${month}:${key}`, evaluated.gap);
      if (evaluated.incomplete) incomplete = true;
    }

    const changes = safeNumber(totalGap - prevTotalGap);
    prevTotalGap = totalGap;
    result.set(month, { changes, incomplete });
  }

  return result;
}

function categoryRateLookup(today: string, missing?: Map<string, MissingPair>) {
  return (month: string, currency: string, needed: boolean) => {
    const pair = { quoteCurrency: currency, date: valuationDate(month, today) };
    const resolved = resolveRateSync(pair);
    if (resolved.status === 'resolved') return resolved.rate;
    if (needed) missing?.set(`${currency}:${pair.date}`, pair);
    return null;
  };
}

async function runEnsureBudgetFxRates(initialToday: string) {
  let currentToday: string | null = initialToday;
  while (currentToday) {
    const evalToday = currentToday;
    currentToday = null;
    if (!isMulticurrencyAvailable()) break;
    const spreadsheet = sheet.get();
    if (!spreadsheet) break;
    const { frankfurterDisabled, frankfurterServerUrl } = getPrefs() ?? {};
    if (frankfurterDisabled) {
      attemptedBySheet.delete(spreadsheet);
      break;
    }
    const targetMonths = [...(spreadsheet.meta().createdMonths || [])];
    if (targetMonths.length === 0) break;

    let attempted = attemptedBySheet.get(spreadsheet);
    if (!attempted || attempted.serverUrl !== frankfurterServerUrl) {
      attempted = { serverUrl: frankfurterServerUrl, pairs: new Set() };
      attemptedBySheet.set(spreadsheet, attempted);
    }

    const base = getDefaultCurrencyCodeSync();
    const missing = new Map<string, MissingPair>();
    computeMonthlyFx(targetMonths, evalToday, missing);
    resolveCategoryRates(
      targetMonths,
      evalToday,
      categoryRateLookup(evalToday, missing),
    );

    const pairs = [...missing.values()].filter(
      p => !attempted.pairs.has(`${base}:${p.quoteCurrency}:${p.date}`),
    );
    if (pairs.length > 0) {
      for (const p of pairs) {
        attempted.pairs.add(`${base}:${p.quoteCurrency}:${p.date}`);
      }
      await ensureRates({ pairs });
    }

    if (recheckToday) {
      currentToday = recheckToday;
      recheckToday = null;
    }
  }
}

export async function ensureBudgetFxRates(
  today: string = monthUtils.currentDay(),
) {
  if (pendingEnsure) {
    recheckToday = today;
    return pendingEnsure;
  }
  const run = runEnsureBudgetFxRates(today).finally(() => {
    if (pendingEnsure === run) pendingEnsure = null;
  });
  pendingEnsure = run;
  return run;
}

export function refreshFxCells(today: string = monthUtils.currentDay()) {
  const spreadsheet = sheet.get();
  if (!spreadsheet) return;
  const meta = spreadsheet.meta();
  const targetMonths = [...(meta.createdMonths || [])];
  if (targetMonths.length === 0) return;

  const setCell = (
    month: string,
    cell: string,
    value: string | number | boolean,
  ) => {
    const sheetName = monthUtils.sheetForMonth(month);
    const name = resolveName(sheetName, cell);
    if (
      spreadsheet.hasCell(name) &&
      spreadsheet.getCellValueLoose(sheetName, cell) !== value
    ) {
      spreadsheet.set(name, value);
    }
  };

  const withoutRate = resolveCategoryRates(
    targetMonths,
    today,
    categoryRateLookup(today),
    (month, id, rate) => setCell(month, `rate-${id}`, rate || 0),
  );
  if (meta.budgetType !== 'tracking') {
    const gaps = new Map<string, number>();
    const monthly = computeMonthlyFx(targetMonths, today, undefined, gaps);
    const holdings = getCurrencyHoldings(targetMonths, gaps);
    for (const [month, fx] of monthly) {
      const held = holdings.get(month);
      setCell(month, 'currency-holdings', held ? JSON.stringify(held) : '');
      setCell(month, 'fx-holdings', fx.changes);
      setCell(month, 'fx-incomplete', fx.incomplete || withoutRate.has(month));
    }
  }

  meta.fxValuationDay = today;
  spreadsheet.setMeta(meta);
}
