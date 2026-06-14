import { describe, expect, it } from 'vitest';

import type { AccountEntity, PayeeEntity, ScheduleEntity } from '#types/models';

import { schedulesToIcal } from './ical';

function makeSchedule(overrides: Partial<ScheduleEntity> = {}): ScheduleEntity {
  return {
    id: 'sched-1',
    name: 'Rent',
    rule: 'rule-1',
    next_date: '2026-01-01',
    completed: false,
    posts_transaction: false,
    tombstone: false,
    _payee: 'payee-1',
    _account: 'acct-1',
    _amount: -150000,
    _amountOp: 'is',
    _date: '2026-01-01',
    _conditions: [],
    _actions: [],
    ...overrides,
  };
}

const payees: Record<string, Pick<PayeeEntity, 'name'>> = {
  'payee-1': { name: 'Landlord, Inc.' },
};

const accounts: Record<string, Pick<AccountEntity, 'name'>> = {
  'acct-1': { name: 'Checking; Primary' },
};

describe('schedulesToIcal', () => {
  it('exports one-time schedules and skips completed ones', () => {
    const ics = schedulesToIcal(
      [
        makeSchedule({ id: 'one-time', _date: '2026-03-15' }),
        makeSchedule({ id: 'done', completed: true, _date: '2026-04-01' }),
      ],
      payees,
      accounts,
    );

    expect(ics).toContain('BEGIN:VCALENDAR\r\n');
    expect(ics).toContain('UID:one-time@actual-budget-20260315\r\n');
    expect(ics).toContain('DTSTART;VALUE=DATE:20260315\r\n');
    expect(ics).toContain('SUMMARY:Rent\r\n');
    expect(ics).toContain('DESCRIPTION:Checking\\; Primary - -1500.00\r\n');
    expect(ics).not.toContain('UID:done@actual-budget');
    expect(ics).toContain('END:VCALENDAR\r\n');
  });

  it('exports monthly recurrence with weekend skip and end mode', () => {
    const ics = schedulesToIcal(
      [
        makeSchedule({
          id: 'monthly-skip',
          name: '',
          _date: {
            frequency: 'monthly',
            start: '2026-01-15',
            skipWeekend: true,
            weekendSolveMode: 'before',
            endMode: 'after_n_occurrences',
            endOccurrences: 12,
          },
        }),
      ],
      payees,
      accounts,
    );

    const unfolded = ics.replace(/\r\n /g, '');
    expect(unfolded).toContain('SUMMARY:Landlord\\, Inc.\r\n');
    expect(unfolded).toContain(
      'RRULE:FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYMONTHDAY=11,12,13,14,15;BYSETPOS=-1;COUNT=12\r\n',
    );
  });

  it('exports weekly, yearly, mixed monthly, and range amount schedules', () => {
    const ics = schedulesToIcal(
      [
        makeSchedule({
          id: 'weekly-sat',
          _amount: { num1: -5000, num2: -7500 },
          _date: {
            frequency: 'weekly',
            interval: 2,
            start: '2026-01-03', // Saturday
            skipWeekend: true,
            weekendSolveMode: 'after',
            endMode: 'on_date',
            endDate: '2026-12-31',
          },
        }),
        makeSchedule({
          id: 'mixed-monthly',
          _date: {
            frequency: 'monthly',
            start: '2026-01-01',
            patterns: [
              { type: 'day', value: 1 },
              { type: 'FR', value: -1 },
            ],
          },
        }),
        makeSchedule({
          id: 'yearly-simple',
          _date: {
            frequency: 'yearly',
            start: '2026-06-15',
          },
        }),
      ],
      payees,
      accounts,
    );

    // Saturday 2026-01-03 shifted after weekend -> Monday 2026-01-05
    expect(ics).toContain('DTSTART;VALUE=DATE:20260105\r\n');
    expect(ics).toContain('RRULE:FREQ=WEEKLY;INTERVAL=2;UNTIL=20261231\r\n');
    expect(ics).toContain('DESCRIPTION:Checking\\; Primary - 50.00-75.00\r\n');
    expect(ics).toContain('UID:mixed-monthly-part1@actual-budget\r\n');
    expect(ics).toContain('RRULE:FREQ=MONTHLY;BYMONTHDAY=1\r\n');
    expect(ics).toContain('UID:mixed-monthly-part2@actual-budget\r\n');
    expect(ics).toContain('RRULE:FREQ=MONTHLY;BYDAY=-1FR\r\n');
    expect(ics).toContain('RRULE:FREQ=YEARLY\r\n');
  });

  it('falls back to occurrence expansion for daily interval>1 with skipWeekend', () => {
    const ics = schedulesToIcal(
      [
        makeSchedule({
          id: 'daily-expand',
          _date: {
            frequency: 'daily',
            interval: 3,
            start: '2026-01-01',
            skipWeekend: true,
            weekendSolveMode: 'after',
            endMode: 'after_n_occurrences',
            endOccurrences: 3,
          },
        }),
      ],
      payees,
      accounts,
    );

    // 2026-01-01 (Thu), 2026-01-04 (Sun -> Mon 2026-01-05), 2026-01-07 (Wed)
    expect(ics).not.toContain('RRULE:');
    expect(ics).toContain('DTSTART;VALUE=DATE:20260101\r\n');
    expect(ics).toContain('DTSTART;VALUE=DATE:20260105\r\n');
    expect(ics).toContain('DTSTART;VALUE=DATE:20260107\r\n');
  });

  it('folds lines exceeding 75 UTF-8 octets', () => {
    const longName = 'A'.repeat(90);
    const ics = schedulesToIcal(
      [makeSchedule({ id: 'long-line', name: longName })],
      payees,
      accounts,
    );

    for (const line of ics.split('\r\n')) {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    }
  });
});
