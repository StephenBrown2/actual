import { expect, test } from './fixtures';
import { AccountPage } from './page-models/account-page';
import { ConfigurationPage } from './page-models/configuration-page';

declare const window: Window & {
  $send(name: 'storage-info'): Promise<{ backend: string }>;
  $send(name: 'accounts-get'): Promise<{ id: string; name: string }[]>;
  $send(
    name: 'api/transactions-get',
    args: { accountId: string },
  ): Promise<{ date: string; is_parent: boolean }[]>;
  $send(
    name: 'preferences/save' | 'exchange-rates/save',
    args: Record<string, string>,
  ): Promise<void>;
};

for (const backend of ['legacy', 'opfs']) {
  test('enters and edits yen amounts on ' + backend, async ({ browser }) => {
    const page = await browser.newPage();
    page.setDefaultTimeout(12000);
    await page.goto('/?storage=' + backend);
    await new ConfigurationPage(page).createTestFile();
    expect(
      await page.evaluate(() => window.$send('storage-info')),
    ).toMatchObject({ backend });
    await page.evaluate(async () => {
      await window.$send('preferences/save', {
        id: 'flags.currency',
        value: 'true',
      });
      await window.$send('preferences/save', {
        id: 'defaultCurrencyCode',
        value: 'USD',
      });
      await window.$send('preferences/save', {
        id: 'flags.multicurrency',
        value: 'true',
      });
    });
    await page.reload();
    await page.getByRole('button', { name: 'Add account or group' }).click();
    await page
      .getByRole('menu')
      .getByRole('button', { name: 'Add account', exact: true })
      .click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Name').fill('Yen cash');
    await dialog.getByText(/^USD -/).click();
    await page.getByText(/^JPY -/).click();
    await dialog.getByLabel('Balance').fill('1500');
    await dialog.getByPlaceholder('Use exchange rate').fill('10');
    await page.context().setOffline(true);
    await dialog.getByRole('button', { name: 'Create', exact: true }).click();
    const account = new AccountPage(page);
    await expect(account.accountBalance).toContainText('1,500');
    const row = account.transactionTableRow.first();
    await expect(row.getByTestId('credit')).toHaveText('1,500');
    const base = row.getByTestId('base');
    await expect(base).toHaveText('10.00');
    await base.click();
    await base.getByRole('textbox').fill('12.50');
    await page.keyboard.press('Tab');
    await expect(base).toHaveText('12.50');
    const saved = () =>
      page.evaluate(async () => {
        const accounts = await window.$send('accounts-get');
        const account = accounts.find(a => a.name === 'Yen cash');
        if (!account) throw new Error('Missing yen account');
        return window.$send('api/transactions-get', { accountId: account.id });
      });
    await expect
      .poll(saved)
      .toMatchObject([{ amount: 1250, native_amount: 1500 }]);
    await account._fillTransactionFields(row, { credit: '1800' });
    await expect(page.getByText(/Exchange rate unavailable/)).toBeVisible();
    await expect(row.getByTestId('credit')).toHaveText('1,800');
    expect(await saved()).toMatchObject([
      { amount: 1250, native_amount: 1500 },
    ]);
    await base.click();
    await base.getByRole('textbox').fill('12');
    await page.keyboard.press('Tab');
    await expect
      .poll(saved)
      .toMatchObject([{ amount: 1200, native_amount: 1800 }]);
    await page.context().setOffline(false);
    await page.evaluate(
      async date => {
        await window.$send('exchange-rates/save', {
          quoteCurrency: 'JPY',
          date,
          rate: '150',
        });
      },
      (await saved())[0].date,
    );
    await account.createSingleTransaction({ debit: '300' });
    await expect(account.accountBalance).toContainText('1,500');
    await expect
      .poll(saved)
      .toContainEqual(
        expect.objectContaining({ amount: -200, native_amount: -300 }),
      );
    await account._fillTransactionFields(row, { category: 'split' });
    await expect(account.transactionTableRow).toHaveCount(4);
    await account._fillTransactionFields(account.transactionTableRow.nth(1), {
      debit: '120',
    });
    expect((await saved())[0].is_parent).toBe(false);
    await account._fillTransactionFields(account.transactionTableRow.nth(2), {
      debit: '180',
    });
    await expect.poll(saved).toMatchObject([
      {
        amount: -200,
        native_amount: -300,
        subtransactions: [
          { native_amount: -120, amount: -80 },
          { native_amount: -180, amount: -120 },
        ],
      },
      { amount: 1200, native_amount: 1800 },
    ]);
    await page.close();
  });
}
