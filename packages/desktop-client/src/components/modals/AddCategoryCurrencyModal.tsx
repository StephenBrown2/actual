import { useState } from 'react';
import { Form } from 'react-aria-components';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { InlineField } from '@actual-app/components/inline-field';
import { Paragraph } from '@actual-app/components/paragraph';
import { Select } from '@actual-app/components/select';

import { useCreateCategoryMutation } from '#budget';
import {
  Modal,
  ModalButtons,
  ModalCloseButton,
  ModalHeader,
} from '#components/common/Modal';
import { useCurrencyOptions } from '#components/settings/Currency';
import { useCategoryCurrencies } from '#hooks/categoryCurrency';
import { useCategoryGroup } from '#hooks/useCategoryGroup';
import type { Modal as ModalType } from '#modals/modalsSlice';

type AddCategoryCurrencyModalProps = Extract<
  ModalType,
  { name: 'add-category-currency' }
>['options'];

export function AddCategoryCurrencyModal({
  category,
}: AddCategoryCurrencyModalProps) {
  const { t } = useTranslation();
  const currencies = useCategoryCurrencies();
  const options = useCurrencyOptions(8).filter(([code]) =>
    currencies.includes(code),
  );
  const [selected, setSelected] = useState('');
  const currency = selected || options[0]?.[0] || '';
  const { data: group } = useCategoryGroup(category.group);
  const { mutate: createCategory } = useCreateCategoryMutation();

  const onSubmit = () => {
    const siblings = group?.categories ?? [];
    const index = siblings.findIndex(c => c.id === category.id);
    createCategory({
      name: `${category.name} (${currency})`,
      groupId: category.group,
      isIncome: false,
      isHidden: false,
      currency,
      beforeId: siblings[index + 1]?.id ?? null,
    });
  };

  return (
    <Modal
      name="add-category-currency"
      containerProps={{ style: { width: 512 } }}
    >
      {({ state }) => (
        <>
          <ModalHeader
            title={t('Add currency')}
            rightContent={<ModalCloseButton onPress={() => state.close()} />}
          />
          <Form
            onSubmit={e => {
              e.preventDefault();
              onSubmit();
              state.close();
            }}
          >
            <Paragraph>
              <Trans>
                This adds a category next to {{ categoryName: category.name }}{' '}
                that you budget and spend in another currency. Totals convert it
                to your budget currency.
              </Trans>
            </Paragraph>
            <InlineField label={t('Currency')} width="100%">
              <Select
                value={currency}
                options={options}
                onChange={setSelected}
              />
            </InlineField>
            <ModalButtons style={{ marginTop: 20 }}>
              <Button type="submit" variant="primary" isDisabled={!currency}>
                <Trans>Add</Trans>
              </Button>
            </ModalButtons>
          </Form>
        </>
      )}
    </Modal>
  );
}
