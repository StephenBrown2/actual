import { version as cldrVersion } from 'cldr-core/package.json';
import cldr from 'cldr-core/supplemental/currencyData.json';

import { currencies, getDecimalPlaces } from './currencies';

describe('getDecimalPlaces', () => {
  it('returns 2 for empty string (None)', () => {
    expect(getDecimalPlaces('')).toBe(2);
  });

  it('returns 0 for zero-decimal currencies', () => {
    expect(getDecimalPlaces('JPY')).toBe(0);
    expect(getDecimalPlaces('KRW')).toBe(0);
    expect(getDecimalPlaces('IRR')).toBe(0);
  });

  it('returns 2 for standard currencies', () => {
    expect(getDecimalPlaces('USD')).toBe(2);
    expect(getDecimalPlaces('EUR')).toBe(2);
    expect(getDecimalPlaces('GBP')).toBe(2);
  });

  it('returns 2 as safe default for unknown codes', () => {
    expect(getDecimalPlaces('XYZ')).toBe(2);
  });
});

describe('currency metadata', () => {
  const { fractions, region } = cldr.supplemental.currencyData;
  const fractionsByCode: Partial<Record<string, { _digits: string }>> =
    fractions;

  type TenderPeriod = { _from?: string; _to?: string; _tender?: string };
  const regionalCurrencies: Record<
    string,
    Partial<Record<string, TenderPeriod>>[]
  > = region;

  const selectableCurrencies = currencies.filter(({ code }) => code !== '');

  it('has unique currency codes', () => {
    const codes = currencies.map(({ code }) => code);
    expect(codes).toEqual([...new Set(codes)]);
  });

  it('has CLDR tender records on the release date', async () => {
    const response = await fetch(
      `https://api.github.com/repos/unicode-org/cldr-json/releases/tags/${encodeURIComponent(cldrVersion)}`,
      {
        headers: { Accept: 'application/vnd.github+json' },
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!response.ok) {
      throw new Error(
        `Could not look up the CLDR ${cldrVersion} release date (HTTP ${response.status})`,
      );
    }
    const release: { published_at?: string } | null = await response.json();
    const publishedAt = release?.published_at;
    if (
      typeof publishedAt !== 'string' ||
      !Number.isFinite(Date.parse(publishedAt))
    ) {
      throw new Error(`CLDR ${cldrVersion} has no valid publication date`);
    }
    const releaseDate = new Date(publishedAt).toISOString().slice(0, 10);
    const tenderCodes = new Set(
      Object.values(regionalCurrencies).flatMap(entries =>
        entries.flatMap(entry =>
          Object.entries(entry)
            .filter(
              ([, period]) =>
                period &&
                period._tender !== 'false' &&
                (!period._from || period._from <= releaseDate) &&
                (!period._to || period._to >= releaseDate),
            )
            .map(([code]) => code),
        ),
      ),
    );
    const missingCodes = selectableCurrencies
      .map(({ code }) => code)
      .filter(code => !tenderCodes.has(code));
    expect(
      missingCodes,
      `Currencies without a tender record on the CLDR ${cldrVersion} release date (${releaseDate})`,
    ).toEqual([]);
  }, 15_000);

  it.each(selectableCurrencies)(
    '$code has matching CLDR decimal places',
    ({ code, decimalPlaces }) => {
      // Use standard fraction digits. Cash digits apply to cash rounding.
      const fraction = fractionsByCode[code] ?? fractions.DEFAULT;
      expect(decimalPlaces).toBe(Number(fraction._digits));
    },
  );

  it('first entry is None with code empty string and decimalPlaces 2', () => {
    expect(currencies[0].code).toBe('');
    expect(currencies[0].decimalPlaces).toBe(2);
  });
});
