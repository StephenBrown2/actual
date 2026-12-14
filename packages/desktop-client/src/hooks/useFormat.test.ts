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
    expect(format('1.2', 'financial')).toContain('1.200');
    expect(format('1200', 'financial')).toContain('1.200');
    expect(format.forEdit(-1200)).toBe('-1.200');
    const displayed = format(1234, 'financial');
    expect(displayed).toBe('1.234');
    expect(format.fromEdit(displayed)).toBe(1234);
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
});
