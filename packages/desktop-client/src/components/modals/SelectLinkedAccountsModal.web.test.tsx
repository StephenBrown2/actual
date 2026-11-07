import type { AccountEntity } from '@actual-app/core/types/models';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { TestProviders } from '#mocks';

import { SelectLinkedAccountsModal } from './SelectLinkedAccountsModal';

const mocks = vi.hoisted(() => ({
  link: vi.fn(),
  accounts: [] as Partial<AccountEntity>[],
}));

vi.mock('#accounts', async importOriginal => ({
  ...(await importOriginal<object>()),
  useLinkAccountPlaidMutation: () => ({ mutate: mocks.link }),
}));
vi.mock('#hooks/useAccounts', () => ({
  useAccounts: () => ({ data: mocks.accounts }),
}));
vi.mock('#hooks/useMulticurrencyAvailable', () => ({
  useMulticurrencyAvailable: () => true,
}));

const external = {
  account_id: 'remote',
  name: 'Individual',
  official_name: null,
  mask: '1',
  balance: 6000,
  currency: 'USD',
  institution: 'Bank',
  itemId: 'item-1',
  balanceOnly: true,
  quantityOffer: { securityId: 'sec', currency: 'EUR', quantity: 5000 },
};
const local = {
  id: 'local',
  name: 'Euros',
  closed: 0 as const,
  account_id: 'remote',
  account_sync_source: 'plaid' as const,
  currency: 'EUR',
  currency_precision: 2 as const,
};

function open() {
  mocks.link.mockClear();
  render(
    <TestProviders>
      <SelectLinkedAccountsModal
        syncSource="plaid"
        externalAccounts={[external]}
      />
    </TestProviders>,
  );
}

const quantity = () =>
  screen.getByRole('checkbox', { name: /quantity of EUR/ });

it('keeps a quantity-synced account linked in its own currency', () => {
  mocks.accounts = [local];
  open();
  expect(quantity()).toBeChecked();

  fireEvent.click(screen.getByRole('button', { name: 'Link accounts' }));

  expect(mocks.link).toHaveBeenCalledWith(
    expect.objectContaining({
      upgradingId: 'local',
      externalAccount: expect.objectContaining({
        syncQuantity: true,
        balanceOnly: false,
        currency: 'EUR',
        balance: 5000,
      }),
    }),
  );
});

it('drops the chosen account when the quantity choice changes currency', () => {
  mocks.accounts = [
    { ...local, name: 'Dollars', currency: null, currency_precision: null },
  ];
  open();
  expect(quantity()).not.toBeChecked();
  expect(screen.getByText('Dollars')).toBeInTheDocument();

  fireEvent.click(quantity());

  expect(quantity()).toBeChecked();
  expect(screen.queryByText('Dollars')).not.toBeInTheDocument();
});

it('keeps the bank balance until an amount is typed', async () => {
  mocks.accounts = [];
  open();
  await userEvent.click(
    screen.getByRole('button', { name: 'Set up bank sync' }),
  );
  await userEvent.click(await screen.findByText('Create new account'));

  fireEvent.click(screen.getByRole('button', { name: 'From bank' }));
  fireEvent.blur(screen.getByDisplayValue(/0\.00/));
  expect(screen.getByRole('button', { name: 'From bank' })).toBeVisible();

  fireEvent.click(screen.getByRole('button', { name: 'Link accounts' }));
  expect(mocks.link).toHaveBeenCalledWith(
    expect.objectContaining({ startingBalance: undefined }),
  );
});
