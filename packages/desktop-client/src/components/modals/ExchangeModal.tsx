import { useState, useEffect } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { View } from '@actual-app/components/view';
import { v4 as uuidv4 } from 'uuid';

import { send } from 'loot-core/platform/client/fetch';
import { getCurrency } from 'loot-core/shared/currency';
import { splitTransaction } from 'loot-core/shared/transactions';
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
import { useAccounts } from '@desktop-client/hooks/useAccounts';
import { useMultiCurrencyFormat } from '@desktop-client/hooks/useMultiCurrencyFormat';
import { useSyncedPref } from '@desktop-client/hooks/useSyncedPref';
import { type Modal as ModalType } from '@desktop-client/modals/modalsSlice';

type ExchangeModalProps = Extract<ModalType, { name: 'exchange' }>['options'];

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
  const [exchangeRate, setExchangeRate] = useState<number>(1);
  const [feeAmount, setFeeAmount] = useState<number>(0);
  const [fromAmount, setFromAmount] = useState<number>(0);
  const [toAmount, setToAmount] = useState<number>(0);
  const [lastEdited, setLastEdited] = useState<'from' | 'to' | 'rate' | null>(
    null,
  );
  const [feeCurrency, setFeeCurrency] = useState<'from' | 'to'>('from');
  const [fromAmountEditing, setFromAmountEditing] = useState<boolean>(false);
  const [toAmountEditing, setToAmountEditing] = useState<boolean>(false);
  const [feeAmountEditing, setFeeAmountEditing] = useState<boolean>(false);
  const [fromAmountDisplay, setFromAmountDisplay] = useState<string>('');
  const [toAmountDisplay, setToAmountDisplay] = useState<string>('');
  const [feeAmountDisplay, setFeeAmountDisplay] = useState<string>('');
  const [isLoading, setIsLoading] = useState(true);
  const [fxSource, setFxSource] = useState<'api' | 'manual' | 'fixed'>(
    'manual',
  );

  // Helper functions for currency conversion between integer and float
  const integerToFloat = (integerAmount: number, currency: string): string => {
    const decimalDigits = getCurrency(currency).decimalDigits;
    const divisor = Math.pow(10, decimalDigits);
    return (integerAmount / divisor).toString();
  };

  const floatToInteger = (floatValue: string, currency: string): number => {
    const decimalDigits = getCurrency(currency).decimalDigits;
    const multiplier = Math.pow(10, decimalDigits);
    const numValue = parseFloat(floatValue) || 0;
    return Math.round(Math.abs(numValue) * multiplier);
  };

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
                    hasSubtransactions:
                      (foundTrans.subtransactions?.length ?? 0) > 0,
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

              const initialFromAmount = Math.abs(fromTrans.amount);
              setFromAmount(initialFromAmount);
              setFromAmountDisplay(
                integerToFloat(initialFromAmount, fromCurrency),
              );

              if (result && typeof result.rate === 'number') {
                const { rate, source } = result;

                setExchangeRate(rate);
                setFxSource(source ?? 'api');

                const toCurrencyInfo = getCurrency(toCurrency);
                const decimalFactor =
                  Math.pow(10, toCurrencyInfo.decimalDigits) /
                  Math.pow(10, fromCurrencyInfo.decimalDigits);
                const initialToAmount =
                  initialFromAmount * rate * decimalFactor;
                const roundedToAmount = Math.round(initialToAmount);
                setToAmount(roundedToAmount);
                setToAmountDisplay(integerToFloat(roundedToAmount, toCurrency));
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

  useEffect(() => {
    if (lastEdited === null || !fromAccount || !toAccount) {
      return;
    }

    const fromCurrency = fromAccount.currency || defaultCurrencyCode || 'USD';
    const toCurrency = toAccount.currency || defaultCurrencyCode || 'USD';
    const fromCurrencyInfo = getCurrency(fromCurrency);
    const toCurrencyInfo = getCurrency(toCurrency);
    const decimalFactor =
      Math.pow(10, toCurrencyInfo.decimalDigits) /
      Math.pow(10, fromCurrencyInfo.decimalDigits);

    let newToAmount: number;

    switch (lastEdited) {
      case 'from':
        newToAmount = fromAmount * exchangeRate * decimalFactor;
        if (Math.round(newToAmount) !== toAmount) {
          const roundedToAmount = Math.round(newToAmount);
          setToAmount(roundedToAmount);
          if (!toAmountEditing) {
            setToAmountDisplay(integerToFloat(roundedToAmount, toCurrency));
          }
        }
        break;
      case 'to':
        if (fromAmount > 0) {
          const newExchangeRate = toAmount / (fromAmount * decimalFactor);
          if (Math.abs(newExchangeRate - exchangeRate) > 0.000001) {
            setExchangeRate(newExchangeRate);
          }
        }
        break;
      case 'rate':
        newToAmount = fromAmount * exchangeRate * decimalFactor;
        if (Math.round(newToAmount) !== toAmount) {
          const roundedToAmount = Math.round(newToAmount);
          setToAmount(roundedToAmount);
          if (!toAmountEditing) {
            setToAmountDisplay(integerToFloat(roundedToAmount, toCurrency));
          }
        }
        break;
      default:
        break;
    }
  }, [
    fromAmount,
    toAmount,
    exchangeRate,
    lastEdited,
    fromAccount,
    toAccount,
    defaultCurrencyCode,
    toAmountEditing,
  ]);

  const _onSubmit = async () => {
    if (!fromTransaction || !toTransaction) return;

    try {
      // Step 1: Update the main transaction amounts WITHOUT fees first
      const updates = [];

      // Update fromTransaction amount (without fee)
      if (fromAmount !== Math.abs(fromTransaction.amount)) {
        updates.push({
          id: fromTransaction.id,
          amount: -Math.abs(fromAmount), // Enforce negative for from account, no fee yet
        });
      }

      // Apply main transaction updates first
      if (updates.length > 0) {
        await send('transactions-batch-update', {
          updated: updates,
        });
      }
    } catch (e) {
      console.warn('Failed to process main exchange amounts:', e);
    }

    // Step 2: Call the appropriate onSubmit to create the to-account transaction (without fees)
    if (isNewTransactionFlow && toAccountId && 'toAccountId' in props) {
      // New flow: fromTransaction + toAccount (amounts without fees)
      props.onSubmit?.({
        fromTransactionId,
        toAccountId,
        toAmount: Math.abs(toAmount), // No fee adjustment here
        exchangeRate,
        feeAmount: 0, // Don't pass fee to the main exchange logic
        fxSource,
      });
    } else if (toTransactionId && 'toTransactionId' in props) {
      // Old flow: two existing transactions
      props.onSubmit?.({
        fromTransactionId,
        toTransactionId,
        exchangeRate,
        feeAmount: 0, // Don't pass fee to the main exchange logic
        fxSource,
      });
    }

    // Step 3: Add fee split transaction after main exchange is processed
    if (feeAmount > 0 && fromAccount && toAccount) {
      try {
        // Delay to ensure the main exchange transaction is processed
        setTimeout(async () => {
          const feeTransactionId =
            feeCurrency === 'from' ? fromTransaction.id : toTransaction.id;
          const feeAccountId =
            feeCurrency === 'from' ? fromAccount.id : toAccount.id;
          // const transferAccountName =
          //   feeCurrency === 'from' ? toAccount.name : fromAccount.name;

          // Get the updated transaction
          const currentTransactions = await send('api/transactions-get', {
            accountId: feeAccountId,
            startDate: '1900-01-01',
            endDate: '2100-12-31',
          });

          const targetTransaction = currentTransactions?.find(
            t => t.id === feeTransactionId,
          );

          if (targetTransaction && !targetTransaction.is_parent) {
            // Step 3a: Update parent transaction to include fee amount
            const newParentAmount =
              targetTransaction.amount +
              (feeCurrency === 'from'
                ? -Math.abs(feeAmount)
                : Math.abs(feeAmount));

            // Step 3b: Create split transaction with two subtransactions
            const splitResult = splitTransaction(
              [{ ...targetTransaction, amount: newParentAmount }],
              feeTransactionId,
              parentTransaction => [
                // First subtransaction: Original exchange amount with transfer account as payee
                {
                  id: uuidv4(),
                  amount: targetTransaction.amount, // Original amount without fee
                  payee: parentTransaction.payee, // Preserve the original payee
                  category: parentTransaction.category,
                  notes: parentTransaction.notes,
                  account: parentTransaction.account,
                  date: parentTransaction.date,
                  cleared: parentTransaction.cleared,
                  reconciled: parentTransaction.reconciled,
                  is_child: true,
                  parent_id: parentTransaction.id,
                  error: null,
                  sort_order: 0,
                },
                // Second subtransaction: The fee
                {
                  id: uuidv4(),
                  amount:
                    feeCurrency === 'from'
                      ? -Math.abs(feeAmount)
                      : Math.abs(feeAmount), // Fee matches parent currency direction
                  payee: 'Exchange Fee', // Specific payee for fees
                  category: undefined, // Let user categorize later
                  notes: 'Exchange fee',
                  account: parentTransaction.account,
                  date: parentTransaction.date,
                  cleared: parentTransaction.cleared,
                  reconciled: parentTransaction.reconciled,
                  is_child: true,
                  parent_id: parentTransaction.id,
                  error: null,
                  sort_order: 1,
                },
              ],
            );

            if (
              splitResult.newTransaction &&
              splitResult.newTransaction.subtransactions
            ) {
              // Prepare the parent transaction update (without subtransactions field)
              const { subtransactions, ...parentUpdate } =
                splitResult.newTransaction;

              // Send parent and child transactions separately
              await send('transactions-batch-update', {
                updated: [
                  {
                    ...parentUpdate,
                    is_parent: true,
                    amount: newParentAmount, // Updated amount including fee
                  },
                ],
                added: subtransactions, // Add child transactions separately
              });
            }
          }
        }, 250); // .25 second delay to ensure main transaction is processed
      } catch (e) {
        console.warn('Failed to process fee split transaction:', e);
      }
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

  const fromCurrency = fromAccount?.currency || defaultCurrencyCode || 'USD';
  const toCurrency = toAccount?.currency || defaultCurrencyCode || 'USD';

  if (!fromAccount || !toAccount) {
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
        return (
          <>
            <ModalHeader
              title={t('Set Up Exchange')}
              rightContent={<ModalCloseButton onPress={close} />}
            />
            <View style={{ padding: 20 }}>
              {/* From Account Info */}
              <View style={{ marginBottom: 15 }}>
                <Text style={{ fontWeight: 'bold' }}>
                  <Trans>From Account:</Trans>
                </Text>
                <FieldLabel title={`${fromAccount?.name} (${fromCurrency})`} />
                <InputField
                  value={
                    fromAmountEditing
                      ? fromAmountDisplay
                      : formatFromIntegerAmount(fromAmount, fromCurrency)
                  }
                  onFocus={() => {
                    setFromAmountEditing(true);
                    setFromAmountDisplay(
                      integerToFloat(fromAmount, fromCurrency),
                    );
                  }}
                  onBlur={() => {
                    setFromAmountEditing(false);
                  }}
                  onChangeValue={value => {
                    if (fromAmountEditing) {
                      setFromAmountDisplay(value);
                      const integerAmount = floatToInteger(value, fromCurrency);
                      setLastEdited('from');
                      setFromAmount(integerAmount);
                    }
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
                <Text style={{ fontWeight: 'bold' }}>
                  <Trans>To Account:</Trans>
                </Text>
                <FieldLabel title={`${toAccount?.name} (${toCurrency})`} />
                <InputField
                  value={
                    toAmountEditing
                      ? toAmountDisplay
                      : formatFromIntegerAmount(toAmount, toCurrency)
                  }
                  onFocus={() => {
                    setToAmountEditing(true);
                    setToAmountDisplay(integerToFloat(toAmount, toCurrency));
                  }}
                  onBlur={() => {
                    setToAmountEditing(false);
                  }}
                  onChangeValue={value => {
                    if (toAmountEditing) {
                      setToAmountDisplay(value);
                      const integerAmount = floatToInteger(value, toCurrency);
                      setLastEdited('to');
                      setToAmount(integerAmount);
                    }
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

              {/* Exchange Rate */}
              <View style={{ marginBottom: 15 }}>
                <FieldLabel title={`${t('Exchange Rate:')}`} />
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Text style={{ fontSize: 14 }}>{`1 ${toCurrency} =`}</Text>
                  <InputField
                    key={`rate-${exchangeRate}-${toCurrency}-${fromCurrency}`}
                    value={
                      exchangeRate > 0
                        ? (1 / exchangeRate).toFixed(
                            getCurrency(fromCurrency).decimalDigits,
                          )
                        : '0'
                    }
                    onChangeValue={value => {
                      const rate = parseFloat(value);
                      if (!isNaN(rate) && rate > 0) {
                        const actualRate = 1 / rate;
                        setLastEdited('rate');
                        setExchangeRate(actualRate);
                      }
                    }}
                    style={{
                      flex: 1,
                      marginRight: 8,
                    }}
                  />
                  <Text style={{ fontSize: 14, color: '#666' }}>
                    {fromCurrency}
                  </Text>
                </View>
              </View>

              {/* Fee Amount */}
              <View style={{ marginBottom: 20 }}>
                <FieldLabel title={t('Fee Amount (optional):')} />
                <InputField
                  key={`fee-${feeAmount}`}
                  value={
                    feeAmountEditing
                      ? feeAmountDisplay
                      : formatFromIntegerAmount(
                          feeAmount,
                          feeCurrency === 'from' ? fromCurrency : toCurrency,
                        )
                  }
                  onFocus={() => {
                    setFeeAmountEditing(true);
                    const feeCurrencyCode =
                      feeCurrency === 'from' ? fromCurrency : toCurrency;
                    setFeeAmountDisplay(
                      integerToFloat(feeAmount, feeCurrencyCode),
                    );
                  }}
                  onBlur={() => {
                    setFeeAmountEditing(false);
                  }}
                  onChangeValue={value => {
                    if (feeAmountEditing) {
                      setFeeAmountDisplay(value);
                      const feeCurrencyCode =
                        feeCurrency === 'from' ? fromCurrency : toCurrency;
                      const fee = floatToInteger(value, feeCurrencyCode);
                      setFeeAmount(fee);
                    }
                  }}
                  style={{
                    borderWidth: 1,
                    borderColor: '#d0d0d0',
                    marginLeft: 8,
                    marginRight: 8,
                    height: 40,
                  }}
                />
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    marginTop: 5,
                    marginLeft: 8,
                  }}
                >
                  <Text>
                    <Trans>Deduct fee in:</Trans>{' '}
                  </Text>
                  <Button
                    variant="bare"
                    onPress={() => {
                      const newFeeCurrency =
                        feeCurrency === 'from' ? 'to' : 'from';

                      // Convert existing fee amount to new currency if there's a fee amount
                      if (feeAmount > 0) {
                        const oldCurrency =
                          feeCurrency === 'from' ? fromCurrency : toCurrency;
                        const newCurrency =
                          newFeeCurrency === 'from' ? fromCurrency : toCurrency;

                        // Convert to float, apply exchange rate, convert back to integer
                        const oldFloatAmount = parseFloat(
                          integerToFloat(feeAmount, oldCurrency),
                        );
                        let newFloatAmount: number;

                        if (feeCurrency === 'from' && newFeeCurrency === 'to') {
                          // Converting from fromCurrency to toCurrency
                          // Use the same logic as the main amount conversion
                          newFloatAmount = oldFloatAmount * exchangeRate;
                        } else {
                          // Converting from toCurrency to fromCurrency
                          // Reverse the exchange rate
                          newFloatAmount = oldFloatAmount / exchangeRate;
                        }

                        const newFeeAmount = floatToInteger(
                          newFloatAmount.toString(),
                          newCurrency,
                        );
                        setFeeAmount(newFeeAmount);

                        // Update display if currently editing
                        if (feeAmountEditing) {
                          setFeeAmountDisplay(
                            integerToFloat(newFeeAmount, newCurrency),
                          );
                        }
                      }

                      setFeeCurrency(newFeeCurrency);
                    }}
                  >
                    {feeCurrency === 'from' ? fromCurrency : toCurrency}
                  </Button>
                </View>
                <Text
                  style={{
                    fontSize: 12,
                    color: '#666',
                    marginTop: 8,
                    marginLeft: 8,
                    marginRight: 8,
                    fontStyle: 'italic',
                  }}
                >
                  <Trans>
                    Note: The fee will be added to the selected currency
                    transaction and recorded as a separate split transaction.
                  </Trans>
                </Text>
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
                <Text key={`convert-${fromAmount}-${exchangeRate}`}>
                  <Trans>Convert:</Trans>{' '}
                  {formatFromIntegerAmount(-Math.abs(fromAmount), fromCurrency)}
                  {feeAmount > 0 && feeCurrency === 'from' && (
                    <Text style={{ color: '#666', fontSize: 12 }}>
                      {' '}
                      + {formatFromIntegerAmount(feeAmount, fromCurrency)} fee
                    </Text>
                  )}
                </Text>
                <Text key={`receive-${toAmount}-${exchangeRate}-${fromAmount}`}>
                  <Trans>Receive:</Trans>{' '}
                  {formatFromIntegerAmount(Math.abs(toAmount), toCurrency)}
                  {feeAmount > 0 && feeCurrency === 'to' && (
                    <Text style={{ color: '#666', fontSize: 12 }}>
                      {' '}
                      + {formatFromIntegerAmount(feeAmount, toCurrency)} fee
                    </Text>
                  )}
                </Text>
                <Text>
                  <Trans>Rate:</Trans>{' '}
                  {`1 ${toCurrency} = ${(1 / exchangeRate).toLocaleString()} ${fromCurrency}`}
                </Text>
                {feeAmount > 0 && (
                  <Text>
                    <Trans>Fee:</Trans>{' '}
                    {formatFromIntegerAmount(
                      feeAmount,
                      feeCurrency === 'from' ? fromCurrency : toCurrency,
                    )}{' '}
                    <Text
                      style={{
                        color: '#666',
                        fontSize: 12,
                        fontStyle: 'italic',
                      }}
                    >
                      (added to {feeCurrency === 'from' ? 'from' : 'to'} amount)
                    </Text>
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
