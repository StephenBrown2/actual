import { useCallback, useMemo, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button, ButtonWithLoading } from '@actual-app/components/button';
import { Paragraph } from '@actual-app/components/paragraph';
import { SpaceBetween } from '@actual-app/components/space-between';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import { sendCatch } from '@actual-app/core/platform/client/connection';
import type { ScheduleTransferPayload } from '@actual-app/core/server/schedules/app';
import { q } from '@actual-app/core/shared/query';
import {
  extractScheduleConds,
  getNextDate,
  scheduleIsRecurring,
} from '@actual-app/core/shared/schedules';
import type { ScheduleEntity } from '@actual-app/core/types/models';

import { Modal, ModalCloseButton, ModalHeader } from '#components/common/Modal';
import { JsonImportTable } from '#components/schedules/JsonImportTable';
import type { JsonScheduleRow } from '#components/schedules/JsonImportTable';
import { useDateFormat } from '#hooks/useDateFormat';
import { useSchedules } from '#hooks/useSchedules';
import { SelectedProvider, useSelected } from '#hooks/useSelected';

type TransferSchedule = ScheduleTransferPayload['schedules'][number];

function conditionScalarToDisplay(value: unknown): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed || null;
  }
  if (Array.isArray(value)) {
    const parts = value.filter(v => typeof v === 'string') as string[];
    if (parts.length === 0) {
      return null;
    }
    return parts.join(', ');
  }
  return null;
}

function extractPreviewFromTransferItem(
  item: TransferSchedule,
): Pick<
  JsonScheduleRow,
  'payee' | 'account' | 'nextDate' | 'amount' | 'amountOp' | 'isRecurring'
> {
  const conditions = Array.isArray(item.rule?.conditions)
    ? item.rule.conditions
    : [];

  const {
    payee,
    account,
    amount: amountCond,
    date: dateCond,
  } = extractScheduleConds(conditions);

  let nextDate: string | null = null;
  let isRecurring = false;
  if (dateCond) {
    try {
      nextDate = getNextDate(dateCond);
    } catch {
      nextDate = null;
    }
    try {
      isRecurring = scheduleIsRecurring(dateCond);
    } catch {
      isRecurring = false;
    }
  }

  const payeeStr = payee
    ? conditionScalarToDisplay((payee as { value?: unknown }).value)
    : null;
  const accountStr = account
    ? conditionScalarToDisplay((account as { value?: unknown }).value)
    : null;

  let amount: ScheduleEntity['_amount'] | null = null;
  let amountOp: ScheduleEntity['_amountOp'] | null = null;
  if (
    amountCond &&
    typeof amountCond === 'object' &&
    amountCond != null &&
    'op' in amountCond &&
    'value' in amountCond
  ) {
    const op = (amountCond as { op: string }).op;
    const val = (amountCond as { value: unknown }).value;
    if (op === 'is' && typeof val === 'number') {
      amount = val;
      amountOp = 'is';
    } else if (op === 'isapprox' && typeof val === 'number') {
      amount = val;
      amountOp = 'isapprox';
    } else if (
      op === 'isbetween' &&
      val &&
      typeof val === 'object' &&
      val != null &&
      'num1' in val &&
      'num2' in val
    ) {
      amount = val as { num1: number; num2: number };
      amountOp = 'isbetween';
    }
  }

  return {
    payee: payeeStr,
    account: accountStr,
    nextDate,
    amount,
    amountOp,
    isRecurring,
  };
}

function normalizeScheduleName(name: string | null | undefined): string | null {
  if (typeof name !== 'string') {
    return null;
  }
  const trimmed = name.trim().toLowerCase();
  return trimmed || null;
}

/** First `Name (k)` whose normalized form is not in `reservedNormalizedNames`. */
function withDuplicateNameSuffix(
  trimmedName: string,
  reservedNormalizedNames: Set<string>,
): string {
  let k = 1;
  while (k < 10000) {
    const candidate = `${trimmedName} (${k})`;
    const norm = normalizeScheduleName(candidate);
    if (norm && !reservedNormalizedNames.has(norm)) {
      return candidate;
    }
    k += 1;
  }
  return `${trimmedName} (${k})`;
}

/** Resolved names for import only (budget + cross-selected conflicts). */
function buildImportNameOverrides(
  selectedRows: JsonScheduleRow[],
  existingNormalizedNames: Set<string>,
): Record<number, string> {
  const reserved = new Set(existingNormalizedNames);
  const out: Record<number, string> = {};
  const sorted = [...selectedRows].sort((a, b) => a.index - b.index);

  for (const row of sorted) {
    const trimmed = typeof row.name === 'string' ? row.name.trim() : '';
    if (!trimmed) {
      continue;
    }
    const norm = normalizeScheduleName(trimmed);
    if (!norm) {
      continue;
    }

    if (reserved.has(norm)) {
      const resolved = withDuplicateNameSuffix(trimmed, reserved);
      out[row.index] = resolved;
      const resolvedNorm = normalizeScheduleName(resolved);
      if (resolvedNorm) {
        reserved.add(resolvedNorm);
      }
    } else {
      reserved.add(norm);
    }
  }

  return out;
}

function buildRows(
  payload: ScheduleTransferPayload,
  existingNames: Set<string>,
): JsonScheduleRow[] {
  return payload.schedules.map((item, index) => {
    const name = typeof item.name === 'string' ? item.name : null;
    const trimmed = typeof item.name === 'string' ? item.name.trim() : '';
    const normalized = normalizeScheduleName(trimmed || null);
    const isDuplicate = normalized != null && existingNames.has(normalized);

    const preview = extractPreviewFromTransferItem(item);
    return {
      id: `json-schedule-row-${index}`,
      index,
      name,
      ...preview,
      isDuplicate,
    };
  });
}

export function ImportSchedulesJsonModal() {
  const { t } = useTranslation();
  const dateFormat = useDateFormat() || 'MM/dd/yyyy';
  const [filepath, setFilepath] = useState<string | null>(null);
  const [parsedPayload, setParsedPayload] =
    useState<ScheduleTransferPayload | null>(null);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const schedulesQuery = useMemo(() => q('schedules').select('*'), []);
  const { schedules } = useSchedules({ query: schedulesQuery });

  const existingNames = useMemo(() => {
    const set = new Set<string>();
    for (const s of schedules) {
      const n = normalizeScheduleName(s.name);
      if (n) {
        set.add(n);
      }
    }
    return set;
  }, [schedules]);

  const rows = useMemo(() => {
    if (!parsedPayload) {
      return [];
    }
    return buildRows(parsedPayload, existingNames);
  }, [parsedPayload, existingNames]);

  const selectedInst = useSelected<JsonScheduleRow>(
    'schedules-json-import',
    rows,
    [],
  );

  const parseFile = async (path: string) => {
    setParsing(true);
    setError(null);
    try {
      const response = await sendCatch('schedule/parse-import-json', {
        filepath: path,
      });
      if (response.error) {
        setError(response.error.message ?? t('Could not read schedule file.'));
        setParsedPayload(null);
        setFilepath(null);
        return;
      }

      const data = response.data;
      if (!data) {
        setError(t('Could not read schedule file.'));
        setParsedPayload(null);
        setFilepath(null);
        return;
      }

      if (typeof data === 'object' && data != null && 'error' in data) {
        setError(
          typeof (data as { error: unknown }).error === 'string'
            ? (data as { error: string }).error
            : t('Could not read schedule file.'),
        );
        setParsedPayload(null);
        setFilepath(null);
        return;
      }

      const payload = data as ScheduleTransferPayload;
      setFilepath(path);
      setParsedPayload(payload);
    } finally {
      setParsing(false);
    }
  };

  const handleFileSelect = async () => {
    setError(null);
    try {
      const openFileDialog = window.Actual?.openFileDialog;
      if (!openFileDialog) {
        setError(t('File selection is not available in this environment.'));
        return;
      }
      const filepaths = await openFileDialog({
        properties: ['openFile'],
        filters: [{ name: 'json', extensions: ['json'] }],
      });
      if (!filepaths || filepaths.length === 0) {
        return;
      }
      await parseFile(filepaths[0]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t('Failed to read schedule file.'),
      );
    }
  };

  const handleImport = useCallback(
    async (close: () => void) => {
      if (!filepath || selectedInst.items.size === 0) {
        return;
      }

      const indices = rows
        .filter(r => selectedInst.items.has(r.id))
        .map(r => r.index)
        .sort((a, b) => a - b);

      setImporting(true);
      setError(null);
      try {
        const selectedRows = rows.filter(r => selectedInst.items.has(r.id));
        const scheduleNamesByIndex = buildImportNameOverrides(
          selectedRows,
          existingNames,
        );

        const response = await sendCatch('schedule/import-json', {
          filepath,
          scheduleIndices: indices,
          ...(Object.keys(scheduleNamesByIndex).length > 0
            ? { scheduleNamesByIndex }
            : {}),
        });

        if (response.error) {
          setError(response.error.message ?? t('Import failed.'));
          return;
        }

        const result = response.data;
        if (result && typeof result === 'object' && 'error' in result) {
          setError(
            typeof (result as { error: unknown }).error === 'string'
              ? (result as { error: string }).error
              : t('Import failed.'),
          );
          return;
        }

        if (!result || !('imported' in result)) {
          setError(t('Import failed.'));
          return;
        }

        const errs = result.errors ?? [];
        if (errs.length > 0) {
          const firstError = errs[0];
          setError(
            t(
              'Imported {{imported}}, skipped {{skipped}}. First issue ({{scheduleName}}): {{message}}',
              {
                imported: result.imported ?? 0,
                skipped: result.skipped ?? 0,
                scheduleName: firstError.scheduleName || t('unnamed schedule'),
                message: firstError.message,
              },
            ),
          );
          return;
        }

        close();
      } catch (err) {
        setError(
          err instanceof Error ? err.message : t('Failed to import schedules.'),
        );
      } finally {
        setImporting(false);
      }
    },
    [existingNames, filepath, rows, selectedInst.items, t],
  );

  return (
    <Modal
      name="import-schedules-json"
      containerProps={{ style: { width: 900, height: 560 } }}
    >
      {({ state }) => (
        <>
          <ModalHeader
            title={t('Import schedules from JSON')}
            rightContent={<ModalCloseButton onPress={() => state.close()} />}
          />

          {!parsedPayload ? (
            <View
              style={{
                flex: 1,
                justifyContent: 'center',
                alignItems: 'center',
              }}
            >
              <View
                style={{
                  alignSelf: 'center',
                  width: '100%',
                  maxWidth: 480,
                  marginBottom: 20,
                }}
              >
                <Paragraph style={{ marginBottom: 12 }}>
                  <Trans>
                    Choose a schedules export file (.json) from this or another
                    budget. You will be able to pick which schedules to import
                    on the next step.
                  </Trans>
                </Paragraph>
              </View>
              <ButtonWithLoading
                variant="primary"
                isLoading={parsing}
                onPress={() => void handleFileSelect()}
              >
                <Trans>Select file</Trans>
              </ButtonWithLoading>
              {error && (
                <Text style={{ color: theme.errorText, marginTop: 15 }}>
                  {error}
                </Text>
              )}
            </View>
          ) : (
            <>
              <Paragraph style={{ marginBottom: 10 }}>
                <Trans>
                  Select the schedules to import. Rows flagged with a warning
                  may match an existing schedule name in this budget.
                </Trans>
              </Paragraph>

              <SelectedProvider instance={selectedInst}>
                <JsonImportTable rows={rows} dateFormat={dateFormat} />
              </SelectedProvider>

              {error && (
                <Text style={{ color: theme.errorText, marginTop: 10 }}>
                  {error}
                </Text>
              )}

              <SpaceBetween
                style={{
                  paddingTop: 16,
                  paddingBottom: 0,
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <Button onPress={() => void handleFileSelect()}>
                  <Trans>Select different file</Trans>
                </Button>
                <ButtonWithLoading
                  variant="primary"
                  isLoading={importing}
                  isDisabled={selectedInst.items.size === 0}
                  onPress={() => void handleImport(() => state.close())}
                >
                  <Trans>Import selected</Trans>
                </ButtonWithLoading>
              </SpaceBetween>
            </>
          )}
        </>
      )}
    </Modal>
  );
}
