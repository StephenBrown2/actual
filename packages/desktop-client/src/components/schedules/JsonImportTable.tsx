import { useCallback } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { SvgAlertTriangle, SvgCheck } from '@actual-app/components/icons/v2';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { Tooltip } from '@actual-app/components/tooltip';
import { View } from '@actual-app/components/view';
import { format as monthUtilFormat } from '@actual-app/core/shared/months';
import type { ScheduleEntity } from '@actual-app/core/types/models';

import { Field, Row, SelectCell, Table, TableHeader } from '#components/table';
import { useSelectedDispatch, useSelectedItems } from '#hooks/useSelected';

import { ROW_HEIGHT, ScheduleAmountCell } from './SchedulesTable';

export type JsonScheduleRow = {
  id: string;
  index: number;
  name: string | null;
  payee: string | null;
  account: string | null;
  nextDate: string | null;
  amount: ScheduleEntity['_amount'] | null;
  amountOp: ScheduleEntity['_amountOp'] | null;
  isRecurring: boolean;
  isDuplicate: boolean;
};

export function JsonImportTable({
  rows,
  dateFormat,
}: {
  rows: JsonScheduleRow[];
  dateFormat: string;
}) {
  const { t } = useTranslation();
  const dispatchSelected = useSelectedDispatch();
  const selectedItems = useSelectedItems();

  const renderItem = useCallback(
    ({ item }: { item: JsonScheduleRow }) => {
      const selected = selectedItems.has(item.id);
      const nameLabel = item.name?.trim() || t('(unnamed schedule)');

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
            borderColor: selected
              ? theme.tableBorderSelected
              : theme.tableBorder,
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
            width="flex"
            name="name"
            truncate={false}
            style={{ minWidth: 0 }}
          >
            <View
              style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
            >
              {selected && item.isDuplicate && (
                <Tooltip
                  content={t(
                    'This name matches an existing schedule. If imported, the schedule will be renamed "{{nameLabel}} (N)".',
                    { nameLabel },
                  )}
                >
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
              <Text
                style={{
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {nameLabel}
              </Text>
            </View>
          </Field>
          <Field
            width="flex"
            name="payee"
            truncate={false}
            style={{ minWidth: 0 }}
          >
            <Text
              style={{
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                ...(item.payee == null
                  ? { color: theme.buttonNormalDisabledText }
                  : null),
              }}
            >
              {item.payee ?? t('None')}
            </Text>
          </Field>
          <Field
            width="flex"
            name="account"
            truncate={false}
            style={{ minWidth: 0 }}
          >
            <Text
              style={{
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                ...(item.account == null
                  ? { color: theme.buttonNormalDisabledText }
                  : null),
              }}
            >
              {item.account ?? t('None')}
            </Text>
          </Field>
          <Field width={110} name="date" truncate={false}>
            {item.nextDate ? monthUtilFormat(item.nextDate, dateFormat) : null}
          </Field>
          {item.amount != null && item.amountOp != null ? (
            <ScheduleAmountCell amount={item.amount} op={item.amountOp} />
          ) : (
            <Field
              width={100}
              truncate={false}
              style={{ textAlign: 'right' }}
            />
          )}
          <Field width={80} style={{ textAlign: 'center' }}>
            {item.isRecurring && <SvgCheck style={{ width: 13, height: 13 }} />}
          </Field>
        </Row>
      );
    },
    [dateFormat, dispatchSelected, selectedItems, t],
  );

  return (
    <View style={{ flex: 1, minHeight: 200 }}>
      <TableHeader height={ROW_HEIGHT} inset={15}>
        <SelectCell
          exposed
          focused={false}
          selected={selectedItems.size > 0}
          onSelect={e =>
            dispatchSelected({
              type: 'select-all',
              isRangeSelect: e.shiftKey,
            })
          }
        />
        <Field width="flex">
          <Trans>Name</Trans>
        </Field>
        <Field width="flex">
          <Trans>Payee</Trans>
        </Field>
        <Field width="flex">
          <Trans>Account</Trans>
        </Field>
        <Field width={110}>
          <Trans>Next date</Trans>
        </Field>
        <Field width={100} style={{ textAlign: 'right' }}>
          <Trans>Amount</Trans>
        </Field>
        <Field width={80} style={{ textAlign: 'center' }}>
          <Trans>Recurring</Trans>
        </Field>
      </TableHeader>
      <Table
        rowHeight={ROW_HEIGHT}
        style={{
          flex: 1,
          backgroundColor: 'transparent',
        }}
        items={rows}
        isSelected={id => selectedItems.has(String(id))}
        renderItem={renderItem}
        renderEmpty={t('No schedules in file')}
      />
    </View>
  );
}
