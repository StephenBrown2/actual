import { getHolidayRegions, isBankHoliday } from './holidays';

describe('isBankHoliday', () => {
  it('uses the holidays of the chosen state', () => {
    expect(isBankHoliday('2026-12-25', ['US'])).toBe(true);
    expect(isBankHoliday('2026-12-24', ['US'])).toBe(false);
    expect(isBankHoliday('2026-12-24', ['US-TX'])).toBe(true);
    expect(isBankHoliday('2026-12-25', ['US-TX'])).toBe(true);
  });

  it('adds the holidays of a region within a state', () => {
    // São Sebastião is a holiday in the city, not in the rest of the state
    expect(isBankHoliday('2027-01-20', ['BR'])).toBe(false);
    expect(isBankHoliday('2027-01-20', ['BR-RJ'])).toBe(false);
    expect(isBankHoliday('2027-01-20', ['BR-RJ-RJ'])).toBe(true);
    // Saint George's Day comes from the state, Christmas from the country
    expect(isBankHoliday('2027-04-23', ['BR'])).toBe(false);
    expect(isBankHoliday('2027-04-23', ['BR-RJ-RJ'])).toBe(true);
    expect(isBankHoliday('2026-12-25', ['BR-RJ-RJ'])).toBe(true);
  });

  it('lets a region replace a holiday of its state', () => {
    // Timaru has its own anniversary day instead of the one in Canterbury
    expect(isBankHoliday('2027-11-12', ['NZ-CAN'])).toBe(true);
    expect(isBankHoliday('2027-11-12', ['NZ-CAN-TIMARU'])).toBe(false);
    expect(isBankHoliday('2027-09-27', ['NZ-CAN'])).toBe(false);
    expect(isBankHoliday('2027-09-27', ['NZ-CAN-TIMARU'])).toBe(true);
    expect(isBankHoliday('2026-12-25', ['NZ-CAN-TIMARU'])).toBe(true);
  });

  it('combines several regions', () => {
    expect(isBankHoliday('2026-11-26', ['GB-SCT'])).toBe(false);
    expect(isBankHoliday('2026-11-26', ['GB-SCT', 'US'])).toBe(true);
    expect(isBankHoliday('2026-11-30', ['GB-SCT', 'US'])).toBe(true);
    // California leaves out Columbus Day, the country does not
    expect(isBankHoliday('2027-10-11', ['US-CA'])).toBe(false);
    expect(isBankHoliday('2027-10-11', ['US-CA', 'US'])).toBe(true);
  });

  it('finds the observed day of a holiday in the year before', () => {
    // New Year's Day 2028 is a Saturday
    expect(isBankHoliday('2027-12-31', ['US'])).toBe(true);
  });

  it('covers every day of a longer holiday, and only those', () => {
    const days = ['19', '20', '21', '22', '23'].map(day => `2026-03-${day}`);
    expect(days.map(day => isBankHoliday(day, ['AE']))).toEqual([
      false,
      true,
      true,
      true,
      false,
    ]);
    // One day, although the clock change makes it 25 hours long
    expect(isBankHoliday('2025-10-26', ['AT'])).toBe(true);
    expect(isBankHoliday('2025-10-27', ['AT'])).toBe(false);
  });

  it('ignores observances and holidays that start during the day', () => {
    expect(isBankHoliday('2026-02-14', ['US'])).toBe(false);
    expect(isBankHoliday('2026-12-24', ['AT'])).toBe(false);
  });

  it('places holidays set by the sun in their own time zone', () => {
    expect(isBankHoliday('2026-03-20', ['JP'])).toBe(true);
    expect(isBankHoliday('2027-03-21', ['JP'])).toBe(true);
    expect(isBankHoliday('2024-06-20', ['CL'])).toBe(true);
  });

  it('ignores an unknown region', () => {
    expect(isBankHoliday('2026-12-25', ['XX'])).toBe(false);
  });
});

describe('getHolidayRegions', () => {
  it('names each level from the country down', () => {
    const regions = getHolidayRegions('en');
    const name = (id: string) => regions.find(r => r.id === id)?.name;

    expect(name('US')).toBe('United States');
    expect(name('US-TX')).toBe('United States, Texas');
    expect(name('US-LA-NO')).toBe('United States, Louisiana, New Orleans');
    expect(name('NZ-CAN-TIMARU')).toBe(
      'New Zealand, Canterbury, Timaru District',
    );
    // A city that shares its name with its state stays distinct
    expect(name('BR-RJ')).toBe('Brazil, Rio de Janeiro');
    expect(name('BR-RJ-RJ')).toBe('Brazil, Rio de Janeiro, Rio de Janeiro');
    expect(new Set(regions.map(r => r.id)).size).toBe(regions.length);
  });

  it('translates country names', () => {
    expect(getHolidayRegions('de')).toContainEqual({
      id: 'AT',
      name: 'Österreich',
    });
  });
});
