import { Trans, useTranslation } from 'react-i18next';

import { SvgAlertTriangle } from '@actual-app/components/icons/v2';
import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { Tooltip } from '@actual-app/components/tooltip';
import { View } from '@actual-app/components/view';
import { toRecurConfig } from '@actual-app/core/server/importers/wallos';
import { format as monthUtilFormat } from '@actual-app/core/shared/months';

import { AccountAutocomplete } from '#components/autocomplete/AccountAutocomplete';
import { PayeeAutocomplete } from '#components/autocomplete/PayeeAutocomplete';
import {
  Cell,
  Field,
  Row,
  SelectCell,
  Table,
  TableHeader,
} from '#components/table';
import { useDateFormat } from '#hooks/useDateFormat';
import { useFormat } from '#hooks/useFormat';
import { useLocale } from '#hooks/useLocale';
import { useSelectedDispatch, useSelectedItems } from '#hooks/useSelected';
import { getRecurringDescription } from '#util/schedule';

import { ROW_HEIGHT } from './SchedulesTable';
import { wallosPayeeName } from './wallosImport';
import type { ImportedSubscription } from './wallosImport';

/**
 * Props for the ImportWallosTable component.
 */
type ImportWallosTableProps = {
  /** Array of subscriptions to display */
  subscriptions: ImportedSubscription[];
  /** When true, Notes maps to schedule name and subscription name to payee */
  swapNameAndPayee: boolean;
  /** Callback when account selection changes */
  onAccountChange: (subId: string, accountId: string | null) => void;
  /** Callback when payee selection changes */
  onPayeeChange: (
    subId: string,
    payeeId: string | null,
    payeeName: string | null,
  ) => void;
};

/**
 * Table component for displaying and selecting Wallos subscriptions to import.
 *
 * Features:
 * - Multi-select with checkboxes
 * - Per-row account and payee selection
 * - Duplicate warning indicators
 * - Recurrence and amount display
 * - Highlights rows missing required account selection
 */
export function ImportWallosTable({
  subscriptions,
  swapNameAndPayee,
  onAccountChange,
  onPayeeChange,
}: ImportWallosTableProps) {
  const { t } = useTranslation();
  const selectedItems = useSelectedItems();
  const dispatchSelected = useSelectedDispatch();
  const dateFormat = useDateFormat() || 'MM/dd/yyyy';
  const locale = useLocale();
  const format = useFormat();

  function renderItem({ item }: { item: ImportedSubscription }) {
    const selected = selectedItems.has(item.id);
    const recurDescription = getRecurringDescription(
      toRecurConfig(item),
      dateFormat,
      locale,
    );

    return (
      <Row
        height={ROW_HEIGHT}
        inset={15}
        onClick={e => {
          dispatchSelected({
            type: 'select',
            id: item.id,
            isRangeSelect: e.shiftKey,
          });
        }}
        style={{
          borderColor: selected ? theme.tableBorderSelected : theme.tableBorder,
          cursor: 'pointer',
          color: selected
            ? theme.tableRowBackgroundHighlightText
            : theme.tableText,
          backgroundColor: selected
            ? theme.tableRowBackgroundHighlight
            : theme.tableBackground,
          ':hover': {
            backgroundColor: theme.tableRowBackgroundHover,
            color: theme.tableText,
          },
        }}
      >
        <SelectCell
          exposed
          focused={false}
          selected={selected}
          onSelect={e => {
            dispatchSelected({
              type: 'select',
              id: item.id,
              isRangeSelect: e.shiftKey,
            });
          }}
        />
        <Field
          width={150}
          title={[
            swapNameAndPayee
              ? item.name && `Subscription (payee): ${item.name}`
              : item.name && `Subscription: ${item.name}`,
            swapNameAndPayee
              ? item.notes?.trim() && `Notes (schedule): ${item.notes.trim()}`
              : item.notes?.trim() && `Notes (payee): ${item.notes.trim()}`,
            item.paymentMethod && `Payment Method: ${item.paymentMethod}`,
          ]
            .filter(Boolean)
            .join('\n')}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            {selected && item.isDuplicate && (
              <Tooltip content={t('Potential duplicate schedule')}>
                <SvgAlertTriangle
                  style={{
                    width: 16,
                    height: 16,
                    color: theme.warningText,
                    flexShrink: 0,
                  }}
                />
              </Tooltip>
            )}
            <Text style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {item.scheduleName}
            </Text>
          </View>
        </Field>
        <Cell
          width={150}
          style={{ padding: '5px' }}
          name="payee"
          plain
          onClick={e => e.stopPropagation()}
        >
          <PayeeAutocomplete
            value={item.selectedPayeeId}
            clearOnBlur
            showMakeTransfer={false}
            inputProps={{
              placeholder: wallosPayeeName(item, swapNameAndPayee),
            }}
            onSelect={(payeeId: string) =>
              onPayeeChange(item.id, payeeId, null)
            }
          />
        </Cell>
        <Cell
          width={150}
          style={{
            padding: '5px',
            border:
              selected && !item.selectedAccountId
                ? `1px solid ${theme.warningBorder}`
                : '',
            borderRadius: 4,
          }}
          name="account"
          plain
          onClick={e => e.stopPropagation()}
        >
          <AccountAutocomplete
            value={item.selectedAccountId}
            includeClosedAccounts={false}
            onSelect={(accountId: string) =>
              onAccountChange(item.id, accountId)
            }
          />
        </Cell>
        <Field width="auto" title={recurDescription} style={{ flex: 1 }}>
          {recurDescription}
        </Field>
        <Field width={90}>
          {monthUtilFormat(item.nextPaymentDate, dateFormat)}
        </Field>
        <Cell
          width={80}
          plain
          style={{
            textAlign: 'right',
            padding: '0 5px',
            ...styles.tnum,
          }}
          name="amount"
        >
          <Text
            style={{
              color: item.amount > 0 ? theme.noticeTextLight : theme.tableText,
              ...styles.smallText,
            }}
          >
            {format(Math.abs(item.amount), 'financial')}
          </Text>
        </Cell>
      </Row>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <TableHeader height={ROW_HEIGHT} inset={15}>
        <SelectCell
          exposed
          focused={false}
          selected={selectedItems.size > 0}
          onSelect={e =>
            dispatchSelected({ type: 'select-all', isRangeSelect: e.shiftKey })
          }
        />
        <Field width={150}>
          <Trans>Name</Trans>
        </Field>
        <Field width={150}>
          <Trans>Payee</Trans>
        </Field>
        <Field width={150}>
          <Trans>Account</Trans>
        </Field>
        <Field width="auto" style={{ flex: 1 }}>
          <Trans>When</Trans>
        </Field>
        <Field width={90}>
          <Trans>Next</Trans>
        </Field>
        <Field width={80} style={{ textAlign: 'right' }}>
          <Trans>Amount</Trans>
        </Field>
      </TableHeader>
      <Table
        rowHeight={ROW_HEIGHT}
        style={{
          flex: 1,
          backgroundColor: 'transparent',
        }}
        items={subscriptions}
        isSelected={id => selectedItems.has(String(id))}
        renderItem={renderItem}
        renderEmpty={t('No subscriptions found')}
      />
    </View>
  );
}
