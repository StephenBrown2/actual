import Holidays from 'date-holidays';

// Schedules only need calendar days, so evaluate holiday rules in UTC. This
// also avoids the library's browser default, which needs `Temporal` (missing
// in Safari).
const utcTimezoneAdapter = {
  toTimezone: (dateStr: string) => new Date(dateStr.replace(' ', 'T') + 'Z'),
  fromTimezone: (date: Date) => ({
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
    hour: date.getUTCHours(),
    minute: date.getUTCMinutes(),
    second: date.getUTCSeconds(),
  }),
};

// Banks close on public holidays and on bank-only holidays; optional days and
// observances leave them open.
const BANK_CLOSED_TYPES: Array<'public' | 'bank'> = ['public', 'bank'];

const lookup = new Holidays({ timezoneAdapter: utcTimezoneAdapter });
const holidaysByRegionYear = new Map<string, Set<string>>();

function getHolidayDays(region: string, year: number): Set<string> {
  const key = `${region}/${year}`;
  let days = holidaysByRegionYear.get(key);
  if (!days) {
    const hd = new Holidays(region, {
      timezoneAdapter: utcTimezoneAdapter,
      types: BANK_CLOSED_TYPES,
    });
    // An unknown region code yields no holidays rather than an error.
    days = new Set((hd.getHolidays(year) || []).map(h => h.date.slice(0, 10)));
    holidaysByRegionYear.set(key, days);
  }
  return days;
}

/**
 * Whether banks in any of `regions` are closed on `day` (`YYYY-MM-DD`) for a
 * holiday. Region codes are `CC`, `CC-STATE` or `CC-STATE-REGION`, as built by
 * `holidayRegionCode`.
 */
export function isBankHoliday(day: string, regions: readonly string[]) {
  const year = Number(day.slice(0, 4));
  return regions.some(region => getHolidayDays(region, year).has(day));
}

export function holidayRegionCode(...parts: Array<string | undefined>) {
  return parts.filter(Boolean).join('-');
}

export function getHolidayCountries(lang?: string) {
  return lookup.getCountries(lang);
}

export function getHolidayStates(country: string, lang?: string) {
  return lookup.getStates(country, lang);
}

export function getHolidayRegions(
  country: string,
  state: string,
  lang?: string,
) {
  return lookup.getRegions(country, state, lang);
}
