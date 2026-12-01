import { type SavingsBucket, type SavingsMovement } from '../domain/savings'
import type { Transaction } from '../domain/transaction'
import { formatLocalDateTime, isSupportedOccurredAt } from './dates'
import { requireDate, requireMoney, requireUniqueIds, validateBucket, validateMovement, validateSavingsLedger, validateTransaction } from './dataValidation'

type BackupFile = {
  version: 2
  exportedAt: string
  transactions: Transaction[]
  savingsBuckets: SavingsBucket[]
  savingsMovements: SavingsMovement[]
  openingDisposableBalance: number
}

export type BackupData = {
  transactions: Transaction[]
  savingsBuckets: SavingsBucket[]
  savingsMovements: SavingsMovement[]
  openingDisposableBalance: number
}

export function serializeBackup(data: BackupData): string {
  return JSON.stringify(
    {
      version: 2,
      exportedAt: formatLocalDateTime(),
      transactions: data.transactions.map((transaction) => ({
        id: transaction.id,
        type: transaction.type,
        amount: transaction.amount,
        category: transaction.category,
        note: transaction.note,
        occurredAt: requireSupportedOccurredAt(transaction.occurredAt),
        includeInBudget: transaction.includeInBudget
      })),
      savingsBuckets: data.savingsBuckets.map((bucket) => ({
        ...bucket,
        createdAt: requireSupportedOccurredAt(bucket.createdAt)
      })),
      savingsMovements: data.savingsMovements.map((movement) => ({
        ...movement,
        occurredAt: requireSupportedOccurredAt(movement.occurredAt)
      })),
      openingDisposableBalance: data.openingDisposableBalance
    } satisfies BackupFile,
    null,
    2
  )
}

export function parseBackup(content: string): BackupData {
  const parsed: unknown = JSON.parse(content)
  if (!parsed || typeof parsed !== 'object' || !('version' in parsed) || parsed.version !== 2 || !('exportedAt' in parsed)) {
    throw new Error('备份文件格式不正确')
  }
  requireDate(parsed.exportedAt)
  return validateBackupData(parsed)
}

export function validateBackupData(value: unknown): BackupData {
  if (!value || typeof value !== 'object') throw new Error('备份文件格式不正确')
  const data = value as Record<string, unknown>
  if (!Array.isArray(data.transactions) || !Array.isArray(data.savingsBuckets) || !Array.isArray(data.savingsMovements)) throw new Error('备份缺少账单或储蓄数据')
  const result = {
    transactions: data.transactions.map(validateTransaction),
    savingsBuckets: data.savingsBuckets.map(validateBucket),
    savingsMovements: data.savingsMovements.map(validateMovement),
    openingDisposableBalance: requireMoney(data.openingDisposableBalance, '初始余额', false),
  }
  requireUniqueIds(result.transactions, '账单')
  requireUniqueIds(result.savingsBuckets, '储蓄目标')
  requireUniqueIds(result.savingsMovements, '储蓄流水')
  validateSavingsLedger(result.savingsBuckets, result.savingsMovements)
  return result
}

function requireSupportedOccurredAt(value: unknown): string {
  const occurredAt = String(value ?? '').trim()
  if (!isSupportedOccurredAt(occurredAt)) {
    throw new Error('备份文件包含不支持的日期时间格式，只支持 YYYY-MM-DD 或 YYYY-MM-DD HH:mm:ss')
  }
  return occurredAt
}
