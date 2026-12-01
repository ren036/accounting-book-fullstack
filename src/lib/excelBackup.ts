import * as XLSX from 'xlsx'
import { isSavingsBucketStatus, type SavingsBucket, type SavingsMovement } from '../domain/savings'
import type { Transaction, TransactionType } from '../domain/transaction'
import { isSupportedOccurredAt } from './dates'
import { requireMoney } from './dataValidation'
import { validateBackupData } from './backup'

type ExcelImportResult = {
  transactions: Transaction[]
  savingsBuckets: SavingsBucket[]
  savingsMovements: SavingsMovement[]
  openingDisposableBalance: number
  skipped: number
}

const exportedHeaders = ['id', 'type', 'amount', 'category', 'note', 'occurredAt']

export function serializeExcelBackup(
  transactions: Transaction[],
  savingsBuckets: SavingsBucket[] = [],
  savingsMovements: SavingsMovement[] = [],
  openingDisposableBalance = 0
): ArrayBuffer {
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    [...exportedHeaders, 'includeInBudget'],
    ...transactions.map((transaction) => [
      transaction.id, transaction.type, transaction.amount, transaction.category, transaction.note,
      requireSupportedOccurredAt(transaction.occurredAt), transaction.includeInBudget
    ])
  ]), 'Transactions')

  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    ['id', 'kind', 'name', 'targetAmount', 'targetDate', 'createdAt', 'status'],
    ...savingsBuckets.map((bucket) => [bucket.id, bucket.kind, bucket.name, bucket.targetAmount ?? '', bucket.targetDate ?? '', requireSupportedOccurredAt(bucket.createdAt), bucket.status])
  ]), 'SavingsBuckets')

  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    ['id', 'bucketId', 'type', 'amount', 'occurredAt', 'note'],
    ...savingsMovements.map((movement) => [movement.id, movement.bucketId, movement.type, movement.amount, requireSupportedOccurredAt(movement.occurredAt), movement.note])
  ]), 'SavingsMovements')

  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    ['key', 'value'],
    ['openingDisposableBalance', openingDisposableBalance]
  ]), 'Preferences')

  return XLSX.write(workbook, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer
}

export function parseExcelBackup(buffer: ArrayBuffer): ExcelImportResult | null {
  const workbook = XLSX.read(buffer, { type: 'array' })
  const rows = readRows(workbook, 'Transactions')
  if (!rows || !hasHeaders(rows[0], exportedHeaders)) return null

  const transactions: Transaction[] = []
  for (const [index, row] of rows.slice(1).entries()) {
    if (isEmptyRow(row)) continue
    const transaction = parseExportedRow(row)
    if (transaction) transactions.push(transaction)
    else throw new Error(`Transactions 第 ${index + 2} 行无效，未导入任何数据`)
  }

  const bucketRows = readRows(workbook, 'SavingsBuckets')
  const movementRows = readRows(workbook, 'SavingsMovements')
  const preferenceRows = readRows(workbook, 'Preferences')
  if (!bucketRows || !movementRows || !preferenceRows) return null
  if (!hasHeaders(bucketRows[0], ['id', 'kind', 'name', 'targetAmount', 'targetDate', 'createdAt', 'status'])
    || !hasHeaders(movementRows[0], ['id', 'bucketId', 'type', 'amount', 'occurredAt', 'note'])
    || !hasHeaders(preferenceRows[0], ['key', 'value'])) throw new Error('储蓄工作表表头不正确')
  const savingsBuckets = parseRows(bucketRows, parseBucketRow, 'SavingsBuckets')
  const savingsMovements = parseRows(movementRows, parseMovementRow, 'SavingsMovements')
  const openingRow = preferenceRows.find((row) => String(row[0]) === 'openingDisposableBalance')
  if (!openingRow || String(openingRow[1] ?? '').trim() === '') throw new Error('备份缺少初始余额')
  const openingDisposableBalance = Number(openingRow[1])

  return {
    ...validateBackupData({ transactions, savingsBuckets, savingsMovements, openingDisposableBalance }),
    skipped: 0
  }
}

function parseExportedRow(row: unknown[]): Transaction | null {
  if (isEmptyRow(row)) return null
  const id = String(row[0] ?? '')
  const type = parseType(row[1])
  const amount = parseAmount(row[2])
  const category = String(row[3] ?? '')
  const note = String(row[4] ?? '')
  const occurredAt = String(row[5] ?? '').trim()
  if (row[6] !== undefined && row[6] !== '' && row[6] !== true && row[6] !== false && !['true', 'false'].includes(String(row[6]).toLowerCase())) return null
  if (!id.trim() || !type || amount === null || !category.trim() || !isSupportedOccurredAt(occurredAt)) return null
  return { id, type, amount, category, note, occurredAt, includeInBudget: row[6] !== false && String(row[6]).toLowerCase() !== 'false' }
}

function parseBucketRow(row: unknown[]): SavingsBucket | null {
  const id = String(row[0] ?? '')
  const kind = String(row[1] ?? '')
  const name = String(row[2] ?? '')
  const targetAmountText = String(row[3] ?? '').trim()
  const targetAmount = targetAmountText ? Number(targetAmountText) : null
  const createdAt = String(row[5] ?? '').trim()
  const status = String(row[6] ?? '')
  if (!id.trim() || !name.trim() || !isSupportedOccurredAt(createdAt) || !isSavingsBucketStatus(status) || (kind !== 'general' && kind !== 'goal')) return null
  if (targetAmount !== null && (!Number.isFinite(targetAmount) || targetAmount <= 0)) return null
  return { id, kind, name, targetAmount, targetDate: String(row[4] ?? '').trim() || null, createdAt, status }
}

function parseMovementRow(row: unknown[]): SavingsMovement | null {
  const id = String(row[0] ?? '')
  const bucketId = String(row[1] ?? '')
  const type = String(row[2] ?? '')
  const amount = parseAmount(row[3])
  const occurredAt = String(row[4] ?? '').trim()
  if (!id.trim() || !bucketId.trim() || (type !== 'deposit' && type !== 'withdrawal') || amount === null || !isSupportedOccurredAt(occurredAt)) return null
  return { id, bucketId, type, amount, occurredAt, note: String(row[5] ?? '') }
}

function readRows(workbook: XLSX.WorkBook, sheetName: string): unknown[][] | null {
  const worksheet = workbook.Sheets[sheetName]
  return worksheet ? XLSX.utils.sheet_to_json<unknown[]>(worksheet, { header: 1, raw: true }) : null
}

function hasHeaders(row: unknown[] | undefined, headers: string[]): boolean { return Boolean(row && headers.every((header, index) => String(row[index] ?? '').trim() === header)) }
function isEmptyRow(row: unknown[]): boolean { return row.length === 0 || row.every((cell) => String(cell ?? '').trim() === '') }
function parseRows<T>(rows: unknown[][], parse: (row: unknown[]) => T | null, sheet: string): T[] {
  return rows.slice(1).flatMap((row, index) => {
    if (isEmptyRow(row)) return []
    const item = parse(row)
    if (!item) throw new Error(`${sheet} 第 ${index + 2} 行无效，未导入任何数据`)
    return [item]
  })
}
function parseType(value: unknown): TransactionType | null { const text = String(value ?? '').trim(); return text === 'income' || text === 'expense' ? text : null }
function parseAmount(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null
  const amount = typeof value === 'number' ? value : Number(value.trim())
  try { return requireMoney(amount) } catch { return null }
}

function requireSupportedOccurredAt(value: string): string {
  if (!isSupportedOccurredAt(value)) {
    throw new Error('导出数据包含不支持的日期时间格式，只支持 YYYY-MM-DD 或 YYYY-MM-DD HH:mm:ss')
  }
  return value
}
