import type { ReactElement } from 'react';

import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { spacing } from '@actual-app/components/tokens';
import { Tooltip } from '@actual-app/components/tooltip';
import { View } from '@actual-app/components/view';
import { send } from '@actual-app/core/platform/client/connection';
import { getCurrency } from '@actual-app/core/shared/currencies';
import { toBase } from '@actual-app/core/shared/fx';
import { currentDay } from '@actual-app/core/shared/months';
import type { AccountEntity } from '@actual-app/core/types/models';
import { useQuery } from '@tanstack/react-query';

import { ensureRates, EXCHANGE_RATES_QUERY_KEY } from '#accounts/ensureRates';
import { FinancialText } from '#components/FinancialText';
import { Notes } from '#components/Notes';
import { PrivacyFilter } from '#components/PrivacyFilter';
import { useFormat } from '#hooks/useFormat';
import { useIsTestEnv } from '#hooks/useIsTestEnv';
import { useNotes } from '#hooks/useNotes';
import { useSheetValue } from '#hooks/useSheetValue';
import { accountBalance } from '#spreadsheet/bindings';
import { isTouchDevice } from '#util/isTouchDevice';

type AccountHoverCardProps = {
  account: AccountEntity;
  isDisabled: boolean;
  children: ReactElement;
};

function CurrentValue({
  account,
  currency,
}: {
  account: AccountEntity;
  currency: string;
}) {
  const format = useFormat();
  const balance = useSheetValue<'account', 'balance'>(
    accountBalance(account.id),
  );
  const today = currentDay();
  const { data: rate } = useQuery({
    queryKey: [...EXCHANGE_RATES_QUERY_KEY, 'current', currency, today],
    queryFn: async () => {
      await ensureRates(currency, [today]);
      return send('exchange-rates/resolve', {
        quoteCurrency: currency,
        date: today,
      });
    },
  });

  if (!balance || rate?.status !== 'resolved') {
    return null;
  }

  const value = toBase(
    balance,
    account.currency_precision ?? getCurrency(currency).decimalPlaces,
    format.precision,
    rate.rate,
  );
  return (
    <PrivacyFilter>
      <FinancialText>≈ {format(value, 'financial')}</FinancialText>
    </PrivacyFilter>
  );
}

export function AccountHoverCard({
  account,
  isDisabled,
  children,
}: AccountHoverCardProps) {
  const isTestEnv = useIsTestEnv();
  const accountNote = useNotes(`account-${account.id}`);

  if (isTouchDevice() || isTestEnv) {
    return children;
  }

  return (
    <Tooltip
      content={
        <View
          style={{ padding: spacing.md }}
          onClick={e => e.stopPropagation()}
          onAuxClick={e => e.stopPropagation()}
          onDragStart={e => e.stopPropagation()}
        >
          <Text style={{ fontWeight: 'bold' }}>{account.name}</Text>
          {account.currency && (
            <CurrentValue account={account} currency={account.currency} />
          )}
          {accountNote && (
            <Notes
              getStyle={() => ({
                borderTop: `1px solid ${theme.tooltipBorder}`,
                padding: 0,
                paddingTop: spacing.sm,
                marginTop: spacing.sm,
              })}
              notes={accountNote}
            />
          )}
        </View>
      }
      style={{ ...styles.tooltip, borderRadius: '0px 5px 5px 0px' }}
      placement="right top"
      triggerProps={{
        delay: 1000,
        closeDelay: 250,
        isDisabled,
      }}
    >
      {children}
    </Tooltip>
  );
}
