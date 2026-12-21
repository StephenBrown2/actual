import * as connection from '@actual-app/core/platform/client/connection';
import { setNumberFormat } from '@actual-app/core/shared/util';
import type { ExchangeRateEntity } from '@actual-app/core/types/models';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TestProviders } from '#mocks';

import { ExchangeRatesSettings } from './ExchangeRates';

const prefs = vi.hoisted(() => new Map<string, string>());
const mockAccounts = vi.hoisted(() => [
  { id: 'eur-1', name: 'EUR Bank', currency: 'EUR', currency_precision: 2 },
]);

vi.mock('#hooks/useSyncedPref', () => ({
  useSyncedPref: (name: string) => [prefs.get(name), vi.fn()],
}));

vi.mock('#hooks/useAccounts', () => ({
  useAccounts: () => ({ data: mockAccounts }),
}));

let sendSpy: ReturnType<typeof vi.spyOn>;
let savedRates: ExchangeRateEntity[];

beforeEach(() => {
  setNumberFormat({ format: 'comma-dot', hideFraction: false });
  prefs.clear();
  prefs.set('flags.currency', 'true');
  prefs.set('flags.multicurrency', 'true');
  prefs.set('defaultCurrencyCode', 'USD');
  savedRates = [
    {
      id: 'fetched:USD:EUR:2026-03-01',
      base_currency: 'USD',
      quote_currency: 'EUR',
      date: '2026-03-01',
      rate: '0.8',
      kind: 'fetched',
    },
  ];

  sendSpy = vi.spyOn(connection, 'send').mockImplementation(async name => {
    if (name === 'exchange-rates/list') return savedRates;
    if (name === 'exchange-rates/ensure') return { fetched: [], failed: [] };
    return undefined;
  });
});

afterEach(() => {
  sendSpy.mockRestore();
  setNumberFormat({ format: 'comma-dot', hideFraction: false });
});

describe('ExchangeRatesSettings', () => {
  it('filters rates by currency tab, saves inverted manual rates, fetches, and deletes', async () => {
    savedRates.push({
      id: 'manual:USD:JPY:2026-03-01',
      base_currency: 'USD',
      quote_currency: 'JPY',
      date: '2026-03-01',
      rate: '100',
      kind: 'manual',
    });
    const user = userEvent.setup();
    render(
      <TestProviders>
        <ExchangeRatesSettings />
      </TestProviders>,
    );

    expect(await screen.findByRole('tab', { name: /^EUR$/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByText('1 EUR = 1.25 USD')).toBeVisible();
    expect(screen.queryByText('1 JPY = 0.01 USD')).not.toBeInTheDocument();

    await user.type(screen.getByLabelText('Rate'), '1.25');
    await user.click(screen.getByRole('button', { name: 'Save rate' }));
    await waitFor(() =>
      expect(sendSpy).toHaveBeenCalledWith(
        'exchange-rates/save',
        expect.objectContaining({ quoteCurrency: 'EUR', rate: '0.8' }),
      ),
    );

    await user.click(screen.getByRole('button', { name: 'Fetch rates' }));
    await waitFor(() =>
      expect(sendSpy).toHaveBeenCalledWith(
        'exchange-rates/ensure',
        expect.objectContaining({
          pairs: [expect.objectContaining({ quoteCurrency: 'EUR' })],
          force: true,
        }),
      ),
    );

    await user.click(screen.getByRole('tab', { name: /^JPY$/ }));
    expect(screen.getByText('1 JPY = 0.01 USD')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(sendSpy).toHaveBeenCalledWith('exchange-rates/delete', {
      id: 'manual:USD:JPY:2026-03-01',
    });
  });

  it('localizes display and rejects ambiguous dot input in dot-comma locales', async () => {
    setNumberFormat({ format: 'dot-comma', hideFraction: false });
    const user = userEvent.setup();
    render(
      <TestProviders>
        <ExchangeRatesSettings />
      </TestProviders>,
    );

    expect(await screen.findByText('1 EUR = 1,25 USD')).toBeInTheDocument();
    const rateInput = screen.getByLabelText('Rate');
    await user.type(rateInput, '1.25');
    await user.click(screen.getByRole('button', { name: 'Save rate' }));
    expect(
      await screen.findByText('Enter a positive exchange rate.'),
    ).toBeInTheDocument();
    expect(sendSpy).not.toHaveBeenCalledWith(
      'exchange-rates/save',
      expect.anything(),
    );

    await user.clear(rateInput);
    await user.type(rateInput, '1,25');
    await user.click(screen.getByRole('button', { name: 'Save rate' }));
    await waitFor(() =>
      expect(sendSpy).toHaveBeenCalledWith(
        'exchange-rates/save',
        expect.objectContaining({ quoteCurrency: 'EUR', rate: '0.8' }),
      ),
    );
  });
});
