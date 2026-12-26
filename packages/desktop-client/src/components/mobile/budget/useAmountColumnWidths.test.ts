import { fitAmountColumns } from './useAmountColumnWidths';

describe('fitAmountColumns', () => {
  it('keeps the default columns when the amounts are short', () => {
    expect(fitAmountColumns([50, 60, 50], 400)).toEqual([80, 80, 80]);
  });

  it('widens only the columns that need it', () => {
    expect(fitAmountColumns([100, 100, 60], 400)).toEqual([100, 100, 80]);
  });

  it('narrows short columns before shrinking long amounts', () => {
    expect(fitAmountColumns([115, 115, 65], 400)).toEqual([115, 115, 65]);
  });

  it('keeps a fifth of the screen for names', () => {
    expect(fitAmountColumns([200, 200, 200], 400)).toEqual([100, 100, 100]);
  });
});
