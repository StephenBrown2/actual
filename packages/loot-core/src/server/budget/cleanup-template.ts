import * as db from '#server/db';
// @ts-strict-ignore
import * as monthUtils from '#shared/months';
import type { CleanupTemplate } from '#types/models/cleanup-templates';

import { getSheetValue, setBudget, setGoal } from './actions';
import { affordable, categoryRate, editableCell } from './currency-category';
import type { TemplateNotification } from './template-notification';

export async function cleanupTemplate({ month }: { month: string }) {
  return processCleanup(month);
}

/**
 * Split `totalAmount` (integer cents) across `weights` so the shares sum
 * to exactly `totalAmount`. Rounding each share independently can allocate
 * more (or less) than is available - e.g. 2 cents across three equal
 * weights rounds to 1 + 1 + 1. Instead, floor every share and hand the
 * leftover cents to the largest fractional remainders (earliest sink wins
 * ties). Returns all zeros when there is nothing to distribute or no
 * positive weight, so a sink never receives a negative share.
 */
function distributeByWeight(totalAmount: number, weights: number[]): number[] {
  const allocations = weights.map(() => 0);
  const total = Math.floor(totalAmount);
  const positiveWeights = weights.map(weight => Math.max(weight, 0));
  const totalWeight = positiveWeights.reduce((sum, weight) => sum + weight, 0);
  if (total <= 0 || totalWeight <= 0) {
    return allocations;
  }

  const remainders = positiveWeights.map((weight, index) => {
    const exactShare = (weight / totalWeight) * total;
    allocations[index] = Math.floor(exactShare);
    return { index, remainder: exactShare - allocations[index] };
  });

  let unallocated =
    total - allocations.reduce((sum, allocation) => sum + allocation, 0);
  remainders.sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  for (const { index } of remainders) {
    if (unallocated <= 0) {
      break;
    }
    allocations[index] += 1;
    unallocated -= 1;
  }
  return allocations;
}

// Budgets exactly what the category has spent. Returns the new amount.
async function budgetToZero(month: string, category: string) {
  const sheetName = monthUtils.sheetForMonth(month);
  const amount =
    (await getSheetValue(sheetName, editableCell('budget', category))) -
    (await getSheetValue(sheetName, editableCell('leftover', category)));
  await setBudget({ category, month, amount });
  return amount;
}

// `amount` is in the budget currency.
async function addToBudget(month: string, category: string, amount: number) {
  const budgeted = await getSheetValue(
    monthUtils.sheetForMonth(month),
    editableCell('budget', category),
  );
  await setBudget({
    category,
    month,
    amount: budgeted + affordable(month, amount, category),
  });
}

type GroupSourceRow = { category: string; groupId: string };
type GroupSinkRow = { category: string; groupId: string; weight: number };
type GroupOverspendRow = { category: string; groupId: string };

async function applyGroupCleanups(
  month: string,
  sourceGroups: GroupSourceRow[],
  sinkGroups: GroupSinkRow[],
  overspendGroups: GroupOverspendRow[],
  groupNamesById: Map<string, string>,
  categoryNamesById: Map<string, string>,
) {
  const sheetName = monthUtils.sheetForMonth(month);
  const warnings = [];
  const db_month = parseInt(month.replace('-', ''));
  let groupLength = sourceGroups.length;
  while (groupLength > 0) {
    //function for each unique group
    const groupId = sourceGroups[0].groupId;
    const tempSourceGroups = sourceGroups.filter(c => c.groupId === groupId);
    const sinkGroup = sinkGroups.filter(c => c.groupId === groupId);
    const overspendGroup = overspendGroups.filter(c => c.groupId === groupId);
    // We track how mouch amount was produced by all group sinks and only
    // distribute this instead of the "to-budget" amount.
    let available_amount = 0;

    if (sinkGroup.length > 0 || overspendGroup.length > 0) {
      //only return group source funds to To Budget if there are corresponding sinking groups or underfunded included groups
      for (let ii = 0; ii < tempSourceGroups.length; ii++) {
        const categoryId = tempSourceGroups[ii].category;
        const balance = await getSheetValue(
          sheetName,
          `leftover-${categoryId}`,
        );

        // A source that is overspent has no leftover funds to send to the pool.
        // Taking its negative balance would move the overspending onto the sink
        // categories instead, so skip it and warn - the same way global sources
        // are handled in processCleanup.
        if (balance < 0) {
          const categoryName = categoryNamesById.get(categoryId) ?? categoryId;
          warnings.push(categoryName + ' does not have available funds.');
          continue;
        }

        await budgetToZero(month, categoryId);
        available_amount += balance;
      }

      //fill underfunded categories within the group first
      for (
        let ii = 0;
        ii < overspendGroup.length && available_amount > 0;
        ii++
      ) {
        const balance = await getSheetValue(
          sheetName,
          `leftover-${overspendGroup[ii].category}`,
        );
        const categoryId = overspendGroup[ii].category;
        let carryover = await db.first<Pick<db.DbZeroBudget, 'carryover'>>(
          `SELECT carryover FROM zero_budgets WHERE month = ? and category = ?`,
          [db_month, categoryId],
        );

        if (carryover === null) {
          carryover = { carryover: 0 };
        }

        if (
          // We have enough to fully cover the overspent.
          balance < 0 &&
          Math.abs(balance) <= available_amount &&
          carryover.carryover === 0
        ) {
          await budgetToZero(month, categoryId);
          available_amount -= Math.abs(balance);
        } else if (
          // We can only cover this category partially.
          balance < 0 &&
          carryover.carryover === 0 &&
          Math.abs(balance) > available_amount
        ) {
          await addToBudget(month, categoryId, available_amount);
          available_amount = 0;
        }
      }
      if (available_amount > 0) {
        const allocations = distributeByWeight(
          available_amount,
          sinkGroup.map(sink => sink.weight),
        );
        for (let ii = 0; ii < sinkGroup.length; ii++) {
          await addToBudget(month, sinkGroup[ii].category, allocations[ii]);
        }
      }
    } else {
      const groupName = groupNamesById.get(groupId) ?? groupId;
      warnings.push(
        `Cleanup group "${groupName}" has no matching sink categories.`,
      );
    }
    sourceGroups = sourceGroups.filter(c => c.groupId !== groupId);
    groupLength = sourceGroups.length;
  }
  return warnings;
}

function getBudgetedAmounts(
  sheetName: string,
  categories: db.DbViewCategory[],
): Promise<number[]> {
  return Promise.all(
    categories.map(({ id }) => getSheetValue(sheetName, `budget-${id}`)),
  );
}

function budgetsUpdatedNotification(count: number): TemplateNotification {
  if (count === 0) {
    return { type: 'message', message: 'cleanup-up-to-date' };
  }
  return { type: 'message', message: 'cleanup-budgets-updated', count };
}

async function processCleanup(month: string): Promise<TemplateNotification> {
  let num_sources = 0;
  let num_sinks = 0;
  const errors = [];
  const warnings = [];
  type SinkCategoryRow = {
    cat: db.DbViewCategory;
    weight: number;
  };
  const sinkCategory: SinkCategoryRow[] = [];
  const db_month = parseInt(month.replace('-', ''));

  // Without a rate, a category's money has no value to move.
  const categories = (
    await db.all<db.DbViewCategory>(
      'SELECT * FROM v_categories WHERE tombstone = 0',
    )
  ).filter(c => !c.currency || categoryRate(month, c.id));
  const sheetName = monthUtils.sheetForMonth(month);
  const initialAmounts = await getBudgetedAmounts(sheetName, categories);
  const groupSource: GroupSourceRow[] = [];
  const groupSink: GroupSinkRow[] = [];
  const groupOverspend: GroupOverspendRow[] = [];

  for (const category of categories) {
    const def = parseCleanupDef(category.cleanup_def);
    if (!def) continue;

    for (const row of def) {
      if (row.role === 'source' && row.groupId !== null) {
        groupSource.push({ category: category.id, groupId: row.groupId });
      } else if (row.role === 'sink' && row.groupId !== null) {
        groupSink.push({
          category: category.id,
          groupId: row.groupId,
          weight: row.weight,
        });
      } else if (row.role === 'overspend') {
        groupOverspend.push({ category: category.id, groupId: row.groupId });
      }
    }
  }

  const groupRows = await db.all<{ id: string; name: string }>(
    'SELECT id, name FROM cleanup_groups WHERE tombstone = 0',
  );
  const groupNamesById = new Map(groupRows.map(g => [g.id, g.name]));
  const categoryNamesById = new Map(categories.map(c => [c.id, c.name]));

  //run category groups
  const newWarnings = await applyGroupCleanups(
    month,
    groupSource,
    groupSink,
    groupOverspend,
    groupNamesById,
    categoryNamesById,
  );
  warnings.splice(1, 0, ...newWarnings);

  for (const category of categories) {
    const def = parseCleanupDef(category.cleanup_def);
    if (!def) continue;

    const globalSource = def.find(
      r => r.role === 'source' && r.groupId === null,
    );
    if (globalSource) {
      const balance = await getSheetValue(sheetName, `leftover-${category.id}`);
      if (balance >= 0) {
        await setGoal({
          category: category.id,
          month,
          goal: await budgetToZero(month, category.id),
          long_goal: 0,
        });
        num_sources += 1;
      } else {
        warnings.push(category.name + ' does not have available funds.');
      }
    }

    const globalSink = def.find(r => r.role === 'sink' && r.groupId === null);
    if (globalSink && globalSink.role === 'sink') {
      sinkCategory.push({ cat: category, weight: globalSink.weight });
      num_sinks += 1;
    }
  }

  //funds all underfunded categories first unless the overspending rollover is checked
  for (const category of categories) {
    const budgetAvailable = await getSheetValue(sheetName, `to-budget`);
    const balance = await getSheetValue(sheetName, `leftover-${category.id}`);
    const categoryId = category.id;
    let carryover = await db.first<Pick<db.DbZeroBudget, 'carryover'>>(
      `SELECT carryover FROM zero_budgets WHERE month = ? and category = ?`,
      [db_month, categoryId],
    );

    if (carryover === null) {
      carryover = { carryover: 0 };
    }

    if (
      balance < 0 &&
      Math.abs(balance) <= budgetAvailable &&
      !category.is_income &&
      carryover.carryover === 0
    ) {
      await budgetToZero(month, category.id);
    } else if (
      balance < 0 &&
      !category.is_income &&
      carryover.carryover === 0 &&
      budgetAvailable > 0 &&
      Math.abs(balance) > budgetAvailable
    ) {
      await addToBudget(month, category.id, budgetAvailable);
    }
  }

  const budgetAvailable = await getSheetValue(sheetName, `to-budget`);
  if (budgetAvailable < 0) {
    warnings.push('Global: No funds are available to reallocate.');
  }

  //fill sinking categories
  const sinksToFill = budgetAvailable > 0 ? sinkCategory : [];
  const allocations = distributeByWeight(
    budgetAvailable,
    sinksToFill.map(sink => sink.weight),
  );
  for (let c = 0; c < sinksToFill.length; c++) {
    await addToBudget(month, sinksToFill[c].cat.id, allocations[c]);
  }

  const finalAmounts = await getBudgetedAmounts(sheetName, categories);
  const updatedCount = finalAmounts.filter(
    (amount, index) => amount !== initialAmounts[index],
  ).length;

  if (num_sources === 0) {
    if (errors.length) {
      return {
        type: 'error',
        sticky: true,
        message: 'template-errors',
        pre: errors.join('\n\n'),
      };
    } else if (warnings.length) {
      return {
        type: 'warning',
        message: 'cleanup-no-funds',
        pre: warnings.join('\n\n'),
      };
    } else {
      return budgetsUpdatedNotification(updatedCount);
    }
  } else {
    if (errors.length) {
      return {
        type: 'error',
        sticky: true,
        message: 'cleanup-applied-with-errors',
        sourceCount: num_sources,
        sinkCount: num_sinks,
        pre: errors.join('\n\n'),
      };
    } else if (warnings.length) {
      return {
        type: 'warning',
        message: 'cleanup-no-funds',
        pre: warnings.join('\n\n'),
      };
    } else if (budgetAvailable === 0) {
      return budgetsUpdatedNotification(updatedCount);
    } else {
      return {
        type: 'message',
        message: 'cleanup-applied',
        sourceCount: num_sources,
        sinkCount: num_sinks,
      };
    }
  }
}

function parseCleanupDef(
  raw: string | null | undefined,
): CleanupTemplate[] | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as CleanupTemplate[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}
