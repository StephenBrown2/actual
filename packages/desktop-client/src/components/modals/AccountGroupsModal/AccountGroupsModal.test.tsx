import { generateAccount } from '@actual-app/core/mocks';
import { initServer } from '@actual-app/core/platform/client/connection';
import type {
  AccountEntity,
  AccountGroupEntity,
} from '@actual-app/core/types/models';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { accountGroupQueries } from '#account-groups';
import { accountQueries } from '#accounts';
import {
  configureTestAppStore,
  createTestQueryClient,
  TestProviders,
} from '#mocks';

import { AccountGroupsModal } from './AccountGroupsModal';

vi.mock(
  '@actual-app/core/platform/client/connection',
  () => import('#mocks/connection'),
);
vi.mock('@actual-app/components/hooks/useResponsive', () => ({
  useResponsive: () => ({ isNarrowWidth: false }),
}));

const everyday: AccountGroupEntity = {
  id: 'everyday',
  name: 'Everyday',
  sort_order: 1,
};
const empty: AccountGroupEntity = { id: 'empty', name: 'Empty', sort_order: 2 };
const groups = [everyday, empty];

function account(
  name: string,
  { offbudget = false, closed = false } = {},
): AccountEntity {
  return {
    ...generateAccount(name, false, offbudget),
    id: name,
    closed: closed ? 1 : 0,
    account_group_id: everyday.id,
  };
}

const accounts = [
  account('Checking'),
  account('Credit card'),
  account('Brokerage', { offbudget: true }),
  account('Old savings', { closed: true }),
  account('Old loan', { offbudget: true, closed: true }),
  { ...generateAccount('Ungrouped'), id: 'ungrouped' },
];

function renderModal() {
  initServer({
    'account-groups-get': async () => groups,
    'accounts-get': async () => accounts,
  });

  const queryClient = createTestQueryClient();
  queryClient.setQueryData(accountGroupQueries.list().queryKey, groups);
  queryClient.setQueryData(accountQueries.list().queryKey, accounts);
  const store = configureTestAppStore({ queryClient });

  render(
    <TestProviders queryClient={queryClient} store={store}>
      <AccountGroupsModal accountId="Checking" />
    </TestProviders>,
  );
}

describe('AccountGroupsModal', () => {
  it('counts on-budget, off-budget and closed accounts in each group', async () => {
    renderModal();

    expect(await screen.findByLabelText('5 accounts')).toHaveTextContent('5');
    expect(screen.getByLabelText('0 accounts')).toHaveTextContent('0');
  });

  it('breaks the count down in a tooltip on hover', async () => {
    const user = userEvent.setup();
    renderModal();

    await user.hover(await screen.findByLabelText('5 accounts'));

    expect(await screen.findByText('On budget: 2')).toBeInTheDocument();
    expect(screen.getByText('Off budget: 1')).toBeInTheDocument();
    expect(screen.getByText('Closed: 2')).toBeInTheDocument();
  });
});
