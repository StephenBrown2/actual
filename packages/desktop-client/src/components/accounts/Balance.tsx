import React, { useRef, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { SvgArrowButtonRight1 } from '@actual-app/components/icons/v2';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import { useHover } from 'usehooks-ts';

import { q, type Query } from 'loot-core/shared/query';
import { getScheduledAmount } from 'loot-core/shared/schedules';
import { isPreviewId } from 'loot-core/shared/transactions';
import { type AccountEntity } from 'loot-core/types/models';

import { AccountBalance } from './AccountBalance';

import { PrivacyFilter } from '@desktop-client/components/PrivacyFilter';
import {
  CellValue,
  CellValueText,
} from '@desktop-client/components/spreadsheet/CellValue';
import { useCachedSchedules } from '@desktop-client/hooks/useCachedSchedules';
import { useFormat } from '@desktop-client/hooks/useFormat';
import { useMultiCurrencyBalance } from '@desktop-client/hooks/useMultiCurrencyBalance';
import { useMultiCurrencyFormat } from '@desktop-client/hooks/useMultiCurrencyFormat';
import { useSelectedItems } from '@desktop-client/hooks/useSelected';
import { useSheetValue } from '@desktop-client/hooks/useSheetValue';
import { useSyncedPref } from '@desktop-client/hooks/useSyncedPref';
import { type Binding } from '@desktop-client/spreadsheet';

type DetailedBalanceProps = {
  name: string;
  balance: number;
  isExactBalance?: boolean;
  currency?: string;
};

function DetailedBalance({
  name,
  balance,
  isExactBalance = true,
  currency,
}: DetailedBalanceProps) {
  const format = useFormat();
  const { formatFromIntegerAmount } = useMultiCurrencyFormat();

  const formattedBalance = currency
    ? formatFromIntegerAmount(balance, currency)
    : format(balance, 'financial');

  return (
    <Text
      style={{
        borderRadius: 4,
        padding: '4px 6px',
        color: theme.pillText,
        backgroundColor: theme.pillBackground,
      }}
    >
      {name}{' '}
      <PrivacyFilter>
        <Text style={{ fontWeight: 600 }}>
          {!isExactBalance && '~ '}
          {formattedBalance}
        </Text>
      </PrivacyFilter>
    </Text>
  );
}

// Multi-currency aware balance display component
type MultiCurrencyBalanceDisplayProps = {
  accountId?: string;
  balanceQuery: { name: `balance-query-${string}`; query: Query };
  account?: AccountEntity;
};

function MultiCurrencyBalanceDisplay({
  accountId,
  balanceQuery,
  account,
}: MultiCurrencyBalanceDisplayProps) {
  const { formatFromIntegerAmount } = useMultiCurrencyFormat();
  const [baseCurrency] = useSyncedPref('baseCurrency');

  // Check if this is "All accounts" view (no specific accountId)
  const isAllAccounts = !accountId;

  // Use multi-currency API for "All accounts", regular CellValue for individual accounts
  const { balance: multiCurrencyBalance, loading } =
    useMultiCurrencyBalance('all');

  if (isAllAccounts && !loading) {
    // For "All accounts", use our multi-currency converted balance
    const value = multiCurrencyBalance;
    const currency = baseCurrency || 'USD';

    // Format the value using the multi-currency formatter
    const formattedValue = formatFromIntegerAmount(value, currency);

    return (
      <Text
        style={{
          fontSize: 22,
          fontWeight: 400,
          color:
            value < 0
              ? theme.errorText
              : value > 0
                ? theme.noticeTextLight
                : theme.pageTextSubdued,
        }}
      >
        {formattedValue}
      </Text>
    );
  }

  if (isAllAccounts && loading) {
    // Show loading state for "All accounts"
    return (
      <Text
        style={{
          fontSize: 22,
          fontWeight: 400,
          color: theme.pageTextSubdued,
        }}
      >
        ...
      </Text>
    );
  }

  // For individual accounts, use the original CellValue with spreadsheet binding
  return (
    <CellValue
      binding={
        { ...balanceQuery, value: 0 } as Binding<
          'balance',
          `balance-query-${string}`
        >
      }
      type="financial"
      currency={account?.currency}
    >
      {({ value, currency, ...props }) => (
        <CellValueText
          {...props}
          value={value}
          currency={currency}
          style={{
            fontSize: 22,
            fontWeight: 400,
            color:
              value < 0
                ? theme.errorText
                : value > 0
                  ? theme.noticeTextLight
                  : theme.pageTextSubdued,
          }}
        />
      )}
    </CellValue>
  );
}

type SelectedBalanceProps = {
  selectedItems: Set<string>;
  account?: AccountEntity;
};

function SelectedBalance({ selectedItems, account }: SelectedBalanceProps) {
  const { t } = useTranslation();

  const name = `selected-balance-${[...selectedItems].join('-')}`;

  const rows = useSheetValue<'balance', `selected-transactions-${string}`>({
    name: name as `selected-transactions-${string}`,
    query: q('transactions')
      .filter({
        id: { $oneof: [...selectedItems] },
        parent_id: { $oneof: [...selectedItems] },
      })
      .select('id'),
  });
  const ids = new Set((rows || []).map((r: { id: string }) => r.id));

  const finalIds = [...selectedItems].filter(id => !ids.has(id));
  let balance = useSheetValue<'balance', `selected-balance-${string}`>({
    name: (name + '-sum') as `selected-balance-${string}`,
    query: q('transactions')
      .filter({ id: { $oneof: finalIds } })
      .options({ splits: 'all' })
      .calculate({ $sum: '$amount' }),
  });

  let scheduleBalance = 0;

  const { isLoading, schedules = [] } = useCachedSchedules();

  if (isLoading) {
    return null;
  }

  const previewIds = [...selectedItems]
    .filter(id => isPreviewId(id))
    .map(id => id.slice(8));
  let isExactBalance = true;

  for (const s of schedules) {
    if (previewIds.includes(s.id)) {
      // If a schedule is `between X and Y` then we calculate the average
      if (s._amountOp === 'isbetween') {
        isExactBalance = false;
      }

      if (!account || account.id === s._account) {
        scheduleBalance += getScheduledAmount(s._amount);
      } else {
        scheduleBalance -= getScheduledAmount(s._amount);
      }
    }
  }

  if (!balance && !scheduleBalance) {
    return null;
  } else {
    balance = (balance ?? 0) + scheduleBalance;
  }

  return (
    <DetailedBalance
      name={t('Selected balance:')}
      balance={balance}
      isExactBalance={isExactBalance}
      currency={account?.currency}
    />
  );
}

type FilteredBalanceProps = {
  filteredAmount?: number | null;
  currency?: string;
};

function FilteredBalance({ filteredAmount, currency }: FilteredBalanceProps) {
  const { t } = useTranslation();

  return (
    <DetailedBalance
      name={t('Filtered balance:')}
      balance={filteredAmount ?? 0}
      isExactBalance={true}
      currency={currency}
    />
  );
}

type MoreBalancesProps = {
  balanceQuery: { name: `balance-query-${string}`; query: Query };
  currency?: string;
};

function MoreBalances({ balanceQuery, currency }: MoreBalancesProps) {
  const { t } = useTranslation();

  const cleared = useSheetValue<'balance', `balance-query-${string}-cleared`>({
    name: (balanceQuery.name + '-cleared') as `balance-query-${string}-cleared`,
    query: balanceQuery.query.filter({ cleared: true }),
  });
  const uncleared = useSheetValue<
    'balance',
    `balance-query-${string}-uncleared`
  >({
    name: (balanceQuery.name +
      '-uncleared') as `balance-query-${string}-uncleared`,
    query: balanceQuery.query.filter({ cleared: false }),
  });

  return (
    <>
      <DetailedBalance
        name={t('Cleared total:')}
        balance={cleared ?? 0}
        currency={currency}
      />
      <DetailedBalance
        name={t('Uncleared total:')}
        balance={uncleared ?? 0}
        currency={currency}
      />
    </>
  );
}

type BalancesProps = {
  balanceQuery: { name: `balance-query-${string}`; query: Query };
  showExtraBalances: boolean;
  onToggleExtraBalances: () => void;
  account?: AccountEntity;
  accountId?: string;
  isFiltered: boolean;
  filteredAmount?: number | null;
};

export function Balances({
  balanceQuery,
  showExtraBalances,
  onToggleExtraBalances,
  account,
  accountId,
  isFiltered,
  filteredAmount,
}: BalancesProps) {
  const selectedItems = useSelectedItems();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const isButtonHovered = useHover(buttonRef as RefObject<HTMLButtonElement>);

  return (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        marginTop: -5,
        marginLeft: -5,
        gap: 10,
      }}
    >
      <Button
        ref={buttonRef}
        data-testid="account-balance"
        variant="bare"
        onPress={onToggleExtraBalances}
        style={{
          paddingTop: 1,
          paddingBottom: 1,
        }}
      >
        <MultiCurrencyBalanceDisplay
          accountId={accountId}
          balanceQuery={balanceQuery}
          account={account}
        />

        <SvgArrowButtonRight1
          style={{
            width: 10,
            height: 10,
            marginLeft: 10,
            color: theme.pillText,
            transform: showExtraBalances ? 'rotateZ(180deg)' : 'rotateZ(0)',
            opacity:
              isButtonHovered || selectedItems.size > 0 || showExtraBalances
                ? 1
                : 0,
          }}
        />
      </Button>

      {showExtraBalances && (
        <MoreBalances
          balanceQuery={balanceQuery}
          currency={account?.currency}
        />
      )}

      {selectedItems.size > 0 && (
        <SelectedBalance selectedItems={selectedItems} account={account} />
      )}
      {isFiltered && (
        <FilteredBalance
          filteredAmount={filteredAmount}
          currency={account?.currency}
        />
      )}
    </View>
  );
}
