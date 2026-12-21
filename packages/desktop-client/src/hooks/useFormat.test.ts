import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useFormat } from './useFormat';

const prefs = vi.hoisted(() => new Map<string, string>());
afterEach(() => {
  prefs.clear();
});

vi.mock('./useSyncedPref', () => ({
  useSyncedPref: (name: string) => [
    prefs.get(name) ?? (name === 'defaultCurrencyCode' ? 'JPY' : undefined),
    vi.fn(),
  ],
}));

describe('useFormat', () => {
  it('formats and parses thousandths using the file preferences', () => {
    prefs.set('amountPrecision', '3');
    prefs.set('defaultCurrencyCode', '');
    const { result, rerender } = renderHook(() => useFormat());
    const format = result.current;
    expect(format.fromEdit('1.234+0.001')).toBe(1235);
    expect(format('1.2', 'financial')).toBe('1.200');
    expect(format('1200', 'financial')).toBe('1.200');
    expect(format.forEdit(-1200)).toBe('-1.200');
    expect(format.fromEdit(format(1234, 'financial'))).toBe(1234);
    prefs.set('numberFormat', 'dot-comma');
    rerender();
    expect(result.current.fromEdit('1,234+0,001')).toBe(1235);
  });

  it('reads and shows amounts ×100 in a currency without decimals', () => {
    const format = renderHook(() => useFormat()).result.current;

    expect(format(150000, 'financial')).toBe('‪¥‬1,500');
    expect(format.forEdit(150000)).toBe('1,500');
    expect(format.fromEdit('1500')).toBe(150000);
    expect(format.fromEdit(format.forEdit(150050))).toBe(150050);
  });

  it('totals a sum instead of joining its digits', () => {
    const format = renderHook(() => useFormat()).result.current;

    expect(format.fromEdit('50+25')).toBe(7500);
    expect(format.fromEdit('=50+25')).toBe(7500);
    expect(format.fromEdit('-(10+5)')).toBe(-1500);
  });

  it('formats and parses 3-decimal currencies such as KWD', () => {
    prefs.set('amountPrecision', '3');
    prefs.set('defaultCurrencyCode', 'KWD');
    const format = renderHook(() => useFormat()).result.current;

    expect(format(1234, 'financial')).toBe('\u202AKWD\u202C\u202F1.234');
    expect(format.forEdit(1234)).toBe('1.234');
    expect(format.fromEdit('1.234')).toBe(1234);
  });
});
