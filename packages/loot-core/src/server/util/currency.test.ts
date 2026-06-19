import * as db from '#server/db';

import {
  displayAmountToInteger,
  getDefaultCurrencyCode,
  getDefaultCurrencyCodeSync,
  integerToDisplayAmount,
  isCurrencyPrecisionEnabledSync,
  setDefaultCurrencyCode,
} from './currency';

beforeEach(global.emptyDatabase());

describe('getDefaultCurrencyCode', () => {
  it('returns empty string when unset', async () => {
    expect(await getDefaultCurrencyCode()).toBe('');
  });

  it('returns the stored code after setDefaultCurrencyCode', async () => {
    await setDefaultCurrencyCode('JPY');
    expect(await getDefaultCurrencyCode()).toBe('JPY');
  });

  it('returns updated code after overwrite', async () => {
    await setDefaultCurrencyCode('USD');
    await setDefaultCurrencyCode('EUR');
    expect(await getDefaultCurrencyCode()).toBe('EUR');
  });
});

describe('getDefaultCurrencyCodeSync', () => {
  it('returns empty string when unset', () => {
    expect(getDefaultCurrencyCodeSync()).toBe('');
  });

  it('returns the stored code after setDefaultCurrencyCode', async () => {
    await setDefaultCurrencyCode('JPY');
    expect(getDefaultCurrencyCodeSync()).toBe('JPY');
  });
});

describe('isCurrencyPrecisionEnabledSync', () => {
  it('returns false when flag is absent', () => {
    expect(isCurrencyPrecisionEnabledSync()).toBe(false);
  });

  it('returns true when flag is set to "true"', () => {
    db.runQuery(
      "INSERT INTO preferences (id, value) VALUES ('flags.currencyPrecision', 'true')",
    );
    expect(isCurrencyPrecisionEnabledSync()).toBe(true);
  });

  it('returns false when flag is set to "false"', () => {
    db.runQuery(
      "INSERT INTO preferences (id, value) VALUES ('flags.currencyPrecision', 'false')",
    );
    expect(isCurrencyPrecisionEnabledSync()).toBe(false);
  });
});

describe('integerToDisplayAmount', () => {
  describe('flag off (legacy 2dp behaviour)', () => {
    it('converts 1234 to 12.34 for USD', async () => {
      await setDefaultCurrencyCode('USD');
      expect(integerToDisplayAmount(1234)).toBeCloseTo(12.34, 8);
    });

    it('converts 1234 to 12.34 even for JPY (flag off ignores currency)', async () => {
      await setDefaultCurrencyCode('JPY');
      expect(integerToDisplayAmount(1234)).toBeCloseTo(12.34, 8);
    });

    it('converts 0 to 0', () => {
      expect(integerToDisplayAmount(0)).toBe(0);
    });
  });

  describe('flag on (per-currency precision)', () => {
    beforeEach(() => {
      db.runQuery(
        "INSERT INTO preferences (id, value) VALUES ('flags.currencyPrecision', 'true')",
      );
    });

    it('converts 1234 to 12.34 for USD (2dp)', async () => {
      await setDefaultCurrencyCode('USD');
      expect(integerToDisplayAmount(1234)).toBeCloseTo(12.34, 8);
    });

    it('converts 1234 to 1234 for JPY (0dp)', async () => {
      await setDefaultCurrencyCode('JPY');
      expect(integerToDisplayAmount(1234)).toBe(1234);
    });

    it('falls back to 2dp for unknown currency', async () => {
      await setDefaultCurrencyCode('XYZ');
      expect(integerToDisplayAmount(1234)).toBeCloseTo(12.34, 8);
    });
  });
});

describe('displayAmountToInteger', () => {
  describe('flag off (legacy 2dp behaviour)', () => {
    it('converts 12.34 to 1234 for USD', async () => {
      await setDefaultCurrencyCode('USD');
      expect(displayAmountToInteger(12.34)).toBe(1234);
    });

    it('converts 12.34 to 1234 even for JPY (flag off ignores currency)', async () => {
      await setDefaultCurrencyCode('JPY');
      expect(displayAmountToInteger(12.34)).toBe(1234);
    });

    it('converts 0 to 0', () => {
      expect(displayAmountToInteger(0)).toBe(0);
    });
  });

  describe('flag on (per-currency precision)', () => {
    beforeEach(() => {
      db.runQuery(
        "INSERT INTO preferences (id, value) VALUES ('flags.currencyPrecision', 'true')",
      );
    });

    it('converts 12.34 to 1234 for USD (2dp)', async () => {
      await setDefaultCurrencyCode('USD');
      expect(displayAmountToInteger(12.34)).toBe(1234);
    });

    it('converts 1234 to 1234 for JPY (0dp)', async () => {
      await setDefaultCurrencyCode('JPY');
      expect(displayAmountToInteger(1234)).toBe(1234);
    });

    it('falls back to 2dp for unknown currency', async () => {
      await setDefaultCurrencyCode('XYZ');
      expect(displayAmountToInteger(12.34)).toBe(1234);
    });
  });
});
