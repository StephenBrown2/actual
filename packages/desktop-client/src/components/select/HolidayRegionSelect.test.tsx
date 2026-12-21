import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { TestProviders } from '#mocks';

import { HolidayRegionSelect } from './HolidayRegionSelect';

async function choose(value: string[], search: string) {
  const onChange = vi.fn();
  render(<HolidayRegionSelect value={value} onChange={onChange} />, {
    wrapper: TestProviders,
  });
  await userEvent.type(
    screen.getByLabelText('Bank holiday regions'),
    `${search}{Enter}`,
  );
  return onChange;
}

describe('HolidayRegionSelect', () => {
  it('finds a country by its code', async () => {
    const onChange = await choose([], 'us');
    await vi.waitFor(() => expect(onChange).toHaveBeenCalledWith(['US']));
  });

  it('narrows a country down to the chosen state', async () => {
    const onChange = await choose(['US', 'GB'], 'texas');
    await vi.waitFor(() =>
      expect(onChange).toHaveBeenCalledWith(['GB', 'US-TX']),
    );
  });
});
