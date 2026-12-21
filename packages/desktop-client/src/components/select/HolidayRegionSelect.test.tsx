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

  it('narrows a state down to the city of the same name', async () => {
    const onChange = await choose(['BR-RJ', 'US-TX'], 'rio de janeiro');
    await vi.waitFor(() =>
      expect(onChange).toHaveBeenCalledWith(['US-TX', 'BR-RJ-RJ']),
    );
  });

  it('narrows a country straight down to a region within a state', async () => {
    const onChange = await choose(['NZ'], 'timaru');
    await vi.waitFor(() =>
      expect(onChange).toHaveBeenCalledWith(['NZ-CAN-TIMARU']),
    );
  });

  it.each(['us', 'united states'])(
    'adds a country back next to its state by typing %s',
    async search => {
      const onChange = await choose(['US-CA'], search);
      await vi.waitFor(() =>
        expect(onChange).toHaveBeenCalledWith(['US-CA', 'US']),
      );
    },
  );

  it('keeps an added country when choosing another state', async () => {
    const onChange = await choose(['US-CA', 'US'], 'texas');
    await vi.waitFor(() =>
      expect(onChange).toHaveBeenCalledWith(['US-CA', 'US', 'US-TX']),
    );
  });

  it('keeps an added country when removing a state', async () => {
    const onChange = await choose(['US', 'US-CA', 'US-TX'], '{Backspace}');
    expect(onChange).toHaveBeenCalledWith(['US', 'US-CA']);
  });
});
