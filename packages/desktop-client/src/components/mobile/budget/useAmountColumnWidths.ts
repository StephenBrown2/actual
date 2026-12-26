import { useLayoutEffect, useRef } from 'react';

import { css } from '@emotion/css';

export const amountColumns = ['budgeted', 'spent', 'balance'] as const;
export type AmountColumn = (typeof amountColumns)[number];

// Pill padding plus the gap to the next column
const PADDING = 11;
// Goal progress ring and its gap
const RING_WIDTH = 18;

/**
 * Fits each amount column to its longest amount, taking the room from the
 * name column. Amounts only shrink once names are down to 20% of the screen.
 */
export function fitAmountColumns(needed: number[], screenWidth: number) {
  const sum = (widths: number[]) => widths.reduce((a, b) => a + b, 0);
  const room = screenWidth * 0.75;
  const roomy = needed.map(width => Math.max(width, screenWidth * 0.2));
  if (sum(roomy) <= room) {
    return roomy;
  }
  const scale = Math.min(1, room / sum(needed));
  return needed.map(width => width * scale);
}

// Set per row, so that a row with a long amount shrinks as a whole
const amountsClassName = css({
  '& [data-amount-column] span': {
    fontSize: 'var(--amount-font-size, 12px) !important',
  },
});

/** Sets the `--budget-*-width` variables that `getColumnWidth` reads. */
export function useAmountColumnWidths(enabled: boolean) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const root = ref.current;
    if (!root || !enabled) {
      return;
    }

    const range = document.createRange();

    const update = () => {
      const elements = [
        ...root.querySelectorAll<HTMLElement>('[data-amount-column]'),
      ];
      elements.forEach(element =>
        element.parentElement?.style.removeProperty('--amount-font-size'),
      );

      const cells = elements.map(element => {
        let width = 0;
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          range.selectNodeContents(walker.currentNode);
          width = Math.max(width, range.getBoundingClientRect().width);
        }
        return {
          row: element.parentElement,
          column: element.dataset.amountColumn,
          width: Math.ceil(width),
          extra:
            PADDING + (element.querySelector('[role="img"]') ? RING_WIDTH : 0),
        };
      });

      const widths = fitAmountColumns(
        amountColumns.map(column =>
          Math.max(
            0,
            ...cells
              .filter(cell => cell.column === column)
              .map(cell => cell.width + cell.extra),
          ),
        ),
        window.innerWidth,
      );
      const rowScales = new Map<HTMLElement | null, number>();
      amountColumns.forEach((column, i) => {
        root.style.setProperty(`--budget-${column}-width`, `${widths[i]}px`);
        for (const { row, width, extra } of cells.filter(
          cell => cell.column === column,
        )) {
          const scale = (widths[i] - extra) / width;
          rowScales.set(row, Math.min(rowScales.get(row) ?? 1, scale));
        }
      });
      rowScales.forEach((scale, row) => {
        if (scale < 1) {
          row?.style.setProperty('--amount-font-size', `${12 * scale}px`);
        }
      });
    };

    update();
    void document.fonts.ready.then(update);
    const observer = new MutationObserver(update);
    observer.observe(root, {
      childList: true,
      characterData: true,
      subtree: true,
    });
    window.addEventListener('resize', update);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [enabled]);

  return { ref, className: enabled ? amountsClassName : undefined };
}
