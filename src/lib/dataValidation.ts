import { GENERAL_SAVINGS_BUCKET_ID, isSavingsBucketStatus, type SavingsBucket, type SavingsMovement } from '../domain/savings'
import type { Transaction } from '../domain/transaction'
import { isSupportedOccurredAt } from './dates'
import { fromCents, toCents } from './money'

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('数据记录格式不正确')
  return value as Record<string, unknown>
}

function text(value: unknown, label: string, allowEmpty = false): string {
  if (typeof value !== 'string' || (!allowEmpty && !value.trim())) throw new Error(`${label}不能为空且必须是文本`)
  return value
}

export function requireMoney(value: unknown, label = '金额', positive = true): number {
  const cents = typeof value === 'number' ? toCents(value) : Number.NaN
  if (typeof value !== 'number' || !Number.isSafeInteger(cents) || (positive && cents <= 0)
    || Math.abs(value * 100 - cents) > 0.00001) {
    throw new Error(`${label}必须是有效数字，最多两位小数${positive ? '且大于 0' : ''}`)
  }
  return fromCents(cents)
}

export function requireDate(value: unknown): string {
  if (typeof value !== 'string' || !isSupportedOccurredAt(value)) throw new Error('日期无效，请使用 YYYY-MM-DD 或 YYYY-MM-DD HH:mm:ss')
  return value
}

export function validateTransaction(value: unknown): Transaction {
  const item = record(value)
  if (item.type !== 'income' && item.type !== 'expense') throw new Error('账单收支类型不正确')
  if (item.includeInBudget !== undefined && typeof item.includeInBudget !== 'boolean') throw new Error('日常消费标记必须是布尔值')
  return {
    id: text(item.id, '账单 ID'), type: item.type, amount: requireMoney(item.amount),
    category: text(item.category, '分类'), note: text(item.note, '备注', true), occurredAt: requireDate(item.occurredAt),
    includeInBudget: item.type === 'expense' && item.includeInBudget !== false,
  }
}

export function validateBucket(value: unknown): SavingsBucket {
  const item = record(value)
  if (item.kind !== 'general' && item.kind !== 'goal') throw new Error('储蓄类型不正确')
  if (!isSavingsBucketStatus(item.status)) throw new Error('储蓄状态不正确')
  const id = text(item.id, '储蓄 ID')
  if ((item.kind === 'general') !== (id === GENERAL_SAVINGS_BUCKET_ID)) throw new Error('通用储蓄 ID 不正确')
  if (item.kind === 'general' && item.status !== 'active') throw new Error('通用储蓄不能结束')
  const targetAmount = item.targetAmount === null ? null : requireMoney(item.targetAmount, '目标金额')
  if (item.targetDate !== null && (typeof item.targetDate !== 'string' || item.targetDate.length !== 10 || !isSupportedOccurredAt(item.targetDate))) throw new Error('目标日期无效')
  return {
    id, kind: item.kind, name: text(item.name, '储蓄名称'), targetAmount,
    targetDate: item.targetDate as string | null, createdAt: requireDate(item.createdAt), status: item.status,
  }
}

export function validateMovement(value: unknown): SavingsMovement {
  const item = record(value)
  if (item.type !== 'deposit' && item.type !== 'withdrawal') throw new Error('储蓄流水类型不正确')
  return {
    id: text(item.id, '流水 ID'), bucketId: text(item.bucketId, '储蓄 ID'), type: item.type,
    amount: requireMoney(item.amount), occurredAt: requireDate(item.occurredAt), note: text(item.note, '备注', true),
  }
}

export function requireUniqueIds(items: { id: string }[], label: string) {
  if (new Set(items.map(({ id }) => id)).size !== items.length) throw new Error(`${label}存在重复 ID，请检查文件`)
}

export function validateSavingsLedger(buckets: SavingsBucket[], movements: SavingsMovement[]) {
  const bucketsById = new Map(buckets.map((bucket) => [bucket.id, bucket]))
  const daily = new Map<string, Map<string, number>>()
  for (const movement of movements) {
    if (!bucketsById.has(movement.bucketId)) throw new Error('储蓄流水对应的储蓄目标不存在')
    const days = daily.get(movement.bucketId) ?? new Map<string, number>()
    daily.set(movement.bucketId, days)
    const date = movement.occurredAt.slice(0, 10)
    days.set(date, (days.get(date) ?? 0) + toCents(movement.amount) * (movement.type === 'deposit' ? 1 : -1))
  }
  // Older backups may only contain dates. Validate each day's closing balance rather than guessing same-day order.
  for (const [bucketId, days] of daily) {
    let cents = 0
    for (const [date, net] of [...days].sort(([a], [b]) => a.localeCompare(b))) {
      cents += net
      if (!Number.isSafeInteger(cents) || cents < 0) {
        throw new Error(`「${bucketsById.get(bucketId)?.name}」在 ${date} 的余额不足，请先调整关联的取出记录`)
      }
    }
    if (bucketsById.get(bucketId)?.status === 'cancelled' && cents !== 0) throw new Error('已取消专项仍有余额，请检查自动退回记录')
  }
}
