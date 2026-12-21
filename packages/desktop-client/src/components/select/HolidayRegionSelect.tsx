import { useTranslation } from 'react-i18next';

import { getHolidayRegions } from '@actual-app/core/shared/holidays';
import type { HolidayRegion } from '@actual-app/core/shared/holidays';
import { getNormalisedString } from '@actual-app/core/shared/normalisation';
import { partition } from 'es-toolkit/array';

import { Autocomplete } from '#components/autocomplete/Autocomplete';
import { useLanguage } from '#hooks/useLocale';

type HolidayRegionSelectProps = {
  value: string[];
  onChange: (regions: string[]) => void;
};

export function HolidayRegionSelect({
  value,
  onChange,
}: HolidayRegionSelectProps) {
  const { t } = useTranslation();
  const regions = getHolidayRegions(useLanguage());

  // A state's list already covers the national holidays that apply there, so
  // picking the state replaces its country instead of adding to it
  const isWithin = (region: string, parent: string) =>
    region.startsWith(`${parent}-`);

  // The states of a chosen country lead the list, ready to narrow it down
  const [narrower, others] = partition(
    regions.filter(({ id }) => !value.some(region => isWithin(region, id))),
    ({ id }) => value.some(region => isWithin(id, region)),
  );
  const suggestions = [...narrower, ...others];

  return (
    <Autocomplete<HolidayRegion>
      type="multi"
      strict
      closeOnSelect
      value={value}
      suggestions={suggestions}
      filterSuggestions={filterRegions}
      onSelect={ids =>
        onChange(ids.filter(id => !ids.some(other => isWithin(other, id))))
      }
      inputProps={{
        'aria-label': t('Bank holiday regions'),
        placeholder: value.length ? '' : t('Country, state or region'),
      }}
    />
  );
}

/** Matches names, and codes such as `US` or `US-TX`, which come first. */
function filterRegions(regions: HolidayRegion[], search: string) {
  const query = getNormalisedString(search);
  const byCode = regions.filter(({ id }) => id.toLowerCase().startsWith(query));
  const byName = regions.filter(({ name }) =>
    getNormalisedString(name).includes(query),
  );
  return [...new Set([...byCode, ...byName])];
}
