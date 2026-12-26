import { initServer } from '@actual-app/core/platform/client/connection';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { TestProviders } from '#mocks';

import { ToBudgetCurrencyTable } from './ToBudgetCurrencies';

vi.mock(
  '@actual-app/core/platform/client/connection',
  () => import('#mocks/connection'),
);

const none = { fx: 0, overspent: 0, budgeted: 0, next: 0, exchanged: 0 };

function part(
  currency: string,
  precision: number,
  rate: string | null,
  base: number,
  own?: number,
) {
  return {
    currency,
    precision,
    rate,
    lines: { ...none, available: base, toBudget: base },
    native: own == null ? {} : { available: own, toBudget: own },
  };
}

// Without the invisible marks that keep symbols in place
function shownText(element: HTMLElement) {
  return element.textContent
    ?.replace(/[\u202A\u202C]/g, '')
    .replace(/\u202F/g, ' ');
}

describe('To Budget by currency', () => {
  beforeEach(() => {
    initServer({
      'budget/to-budget-currencies': async () => [
        part('USD', 2, null, 100_000),
        part('JPY', 0, '161.9433', 92_621, 150_000),
        part('KWD', 3, '0.3111678', 396_753, 1_234_567),
      ],
    });
  });

  it('shows what one unit costs, or 100 units without decimals', async () => {
    const { container } = render(
      <TestProviders>
        <ToBudgetCurrencyTable
          month="2026-12"
          prevMonthName="Nov"
          incomplete={false}
        />
      </TestProviders>,
    );
    await screen.findByText('Rate');
    const text = shownText(container);
    expect(text).toContain('¥100 ≈ $0.6175');
    expect(text).toContain('KWD 1 ≈ $3.2137');
  });
});
