import { useRef } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { SvgAdd, SvgSubtract } from '@actual-app/components/icons/v0';
import { Menu } from '@actual-app/components/menu';
import { Select } from '@actual-app/components/select';
import { SpaceBetween } from '@actual-app/components/space-between';
import { View } from '@actual-app/components/view';
import {
  getHolidayCountries,
  getHolidayRegions,
  getHolidayStates,
  holidayRegionCode,
} from '@actual-app/core/shared/holidays';

import { Checkbox } from '#components/forms';
import { useLanguage } from '#hooks/useLocale';

type HolidayRegionsSelectProps = {
  regions: string[];
  onChange: (regions: string[]) => void;
};

/** Chooses the regions whose bank holidays a schedule moves off, like weekends. */
export function HolidayRegionsSelect({
  regions,
  onChange,
}: HolidayRegionsSelectProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const lang = language.split('-')[0];
  const countryOptions = sortedOptions(getHolidayCountries(lang));
  const addButtonRef = useRef<HTMLButtonElement>(null);

  function update(idx: number, code: string) {
    onChange(regions.map((region, i) => (i === idx ? code : region)));
  }

  return (
    <View style={{ paddingLeft: 20 }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          userSelect: 'none',
        }}
      >
        <Checkbox
          id="form_skipholidays"
          checked={regions.length > 0}
          onChange={e =>
            onChange(e.target.checked ? [defaultCountry(language)] : [])
          }
        />
        <label htmlFor="form_skipholidays">
          <Trans>and bank holidays in</Trans>
        </label>
      </View>
      {regions.length > 0 && (
        <SpaceBetween
          direction="vertical"
          gap={5}
          style={{ marginTop: 5, alignItems: 'flex-start' }}
        >
          {regions.map((region, idx) => {
            const [country, state, subRegion] = region.split('-');
            const stateOptions = sortedOptions(getHolidayStates(country, lang));
            const subRegionOptions = state
              ? sortedOptions(getHolidayRegions(country, state, lang))
              : [];

            return (
              <View
                key={idx}
                style={{
                  flexDirection: 'row',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <Select
                  aria-label={t('Country')}
                  options={countryOptions}
                  value={country}
                  onChange={value => update(idx, value)}
                />
                {stateOptions.length > 0 && (
                  <Select
                    aria-label={t('State or province')}
                    options={[
                      ['', t('Nationwide')],
                      Menu.line,
                      ...stateOptions,
                    ]}
                    value={state ?? ''}
                    onChange={value =>
                      update(idx, holidayRegionCode(country, value))
                    }
                  />
                )}
                {subRegionOptions.length > 0 && (
                  <Select
                    aria-label={t('Region')}
                    options={[
                      ['', t('All regions')],
                      Menu.line,
                      ...subRegionOptions,
                    ]}
                    value={subRegion ?? ''}
                    onChange={value =>
                      update(idx, holidayRegionCode(country, state, value))
                    }
                  />
                )}
                {/* The last region goes by unticking the checkbox instead. */}
                {regions.length > 1 && (
                  <Button
                    variant="bare"
                    aria-label={t('Remove holiday region')}
                    style={{ padding: 7 }}
                    onPress={() => {
                      // A focused button that unmounts sends the popover's
                      // focus to the start date, which opens its calendar.
                      addButtonRef.current?.focus();
                      onChange(regions.filter((_, i) => i !== idx));
                    }}
                  >
                    <SvgSubtract style={{ width: 8, height: 8 }} />
                  </Button>
                )}
              </View>
            );
          })}
          {/* Outside the rows so it stays mounted, and focused, as they change. */}
          <Button
            ref={addButtonRef}
            variant="bare"
            onPress={() =>
              onChange([...regions, regions[regions.length - 1].split('-')[0]])
            }
          >
            <SvgAdd style={{ width: 10, height: 10, marginRight: 5 }} />
            <Trans>Add region</Trans>
          </Button>
        </SpaceBetween>
      )}
    </View>
  );
}

/** The holiday country that matches the user's language, e.g. `en-GB` → GB. */
function defaultCountry(language: string) {
  let region: string | undefined;
  try {
    region = new Intl.Locale(language).maximize().region;
  } catch {
    // An unparseable language preference falls through to the default.
  }
  return region && getHolidayCountries()?.[region] ? region : 'US';
}

function sortedOptions(names: Record<string, string> | undefined) {
  return Object.entries(names ?? {}).sort(([, a], [, b]) => a.localeCompare(b));
}
