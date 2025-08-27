import { useMemo, useState, useEffect } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { View } from '@actual-app/components/view';
import { v4 as uuidv4 } from 'uuid';

import { send } from 'loot-core/platform/client/fetch';
import { getCurrency } from 'loot-core/shared/currency';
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
  InputField,
} from '@desktop-client/components/mobile/MobileForms';
import { AmountInput } from '@desktop-client/components/util/AmountInput';
import { useAccounts } from '@desktop-client/hooks/useAccounts';
import { useMultiCurrencyFormat } from '@desktop-client/hooks/useMultiCurrencyFormat';
import { useSyncedPref } from '@desktop-client/hooks/useSyncedPref';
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

export function ExchangeModal(props: ExchangeModalProps) {
  const { fromTransactionId } = props;

  // Type guard to determine which flow we're in
  const isNewTransactionFlow = 'toAccountId' in props;
  const toTransactionId = isNewTransactionFlow
    ? undefined
    : props.toTransactionId;
  const toAccountId = isNewTransactionFlow ? props.toAccountId : undefined;

  const { t } = useTranslation();
  const accounts = useAccounts();
  const [defaultCurrencyCode] = useSyncedPref('defaultCurrencyCode');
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
  const [fromAmountOverride, setFromAmountOverride] = useState<number | null>(
    null,
  );
  const [isLoading, setIsLoading] = useState(true);
  const [fxSource, setFxSource] = useState<'api' | 'manual' | 'fixed'>(
    'manual',
  );

  // Fetch transaction details and calculate exchange rate
  useEffect(() => {
    const fetchTransactionDetails = async () => {
      console.log('fetchTransactionDetails called with:', {
        fromTransactionId,
        toTransactionId,
        toAccountId,
        isNewTransactionFlow,
      });

      try {
        setIsLoading(true);

        // Try to get the transaction from the account it belongs to
        // First we need to find the account from the fromTransactionId
        let fromTrans = null;
        let fromAccount = null;

        console.log('Searching for transaction in accounts:', {
          fromTransactionId,
          accountCount: accounts.length,
        });

        // Find the account that contains this transaction
        for (const account of accounts) {
          if (account.id) {
            try {
              console.log('Checking account:', account.name, account.id);
              const transactions = await send('api/transactions-get', {
                accountId: account.id,
                startDate: '1900-01-01',
                endDate: '2100-12-31',
              });

              console.log(
                'Transactions in account:',
                account.name,
                ':',
                transactions?.length || 0,
              );

              if (transactions && Array.isArray(transactions)) {
                const foundTrans = transactions.find(
                  t => t.id === fromTransactionId,
                );
                if (foundTrans) {
                  console.log('Found transaction - DETAILED:', {
                    id: foundTrans.id,
                    amount: foundTrans.amount,
                    amountType: typeof foundTrans.amount,
                    allFields: Object.keys(foundTrans),
                    fullTransaction: foundTrans,
                    hasSubtransactions: foundTrans.subtransactions?.length > 0,
                    subtransactions: foundTrans.subtransactions,
                  });
                  fromTrans = foundTrans;
                  fromAccount = account;
                  break;
                }
              }
            } catch (e) {
              console.log(
                'Error fetching transactions for account:',
                account.name,
                e,
              );
              // Continue to next account
              continue;
            }
          }
        }

        if (!fromTrans) {
          console.error(
            'Could not find from transaction with ID:',
            fromTransactionId,
          );
          return;
        }

        console.log('Found from transaction:', fromTrans);
        console.log('From account:', fromAccount);

        setFromTransaction(fromTrans);

        if (isNewTransactionFlow && toAccountId) {
          // New flow: create a placeholder toTransaction based on toAccountId
          const toAccount = accounts.find(acc => acc.id === toAccountId);
          if (!toAccount) {
            console.error('Could not find target account');
            return;
          }

          console.log('Target account:', toAccount);

          // Create a placeholder transaction for the target account
          const placeholderToTransaction = {
            id: 'placeholder-to',
            account: toAccountId,
            amount: 0, // Will be calculated based on exchange rate
            date: fromTrans.date,
            notes: `Exchange from ${fromAccount?.name || 'Unknown Account'}`,
          };

          console.log(
            'Created placeholder transaction:',
            placeholderToTransaction,
          );
          setToTransaction(placeholderToTransaction);
        } else if (toTransactionId) {
          // Original flow: fetch the existing toTransaction (would need similar logic)
          // For now, we'll skip this since we're focusing on the new flow
          console.error(
            'Original flow not yet supported with new transaction fetching method',
          );
          return;
        }

        // Set account details (fromAccount already found above)
        setFromAccount(fromAccount || null);

        // Find target account
        let toAcc = null;
        if (isNewTransactionFlow && toAccountId) {
          toAcc = accounts.find(acc => acc.id === toAccountId);
        } else if (toTransaction) {
          toAcc = accounts.find(acc => acc.id === toTransaction.account);
        }

        setToAccount(toAcc || null);

        console.log('Account currencies:', {
          fromAccount: fromAccount?.currency,
          toAccount: toAcc?.currency,
          fromAccountName: fromAccount?.name,
          toAccountName: toAcc?.name,
        });

        // Handle missing currencies - accounts without currency should default to user's default currency
        const fromCurrency =
          fromAccount?.currency || defaultCurrencyCode || 'USD';
        const toCurrency = toAcc?.currency || defaultCurrencyCode || 'USD';

        console.log('Resolved currencies:', {
          fromCurrency,
          toCurrency,
          currenciesDifferent: fromCurrency !== toCurrency,
        });

        // If currencies differ, try to auto-fetch a rate; fall back to implicit/manual
        if (fromCurrency && toCurrency) {
          console.log(
            'Both accounts have currencies, checking if different...',
          );
          if (fromCurrency !== toCurrency) {
            console.log('Currencies are different, fetching exchange rate...');
            // Attempt auto-rate via backend CurrencyConverter
            try {
              const asOf = (
                fromTrans.date ||
                toTransaction?.date ||
                new Date().toISOString()
              ).split('T')[0];

              // Get currency info to determine proper integer amount for API call
              const fromCurrencyInfo = getCurrency(fromCurrency);
              // Use 1 unit of the currency (e.g., $1.00 for USD, ₿1.00000000 for BTC)
              const standardIntegerAmount = Math.pow(
                10,
                fromCurrencyInfo.decimalDigits,
              );

              const result = await send('api/currency-convert-integer', {
                integerAmount: standardIntegerAmount,
                fromCurrency,
                toCurrency,
                date: asOf,
              });

              console.log('Currency conversion API result:', {
                standardIntegerAmount,
                fromCurrency,
                fromCurrencyDecimalDigits: fromCurrencyInfo.decimalDigits,
                toCurrency,
                result,
              });

              if (result && typeof result.rate === 'number') {
                const { rate, source } = result;

                // Handle BTC conversion - API returns rates in BTC terms but we store in satoshis
                if (fromCurrency === 'BTC') {
                  // Converting FROM BTC: API rate is already correct (satoshis to other currency)
                  // No adjustment needed
                } else if (toCurrency === 'BTC') {
                  // Converting TO BTC: API returns BTC amount, but we need satoshis
                  // The rate is already in BTC terms, calculation will handle the satoshi conversion
                  // No adjustment to rate needed here
                }

                setExchangeRate(rate);
                setFxSource(source ?? 'api');
              } else if (toTransaction && !isNewTransactionFlow) {
                // Use existing transaction amounts to calculate implicit rate
                const implicitRate =
                  Math.abs(toTransaction.amount) / Math.abs(fromTrans.amount);
                setExchangeRate(implicitRate);
                setFxSource('manual');
              } else {
                // Default rate for new transactions
                setExchangeRate(1.0);
                setFxSource('manual');
              }
            } catch (e) {
              if (toTransaction && !isNewTransactionFlow) {
                // Use existing transaction amounts to calculate implicit rate
                const implicitRate =
                  Math.abs(toTransaction.amount) / Math.abs(fromTrans.amount);
                setExchangeRate(implicitRate);
                setFxSource('manual');
              } else {
                // Default rate for new transactions
                setExchangeRate(1.0);
                setFxSource('manual');
              }
            }
          } else {
            setExchangeRate(1.0);
            setFxSource('fixed');
          }
        }
      } catch (error) {
        console.error('Failed to fetch transaction details:', error);
      } finally {
        setIsLoading(false);
      }
    };

    if (fromTransactionId && (toTransactionId || toAccountId)) {
      fetchTransactionDetails();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    fromTransactionId,
    toTransactionId,
    toAccountId,
    accounts,
    isNewTransactionFlow,
  ]);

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

    // Use override amount if available, otherwise use transaction amount
    // Preserve the sign to maintain deposit/payment distinction
    const fromAmountSigned =
      fromAmountOverride !== null ? fromAmountOverride : fromTrans.amount;
    const fromAmountAbs = Math.abs(fromAmountSigned);

    // Get currency information to handle decimal places properly
    const fromCurrency = fromAcc.currency || defaultCurrencyCode || 'USD';
    const toCurrency = toAcc.currency || defaultCurrencyCode || 'USD';
    const fromCurrencyInfo = getCurrency(fromCurrency);
    const toCurrencyInfo = getCurrency(toCurrency);

    // Calculate the expected amount in the target currency's integer format
    // The exchange rate from the API is for actual amounts (not integer amounts)
    // So we need to convert from integer -> actual -> apply rate -> back to integer

    // Convert from integer amount to actual amount
    const fromAmountActual =
      fromAmountAbs / Math.pow(10, fromCurrencyInfo.decimalDigits);

    // Apply exchange rate to get actual amount in target currency
    const toAmountActual = fromAmountActual * exchangeRate;

    // Convert back to integer amount for target currency
    const expectedToAmountAbs = Math.round(
      toAmountActual * Math.pow(10, toCurrencyInfo.decimalDigits),
    );

    // Apply the opposite sign to the destination amount (transfers are opposite signs)
    // Handle -0 case properly: Object.is(-0, 0) returns false, so we can detect -0
    const isNegative = fromAmountSigned < 0 || Object.is(fromAmountSigned, -0);
    const expectedToAmount = isNegative
      ? expectedToAmountAbs
      : -expectedToAmountAbs;

    return {
      fromAmount: fromAmountSigned, // Preserve original sign
      toAmount: expectedToAmount, // Apply opposite sign
      exchangeRate,
      feeAmount,
      fromCurrency,
      toCurrency,
    };
  }, [
    fromTransaction,
    toTransaction,
    fromAccount,
    toAccount,
    exchangeRate,
    feeAmount,
    fromAmountOverride,
    defaultCurrencyCode,
  ]);

  const _onSubmit = async () => {
    if (!calculation || !fromTransaction || !toTransaction) return;

    // Update the fromTransaction amount if the user entered a value
    if (fromAmountOverride !== null) {
      try {
        await send('transactions-batch-update', {
          updated: [
            {
              id: fromTransaction.id,
              amount: fromAmountOverride, // Use the user-entered amount (preserves sign)
            },
          ],
        });
      } catch (e) {
        console.warn('Failed to update from transaction amount:', e);
      }
    }

    // Optionally create a separate fee transaction if feeAmount > 0
    if (feeAmount > 0 && fromAccount?.id) {
      try {
        // Use a generic "Bank Fees" payee/category if available; otherwise leave uncategorized
        await send('transactions-batch-update', {
          added: [
            {
              id: uuidv4(),
              account: fromAccount.id,
              amount: -Math.abs(feeAmount),
              payee: undefined,
              notes: 'Exchange fee',
              date: (fromTransaction.date || new Date().toISOString()).split(
                'T',
              )[0],
            },
          ],
        });
      } catch (e) {
        // If fee creation fails, continue with main submit
        console.warn('Failed to create fee transaction', e);
      }
    }

    // Call the appropriate onSubmit based on the flow type
    if (isNewTransactionFlow && toAccountId && 'toAccountId' in props) {
      // New flow: fromTransaction + toAccount
      props.onSubmit?.({
        fromTransactionId,
        toAccountId,
        toAmount: calculation.toAmount,
        exchangeRate: calculation.exchangeRate,
        feeAmount: calculation.feeAmount,
        fxSource,
      });
    } else if (toTransactionId && 'toTransactionId' in props) {
      // Old flow: two existing transactions
      props.onSubmit?.({
        fromTransactionId,
        toTransactionId,
        exchangeRate: calculation.exchangeRate,
        feeAmount: calculation.feeAmount,
        fxSource,
      });
    }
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
                <FieldLabel title={t('Amount:')} />
                <AmountInput
                  value={0}
                  key="amount-input" // Stable key to prevent re-mounting
                  onUpdate={amount => {
                    setFromAmountOverride(amount);
                  }}
                  onBlur={_e => {
                    // Ensure the value is captured when the input loses focus
                  }}
                  style={{
                    borderWidth: 1,
                    borderColor: '#d0d0d0',
                    marginLeft: 8,
                    marginRight: 8,
                    height: 40,
                  }}
                />
              </View>

              {/* To Account Info */}
              <View style={{ marginBottom: 15 }}>
                <Text style={{ fontWeight: 'bold', marginBottom: 5 }}>
                  <Trans>To Account:</Trans>
                </Text>
                <Text>
                  {toAccount?.name} ({calc.toCurrency})
                </Text>
                <Text
                  key={`expected-${calc.toAmount}-${calc.exchangeRate}-${calc.fromAmount}`}
                >
                  <Trans>Expected Amount:</Trans>{' '}
                  {formatFromIntegerAmount(calc.toAmount, calc.toCurrency)}
                </Text>
              </View>

              {/* Exchange Rate */}
              <View style={{ marginBottom: 15 }}>
                <FieldLabel
                  title={
                    calc.toCurrency === 'BTC'
                      ? `${t('Exchange Rate:')} 1 ${calc.toCurrency} =`
                      : `${t('Exchange Rate:')} 1 ${calc.fromCurrency} =`
                  }
                />
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <InputField
                    key={`rate-${calc.exchangeRate}-${calc.toCurrency}-${calc.fromCurrency}`}
                    value={
                      calc.toCurrency === 'BTC'
                        ? (1 / calc.exchangeRate).toFixed(2)
                        : calc.exchangeRate.toFixed(8)
                    }
                    onUpdate={value => {
                      const rate = parseFloat(value);
                      if (!isNaN(rate) && rate > 0) {
                        // If we're showing inverted rate (BTC case), we need to invert it back for storage
                        const actualRate =
                          calc.toCurrency === 'BTC' ? 1 / rate : rate;
                        setExchangeRate(actualRate);
                        setFxSource('manual');
                      }
                    }}
                    style={{
                      flex: 1,
                      marginRight: 8,
                    }}
                  />
                  <Text style={{ fontSize: 14, color: '#666' }}>
                    {calc.toCurrency === 'BTC'
                      ? calc.fromCurrency
                      : calc.toCurrency}
                  </Text>
                </View>
              </View>

              {/* Fee Amount */}
              <View style={{ marginBottom: 20 }}>
                <FieldLabel title={t('Fee Amount (optional):')} />
                <AmountInput
                  key={`fee-${feeAmount}`}
                  value={feeAmount}
                  onUpdate={amount => {
                    setFeeAmount(amount);
                  }}
                  style={{
                    borderWidth: 1,
                    borderColor: '#d0d0d0',
                    marginLeft: 8,
                    marginRight: 8,
                    height: 40,
                  }}
                />
              </View>

              {/* Summary */}
              <View
                style={{
                  backgroundColor: styles.pageBackgroundModalPositive,
                  padding: 15,
                  borderRadius: 5,
                  marginBottom: 20,
                }}
              >
                <Text style={{ fontWeight: 'bold', marginBottom: 10 }}>
                  <Trans>Exchange Summary:</Trans>
                </Text>
                <Text key={`convert-${calc.fromAmount}-${calc.exchangeRate}`}>
                  <Trans>Convert:</Trans>{' '}
                  {formatFromIntegerAmount(calc.fromAmount, calc.fromCurrency)}
                </Text>
                <Text
                  key={`receive-${calc.toAmount}-${calc.exchangeRate}-${calc.fromAmount}`}
                >
                  <Trans>Receive:</Trans>{' '}
                  {formatFromIntegerAmount(calc.toAmount, calc.toCurrency)}{' '}
                  {/* calc.toAmount = ${calc.toAmount} */}
                </Text>
                <Text>
                  <Trans>Rate:</Trans>{' '}
                  {calc.toCurrency === 'BTC'
                    ? `1 ${calc.toCurrency} = ${(1 / calc.exchangeRate).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${calc.fromCurrency}`
                    : `1 ${calc.fromCurrency} = ${calc.exchangeRate.toLocaleString('en-US', { minimumFractionDigits: 6, maximumFractionDigits: 8 })} ${calc.toCurrency}`}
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
