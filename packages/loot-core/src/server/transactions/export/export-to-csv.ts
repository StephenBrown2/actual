import { stringify as csvStringify } from 'csv-stringify/sync';

import { aqlQuery } from '#server/aql';
import { getDefaultCurrencyCodeSync } from '#server/util/currency';
import type { Query } from '#shared/query';
import { integerToAmount } from '#shared/util';
import type { IntegerAmount } from '#shared/util';
import type {
  AccountEntity,
  CategoryEntity,
  CategoryGroupEntity,
  PayeeEntity,
  TransactionEntity,
} from '#types/models';

type ExportTransaction = Pick<
  TransactionEntity,
  | 'account'
  | 'date'
  | 'payee'
  | 'notes'
  | 'category'
  | 'amount'
  | 'native_amount'
  | 'cleared'
  | 'reconciled'
>;

type ExportCurrency = Partial<
  Pick<AccountEntity, 'currency' | 'currency_precision'>
>;

type ExportCategoryGroup = Pick<CategoryGroupEntity, 'name'> & {
  categories?: Array<Pick<CategoryEntity, 'id' | 'name'>>;
};

type QueriedTransaction = {
  Id: string;
  Account: string | null;
  Date: string;
  Payee: string | null;
  SortOrder: number | null;
  Notes: string | null;
  CategoryGroup: string | null;
  Category: string | null;
  Amount: IntegerAmount;
  NativeAmount: IntegerAmount | null;
  Currency: string | null;
  CurrencyPrecision: AccountEntity['currency_precision'];
  Cleared: boolean;
  Reconciled: boolean;
  IsParent: boolean;
} & ({ IsChild: true; ParentId: string } | { IsChild: false; ParentId: null });

const FORMULA_TRIGGERS = /^[=+\-@\t\r]/;

const csvStringifyOptions = {
  header: true,
  cast: {
    string: (value: string) =>
      FORMULA_TRIGGERS.test(value) ? "'" + value : value,
    // Under 100 satoshis, a number would print as 4.2e-7
    number: (value: number) =>
      value !== 0 && Math.abs(value) < 1e-6 ? value.toFixed(8) : String(value),
  },
};

// The amount in the account's own currency. It is left empty when a foreign
// account comes without one, so dollars are never labelled as another currency.
function nativeColumns(
  baseCurrency: string,
  { currency, currency_precision }: ExportCurrency,
  amount: IntegerAmount | null | undefined,
  nativeAmount: IntegerAmount | null | undefined,
) {
  const native = currency ? nativeAmount : (amount ?? 0);
  return {
    Currency: currency || baseCurrency,
    Native_Amount:
      native == null
        ? ''
        : integerToAmount(native, currency_precision ?? undefined),
  };
}

export async function exportToCSV(
  transactions: ExportTransaction[],
  accounts: Array<Pick<AccountEntity, 'id' | 'name'> & ExportCurrency>,
  categoryGroups: ExportCategoryGroup[],
  payees: Array<Pick<PayeeEntity, 'id' | 'name'>>,
) {
  const accountNamesById = accounts.reduce<Record<string, string>>(
    (reduced, { id, name }) => {
      reduced[id] = name;
      return reduced;
    },
    {},
  );

  const baseCurrency = getDefaultCurrencyCodeSync();
  const accountsById = new Map(accounts.map(account => [account.id, account]));

  const categoryNamesById = categoryGroups.reduce<Record<string, string>>(
    (reduced, { name, categories: subCategories }) => {
      subCategories?.forEach(
        subCategory =>
          (reduced[subCategory.id] = `${name}: ${subCategory.name}`),
      );
      return reduced;
    },
    {},
  );

  const payeeNamesById = payees.reduce<Record<string, string>>(
    (reduced, { id, name }) => {
      reduced[id] = name;
      return reduced;
    },
    {},
  );

  const transactionsForExport = transactions.map(
    ({
      account,
      date,
      payee,
      notes,
      category,
      amount,
      native_amount,
      cleared,
      reconciled,
    }) => ({
      Account: accountNamesById[account],
      Date: date,
      Payee: payee ? payeeNamesById[payee] : undefined,
      Notes: notes,
      Category: category ? categoryNamesById[category] : undefined,
      Amount: amount == null ? 0 : integerToAmount(amount),
      ...nativeColumns(
        baseCurrency,
        accountsById.get(account) ?? {},
        amount,
        native_amount,
      ),
      Cleared: cleared,
      Reconciled: reconciled,
    }),
  );

  return csvStringify(transactionsForExport, csvStringifyOptions);
}

export async function exportQueryToCSV(query: Query) {
  const { data: transactions }: { data: QueriedTransaction[] } = await aqlQuery(
    query
      .select([
        { Id: 'id' },
        { Account: 'account.name' },
        { Date: 'date' },
        { Payee: 'payee.name' },
        { ParentId: 'parent_id' },
        { IsParent: 'is_parent' },
        { IsChild: 'is_child' },
        { SortOrder: 'sort_order' },
        { Notes: 'notes' },
        { CategoryGroup: 'category.group.name' },
        { Category: 'category.name' },
        { Amount: 'amount' },
        { NativeAmount: 'native_amount' },
        { Currency: 'account.currency' },
        { CurrencyPrecision: 'account.currency_precision' },
        { Cleared: 'cleared' },
        { Reconciled: 'reconciled' },
      ])
      .options({ splits: 'all' }),
  );

  const baseCurrency = getDefaultCurrencyCodeSync();

  // initialize a map to allow splits to have correct number of split from
  const parentsChildCount: Map<string, number> = new Map();
  const childSplitOrder: Map<string, number> = new Map();

  // find children, their order, and total # siblings
  for (const trans of transactions) {
    if (trans.IsChild) {
      let childNumber = parentsChildCount.get(trans.ParentId) || 0;
      childNumber++;
      childSplitOrder.set(trans.Id, childNumber);
      parentsChildCount.set(trans.ParentId, childNumber);
    }
  }

  // map final properties for export and grab the child count for splits from their parent transaction
  const transactionsForExport = transactions.map(trans => {
    const { Currency, Native_Amount } = nativeColumns(
      baseCurrency,
      {
        currency: trans.Currency,
        currency_precision: trans.CurrencyPrecision,
      },
      trans.Amount,
      trans.NativeAmount,
    );
    return {
      Account: trans.Account,
      Date: trans.Date,
      Payee: trans.Payee,
      Notes: trans.IsParent
        ? '(SPLIT INTO ' +
          parentsChildCount.get(trans.Id) +
          ') ' +
          (trans.Notes || '')
        : trans.IsChild
          ? '(SPLIT ' +
            childSplitOrder.get(trans.Id) +
            ' OF ' +
            parentsChildCount.get(trans.ParentId) +
            ') ' +
            (trans.Notes || '')
          : trans.Notes,
      Category_Group: trans.CategoryGroup,
      Category: trans.Category,
      Amount: trans.IsParent
        ? 0
        : trans.Amount == null
          ? 0
          : integerToAmount(trans.Amount),
      Split_Amount: trans.IsParent ? integerToAmount(trans.Amount) : 0,
      Currency,
      Native_Amount: trans.IsParent ? 0 : Native_Amount,
      Split_Native_Amount: trans.IsParent ? Native_Amount : 0,
      Cleared:
        trans.Reconciled === true
          ? 'Reconciled'
          : trans.Cleared === true
            ? 'Cleared'
            : 'Not cleared',
    };
  });

  // This export is saved straight to a file. Without a BOM, Excel on Windows
  // reads the UTF-8 as the system ANSI code page and corrupts accented text.
  return csvStringify(transactionsForExport, {
    ...csvStringifyOptions,
    bom: true,
  });
}
