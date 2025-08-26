import { useMemo, useState, useEffect } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { View } from '@actual-app/components/view';

import { aqlQuery } from 'loot-core/server/aql';
import { q } from 'loot-core/shared/query';
import {
  type TransactionEntity,
  type AccountEntity,
} from 'loot-core/types/models';

import {
  Modal,
  ModalCloseButton,
  ModalHeader,
} from '@desktop-client/components/common/Modal';
import {
  FieldLabel,
  TapField,
} from '@desktop-client/components/mobile/MobileForms';
import { useAccounts } from '@desktop-client/hooks/useAccounts';
import { useMultiCurrencyFormat } from '@desktop-client/hooks/useMultiCurrencyFormat';
import { type Modal as ModalType } from '@desktop-client/modals/modalsSlice';

type ExchangeModalProps = Extract<ModalType, { name: 'exchange' }>['options'];

type ExchangeCalculation = {
  fromAmount: number;
  toAmount: number;
  exchangeRate: number;
  feeAmount: number;
  fromCurrency: string;
  toCurrency: string;
};

export function ExchangeModal({
  fromTransactionId,
  toTransactionId,
  onSubmit,
}: ExchangeModalProps) {
  const { t } = useTranslation();
  const accounts = useAccounts();
  const { formatFromIntegerAmount } = useMultiCurrencyFormat();

  const [fromTransaction, setFromTransaction] =
    useState<TransactionEntity | null>(null);
  const [toTransaction, setToTransaction] = useState<TransactionEntity | null>(
    null,
  );
  const [fromAccount, setFromAccount] = useState<AccountEntity | null>(null);
  const [toAccount, setToAccount] = useState<AccountEntity | null>(null);
  const [exchangeRate, setExchangeRate] = useState<number | null>(null);
  const [feeAmount, setFeeAmount] = useState<number>(0);
  const [isLoading, setIsLoading] = useState(true);

  // Fetch transaction details and calculate exchange rate
  useEffect(() => {
    const fetchTransactionDetails = async () => {
      try {
        setIsLoading(true);

        // Fetch transaction details using aqlQuery
        const fromTransResult = await aqlQuery(
          q('transactions').filter({ id: fromTransactionId }).select('*'),
        );
        const toTransResult = await aqlQuery(
          q('transactions').filter({ id: toTransactionId }).select('*'),
        );

        const fromTrans = fromTransResult?.data?.[0];
        const toTrans = toTransResult?.data?.[0];

        if (!fromTrans || !toTrans) {
          console.error('Could not find transactions');
          return;
        }

        setFromTransaction(fromTrans);
        setToTransaction(toTrans);

        // Find account details
        const fromAcc = accounts.find(acc => acc.id === fromTrans.account);
        const toAcc = accounts.find(acc => acc.id === toTrans.account);

        setFromAccount(fromAcc || null);
        setToAccount(toAcc || null);

        // Calculate exchange rate from existing transaction amounts or fetch latest
        if (
          fromAcc?.currency &&
          toAcc?.currency &&
          fromAcc.currency !== toAcc.currency
        ) {
          // Use implicit rate from transaction amounts as starting point
          const implicitRate =
            Math.abs(toTrans.amount) / Math.abs(fromTrans.amount);
          setExchangeRate(implicitRate);
        } else {
          setExchangeRate(1.0);
        }
      } catch (error) {
        console.error('Failed to fetch transaction details:', error);
      } finally {
        setIsLoading(false);
      }
    };

    if (fromTransactionId && toTransactionId) {
      fetchTransactionDetails();
    }
  }, [fromTransactionId, toTransactionId, accounts]);

  const calculation: ExchangeCalculation | null = useMemo(() => {
    if (
      !fromTransaction ||
      !toTransaction ||
      !fromAccount ||
      !toAccount ||
      exchangeRate === null
    ) {
      return null;
    }

    const fromTrans = fromTransaction as TransactionEntity;
    const fromAcc = fromAccount as AccountEntity;
    const toAcc = toAccount as AccountEntity;

    const fromAmountAbs = Math.abs(fromTrans.amount);
    const expectedToAmount = fromAmountAbs * exchangeRate;

    return {
      fromAmount: fromAmountAbs,
      toAmount: expectedToAmount,
      exchangeRate,
      feeAmount,
      fromCurrency: fromAcc.currency || 'USD',
      toCurrency: toAcc.currency || 'USD',
    };
  }, [
    fromTransaction,
    toTransaction,
    fromAccount,
    toAccount,
    exchangeRate,
    feeAmount,
  ]);

  const openExchangeRateModal = () => {
    if (!calculation) return;

    const calc = calculation!;
    const newRate = prompt(
      `Enter exchange rate (1 ${calc.fromCurrency} = ? ${calc.toCurrency}):`,
      exchangeRate?.toString() || '1',
    );

    if (newRate !== null) {
      const rate = parseFloat(newRate);
      if (!isNaN(rate) && rate > 0) {
        setExchangeRate(rate);
      }
    }
  };

  const openFeeModal = () => {
    const newFee = prompt('Enter fee amount:', (feeAmount / 100).toString());

    if (newFee !== null) {
      const fee = parseFloat(newFee);
      if (!isNaN(fee) && fee >= 0) {
        setFeeAmount(Math.round(fee * 100));
      }
    }
  };

  const _onSubmit = () => {
    if (!calculation || !fromTransaction || !toTransaction) return;

    onSubmit?.({
      fromTransactionId,
      toTransactionId,
      exchangeRate: calculation.exchangeRate,
      feeAmount: calculation.feeAmount,
    });
  };

  if (isLoading) {
    return (
      <Modal name="exchange">
        {({ state: { close } }) => (
          <>
            <ModalHeader
              title={t('Set Up Exchange')}
              rightContent={<ModalCloseButton onPress={close} />}
            />
            <View style={{ padding: 20, alignItems: 'center' }}>
              <Text>{t('Loading...')}</Text>
            </View>
          </>
        )}
      </Modal>
    );
  }

  if (!calculation) {
    return (
      <Modal name="exchange">
        {({ state: { close } }) => (
          <>
            <ModalHeader
              title={t('Set Up Exchange')}
              rightContent={<ModalCloseButton onPress={close} />}
            />
            <View style={{ padding: 20, alignItems: 'center' }}>
              <Text style={{ color: 'red' }}>
                {t(
                  'Unable to set up exchange. Please ensure both transactions have different currencies.',
                )}
              </Text>
              <Button
                variant="primary"
                style={{ marginTop: 20 }}
                onPress={close}
              >
                <Trans>Close</Trans>
              </Button>
            </View>
          </>
        )}
      </Modal>
    );
  }

  return (
    <Modal name="exchange">
      {({ state: { close } }) => {
        const calc = calculation!;

        return (
          <>
            <ModalHeader
              title={t('Set Up Exchange')}
              rightContent={<ModalCloseButton onPress={close} />}
            />
            <View style={{ padding: 20 }}>
              {/* From Account Info */}
              <View style={{ marginBottom: 15 }}>
                <Text style={{ fontWeight: 'bold', marginBottom: 5 }}>
                  <Trans>From Account:</Trans>
                </Text>
                <Text>
                  {fromAccount?.name} ({calc.fromCurrency})
                </Text>
                <Text>
                  <Trans>Amount:</Trans>{' '}
                  {formatFromIntegerAmount(calc.fromAmount, calc.fromCurrency)}
                </Text>
              </View>

              {/* To Account Info */}
              <View style={{ marginBottom: 15 }}>
                <Text style={{ fontWeight: 'bold', marginBottom: 5 }}>
                  <Trans>To Account:</Trans>
                </Text>
                <Text>
                  {toAccount?.name} ({calc.toCurrency})
                </Text>
                <Text>
                  <Trans>Expected Amount:</Trans>{' '}
                  {formatFromIntegerAmount(
                    Math.round(calc.toAmount),
                    calc.toCurrency,
                  )}
                </Text>
              </View>

              {/* Exchange Rate */}
              <View style={{ marginBottom: 15 }}>
                <FieldLabel title={t('Exchange Rate:')} />
                <TapField
                  value={`1 ${calc.fromCurrency} = ${calc.exchangeRate.toFixed(6)} ${calc.toCurrency}`}
                  onPress={openExchangeRateModal}
                />
              </View>

              {/* Fee Amount */}
              <View style={{ marginBottom: 20 }}>
                <FieldLabel title={t('Fee Amount (optional):')} />
                <TapField
                  value={
                    feeAmount > 0
                      ? formatFromIntegerAmount(feeAmount, calc.fromCurrency)
                      : t('No fee')
                  }
                  onPress={openFeeModal}
                />
              </View>

              {/* Summary */}
              <View
                style={{
                  backgroundColor: '#f5f5f5',
                  padding: 15,
                  borderRadius: 5,
                  marginBottom: 20,
                }}
              >
                <Text style={{ fontWeight: 'bold', marginBottom: 10 }}>
                  <Trans>Exchange Summary:</Trans>
                </Text>
                <Text>
                  <Trans>Convert:</Trans>{' '}
                  {formatFromIntegerAmount(calc.fromAmount, calc.fromCurrency)}
                </Text>
                <Text>
                  <Trans>Receive:</Trans>{' '}
                  {formatFromIntegerAmount(
                    Math.round(calc.toAmount),
                    calc.toCurrency,
                  )}
                </Text>
                <Text>
                  <Trans>Rate:</Trans> {calc.exchangeRate.toFixed(6)}
                </Text>
                {feeAmount > 0 && (
                  <Text>
                    <Trans>Fee:</Trans>{' '}
                    {formatFromIntegerAmount(feeAmount, calc.fromCurrency)}
                  </Text>
                )}
              </View>

              <View
                style={{
                  justifyContent: 'center',
                  alignItems: 'center',
                }}
              >
                <Button
                  variant="primary"
                  style={{
                    height: styles.mobileMinHeight,
                    marginLeft: styles.mobileEditingPadding,
                    marginRight: styles.mobileEditingPadding,
                  }}
                  onPress={() => {
                    _onSubmit();
                    close();
                  }}
                >
                  <Trans>Create Exchange</Trans>
                </Button>
              </View>
            </View>
          </>
        );
      }}
    </Modal>
  );
}
