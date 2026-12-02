import type { BillTemplate as TemplateRow, Budget, CategoryBudget, SavingsBucket as BucketRow, SavingsMovement as MovementRow } from '@prisma/client'
import type { SavingsBucket, SavingsMovement } from '../../../src/domain/savings'
import type { BillTemplate } from '../../../src/domain/templates'
import { fromCents, toCents } from '../../../src/lib/money'
import { stringField } from '../input'

export const readMoney = (value: bigint) => fromCents(Number(value))
export const writeMoney = (value: number) => BigInt(toCents(value))
export const rowId = (value: unknown) => stringField(value, '记录 ID', 200)
export const rowCategory = (value: unknown) => stringField(value, '分类', 200)

export function readBudget(row: Budget) {
  return { month: row.month, amount: readMoney(row.amountCents) }
}

export function readCategoryBudget(row: CategoryBudget) {
  return { ...readBudget(row), category: row.category }
}

export function readBucket({ id, kind, name, targetCents, targetDate, createdAt, status }: BucketRow): SavingsBucket {
  return { id, kind, name, targetAmount: targetCents === null ? null : readMoney(targetCents), targetDate, createdAt, status }
}

export function bucketFields({ id, name, targetAmount, ...fields }: SavingsBucket) {
  return { id: rowId(id), name: stringField(name, '储蓄名称', 200), targetCents: targetAmount === null ? null : writeMoney(targetAmount), ...fields }
}

export function readMovement({ id, bucketId, type, amountCents, occurredAt, note }: MovementRow): SavingsMovement {
  return { id, bucketId, type, amount: readMoney(amountCents), occurredAt, note }
}

export function movementFields({ id, bucketId, amount, note, ...fields }: SavingsMovement) {
  return { id: rowId(id), bucketId: rowId(bucketId), amountCents: writeMoney(amount), note: stringField(note, '备注', 4000, true), ...fields }
}

export function readTemplate(row: TemplateRow): BillTemplate {
  const { id, name, type, amountCents, category, note, includeInBudget, frequency, startDate, paused, lastHandledDate } = row
  const reminder = frequency && startDate ? { frequency, startDate, paused } : null
  return { id, name, type, amount: readMoney(amountCents), category, note, includeInBudget, reminder, lastHandledDate }
}

export function templateFields({ id, name, amount, category, note, reminder, ...fields }: BillTemplate) {
  return {
    id: rowId(id), name: stringField(name, '模板名称', 40), amountCents: writeMoney(amount),
    category: stringField(category, '分类', 200), note: stringField(note, '备注', 4000, true),
    frequency: reminder?.frequency ?? null, startDate: reminder?.startDate ?? null, paused: reminder?.paused ?? false,
    ...fields,
  }
}
