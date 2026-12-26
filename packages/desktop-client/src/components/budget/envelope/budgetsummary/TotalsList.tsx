import type { CSSProperties } from 'react';
import { OverlayArrow } from 'react-aria-components';
import { Trans } from 'react-i18next';

import { AlignedText } from '@actual-app/components/aligned-text';
import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { Tooltip } from '@actual-app/components/tooltip';
import { View } from '@actual-app/components/view';

import {
  EnvelopeCellValue,
  useEnvelopeSheetValue,
} from '#components/budget/envelope/EnvelopeBudgetComponents';
import { CellValueText } from '#components/spreadsheet/CellValue';
import { useFormat } from '#hooks/useFormat';
import type { FormatType } from '#hooks/useFormat';
import { envelopeBudget } from '#spreadsheet/bindings';

import {
  ToBudgetLineCurrencies,
  useHasToBudgetCurrencies,
  useToBudgetLabels,
} from './ToBudgetCurrencies';

/**
 * Creates a formatter that displays values with explicit +/- signs.
 * Uses Math.abs to avoid double-negative display (e.g., "--$0.00").
 *
 * @param format - The format function from useFormat hook
 * @param invert - If true, shows '-' for positive and '+' for negative
 */
function makeSignedFormatter(
  format: ReturnType<typeof useFormat>,
  invert = false,
) {
  return (value: number, type?: FormatType) => {
    const v = format(Math.abs(value), type);
    if (value === 0) return v;
    const isPositive = value > 0;
    return invert
      ? isPositive
        ? '-' + v
        : '+' + v
      : isPositive
        ? '+' + v
        : '-' + v;
  };
}

// Points from a popup beside a line to that line
function LineArrow() {
  return (
    // Its position leaves out the tooltip's 2px border
    <OverlayArrow style={{ marginTop: -2 }}>
      {({ placement }) => (
        <svg
          width={14}
          height={18}
          style={{
            display: 'block',
            fill: theme.tooltipBackground,
            stroke: theme.tooltipBorder,
            strokeWidth: 2,
            transform: placement === 'left' ? 'scaleX(-1)' : undefined,
          }}
        >
          <path d="M14 1 L2 9 L14 17" />
        </svg>
      )}
    </OverlayArrow>
  );
}

type TotalsListProps = {
  month: string;
  prevMonthName: string;
  style?: CSSProperties;
};

export function TotalsList({ month, prevMonthName, style }: TotalsListProps) {
  const format = useFormat();
  const signedFormatter = makeSignedFormatter(format);
  const invertedSignedFormatter = makeSignedFormatter(format, true);
  const fxChanges = useEnvelopeSheetValue(envelopeBudget.fxChanges) ?? 0;
  const fxIncomplete = Boolean(
    useEnvelopeSheetValue(envelopeBudget.fxIncomplete),
  );
  const labels = useToBudgetLabels(prevMonthName, fxIncomplete);
  const hasCurrencies = useHasToBudgetCurrencies();

  const lines = [
    {
      line: 'available',
      binding: envelopeBudget.incomeAvailable,
      details: (
        <>
          <AlignedText
            left="Income:"
            right={
              <EnvelopeCellValue
                binding={envelopeBudget.totalIncome}
                type="financial"
              />
            }
          />
          <AlignedText
            left="From Last Month:"
            right={
              <EnvelopeCellValue
                binding={envelopeBudget.fromLastMonth}
                type="financial"
              />
            }
          />
        </>
      ),
    },
    {
      line: 'fx',
      binding: envelopeBudget.fxChanges,
      formatter: signedFormatter,
      hidden: fxChanges === 0 && !fxIncomplete,
      details: fxIncomplete && (
        <Trans>
          Some exchange rates are missing. Add or fetch rates in Settings to
          update FX changes.
        </Trans>
      ),
    },
    {
      line: 'overspent',
      binding: envelopeBudget.lastMonthOverspent,
      formatter: signedFormatter,
    },
    {
      line: 'budgeted',
      binding: envelopeBudget.totalBudgeted,
      formatter: signedFormatter,
    },
    {
      line: 'next',
      binding: envelopeBudget.forNextMonth,
      formatter: invertedSignedFormatter,
    },
  ] as const;

  return (
    <View
      style={{
        display: 'grid',
        gridTemplateColumns: 'minmax(50px, auto) auto',
        columnGap: 10,
        lineHeight: 1.5,
        justifyContent: 'center',
        ...styles.smallText,
        ...style,
      }}
    >
      {lines.map(({ line, binding, ...row }) => {
        if ('hidden' in row && row.hidden) return null;
        const details = 'details' in row && row.details;
        return (
          <Tooltip
            key={line}
            style={{
              ...styles.tooltip,
              lineHeight: 1.5,
              padding: '6px 10px',
              // The arrow sits outside the box
              overflow: 'visible',
            }}
            placement={hasCurrencies ? 'right' : 'bottom'}
            offset={hasCurrencies ? 16 : 0}
            wrapperStyle={{
              display: 'grid',
              gridColumn: '1 / -1',
              gridTemplateColumns: 'subgrid',
            }}
            triggerProps={{ isDisabled: !details && !hasCurrencies }}
            content={
              <>
                {hasCurrencies && <LineArrow />}
                <View style={{ gap: 6 }}>
                  {details && <View>{details}</View>}
                  {hasCurrencies && (
                    <ToBudgetLineCurrencies month={month} line={line} />
                  )}
                </View>
              </>
            }
          >
            <EnvelopeCellValue binding={binding} type="financial">
              {props => (
                <CellValueText
                  {...props}
                  style={{ textAlign: 'right', fontWeight: 600 }}
                  formatter={'formatter' in row ? row.formatter : undefined}
                />
              )}
            </EnvelopeCellValue>
            <Text
              style={
                line === 'fx' && fxIncomplete
                  ? { color: theme.warningText }
                  : undefined
              }
            >
              {labels[line]}
            </Text>
          </Tooltip>
        );
      })}
    </View>
  );
}
