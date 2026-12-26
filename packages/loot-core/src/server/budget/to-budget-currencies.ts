import * as db from '#server/db';
import { resolveRateSync } from '#server/exchange-rates/app';
import * as sheet from '#server/sheet';
import { getDefaultCurrencyCodeSync } from '#server/util/currency';
import * as monthUtils from '#shared/months';
import { getBudgetPrecision, safeNumber } from '#shared/util';

import { computeMonthlyFx, FOREIGN_FLOWS, valuationDate } from './fx';
import { number } from './util';

export type ToBudgetLine =
  | 'available'
  | 'fx'
  | 'overspent'
  | 'budgeted'
  | 'next'
  | 'exchanged'
  | 'toBudget';

export type ToBudgetCurrency = {
  currency: string;
  precision: number;
  /** Units of this currency per unit of the budget currency */
  rate: string | null;
  /** Amounts in the budget currency. They add up to `toBudget`. */
  lines: Record<ToBudgetLine, number>;
  /** The same amounts in this currency, where they have one */
  native: Partial<Record<ToBudgetLine, number>>;
};

type Flow = {
  currency: string;
  precision: number;
  is_current: number;
  is_income: number | null;
  native: number | null;
  booked: number;
};

function sum(amounts: number[]) {
  return safeNumber(amounts.reduce((total, amount) => total + amount, 0));
}

// Splits each line of the To Budget calculation by currency, with the budget
// currency first and holding whatever belongs to no other currency.
export async function getToBudgetCurrencies({
  month,
}: {
  month: string;
}): Promise<ToBudgetCurrency[]> {
  const baseCurrency = getDefaultCurrencyCodeSync();
  if (!baseCurrency) return [];
  await sheet.waitOnSpreadsheet();

  const today = monthUtils.currentDay();
  const previousMonth = monthUtils.prevMonth(month);
  const valueOf = (cellMonth: string, name: string) =>
    sheet.getCellValue(monthUtils.sheetForMonth(cellMonth), name);
  const cell = (cellMonth: string, name: string) =>
    number(valueOf(cellMonth, name));

  const { start, end } = monthUtils.bounds(month);
  const flows = db.runQuery<Flow>(
    `SELECT a.currency, a.currency_precision AS precision,
            t.date >= ? AS is_current, c.is_income,
            SUM(t.native_amount) AS native, SUM(t.amount) AS booked
     ${FOREIGN_FLOWS}
      GROUP BY a.currency, a.currency_precision, is_current, c.is_income`,
    [start, baseCurrency, end],
    true,
  );
  const categories = db.runQuery<
    Pick<db.DbCategory, 'id'> & { currency: string; precision: number }
  >(
    `SELECT id, currency, currency_precision AS precision
       FROM categories WHERE tombstone = 0 AND currency IS NOT NULL`,
    [],
    true,
  );

  const keyOf = (row: { currency: string; precision: number }) =>
    `${row.currency}:${row.precision}`;
  const currencies = new Map(
    [...flows, ...categories].map(({ currency, precision }) => [
      keyOf({ currency, precision }),
      { currency, precision },
    ]),
  );

  const gaps = new Map<string, number>();
  const createdMonths = [...(sheet.get().meta().createdMonths || [])];
  computeMonthlyFx(
    [...new Set([...createdMonths.filter(m => m < month), month])],
    today,
    undefined,
    gaps,
  );
  // Uncategorized money changes To Budget only through its exchange rate
  for (const gapKey of gaps.keys()) {
    const [, currency, precision] = gapKey.split(':');
    const row = { currency, precision: Number(precision) };
    currencies.set(keyOf(row), row);
  }

  const foreign = [...currencies]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, { currency, precision }]): ToBudgetCurrency => {
      const flowTotal = (
        field: 'native' | 'booked',
        keep: (row: Flow) => unknown = () => true,
      ) =>
        sum(
          flows
            .filter(row => keyOf(row) === key && keep(row))
            .map(row => row[field] ?? 0),
        );
      const isPrevious = (row: Flow) => !row.is_current;
      const isIncome = (row: Flow) => row.is_current && row.is_income;
      const own = categories.filter(row => keyOf(row) === key);
      const gap = gaps.get(`${month}:${key}`) ?? 0;
      const previousGap = gaps.get(`${previousMonth}:${key}`) ?? 0;
      const total = (cellMonth: string, name: string, suffix = '') =>
        sum(own.map(({ id }) => cell(cellMonth, `${name}-${id}${suffix}`)));
      const overspent = (suffix = '') =>
        sum(
          own
            .filter(({ id }) => !valueOf(previousMonth, `carryover-${id}`))
            .map(({ id }) =>
              Math.min(0, cell(previousMonth, `leftover-${id}${suffix}`)),
            ),
        );

      const lines = {
        available:
          flowTotal('booked', isPrevious) +
          previousGap -
          total(previousMonth, 'leftover') +
          flowTotal('booked', isIncome),
        fx: gap - previousGap - total(month, 'fx'),
        overspent: overspent(),
        budgeted: 0 - total(month, 'budget'),
        next: 0,
        toBudget: flowTotal('booked') + gap - total(month, 'leftover'),
      };
      const native = {
        available:
          flowTotal('native', isPrevious) -
          total(previousMonth, 'leftover', '-native') +
          flowTotal('native', isIncome),
        overspent: overspent('-native'),
        budgeted: 0 - total(month, 'budget', '-native'),
        toBudget: flowTotal('native') - total(month, 'leftover', '-native'),
      };
      const resolved = resolveRateSync({
        quoteCurrency: currency,
        date: valuationDate(month, today),
      });
      return {
        currency,
        precision,
        rate: resolved.status === 'resolved' ? resolved.rate : null,
        lines: {
          ...lines,
          // What no other line explains: transfers between currencies, and
          // spending from one currency in another currency's category.
          exchanged:
            lines.toBudget -
            lines.available -
            lines.fx -
            lines.overspent -
            lines.budgeted,
        },
        native,
      };
    })
    .filter(({ lines }) => Object.values(lines).some(amount => amount !== 0));

  const rest = (line: ToBudgetLine, total: number) =>
    safeNumber(total - sum(foreign.map(({ lines }) => lines[line])));
  return [
    {
      currency: baseCurrency,
      precision: getBudgetPrecision(),
      rate: null,
      lines: {
        available: rest('available', cell(month, 'available-funds')),
        fx: rest('fx', cell(month, 'fx-changes')),
        overspent: rest('overspent', cell(month, 'last-month-overspent')),
        budgeted: rest('budgeted', cell(month, 'total-budgeted')),
        next: 0 - cell(month, 'buffered-selected'),
        exchanged: rest('exchanged', 0),
        toBudget: rest('toBudget', cell(month, 'to-budget')),
      },
      native: {},
    },
    ...foreign,
  ];
}
