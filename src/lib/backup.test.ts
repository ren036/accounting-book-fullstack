import { describe, expect, it } from 'vitest'
import { parseBackup, serializeBackup, validateBackupData, type BackupData } from './backup'
import { isSupportedOccurredAt } from './dates'
import { createGeneralSavingsBucket } from '../domain/savings'
import { parseExcelBackup, serializeExcelBackup } from './excelBackup'
import * as XLSX from 'xlsx'

function sample(): BackupData {
  return {
    transactions: [{ id: 't', type: 'expense', amount: 12.34, category: '餐饮', note: '', occurredAt: '2026-11-19 12:00:00', includeInBudget: true }],
    savingsBuckets: [{ ...createGeneralSavingsBucket(), createdAt: '2026-01-01' }],
    savingsMovements: [{ id: 'm', bucketId: 'general-savings', type: 'deposit', amount: 100, occurredAt: '2026-11-19', note: '' }],
    openingDisposableBalance: -10,
  }
}

describe('backup validation and round trips', () => {
  it('round trips JSON without exporting budgets', () => {
    const data = sample()
    const exported = serializeBackup({ ...data, ...{ budgets: [{ month: '2026-11', amount: 999 }] } })
    expect(JSON.parse(exported)).not.toHaveProperty('budgets')
    expect(parseBackup(exported)).toEqual(data)
  })

  it('round trips Excel without a budget sheet', () => {
    const data = sample()
    const file = serializeExcelBackup(data.transactions, data.savingsBuckets, data.savingsMovements, data.openingDisposableBalance)
    expect(XLSX.read(file).SheetNames).not.toContain('Budgets')
    expect(parseExcelBackup(file)).toEqual({ ...data, skipped: 0 })
  })

  it('preserves IDs, linked records and text from existing ledgers through Excel', () => {
    const data = sample()
    data.transactions[0] = { ...data.transactions[0], id: ' old/id ', category: ' 旧分类 ', note: ' 备注 ' }
    data.savingsBuckets = [{ ...data.savingsBuckets[0], id: ' goal/id ', name: ' 旅行 ', kind: 'goal', targetAmount: 1000 }]
    data.savingsMovements[0] = { ...data.savingsMovements[0], id: ' old movement ', bucketId: ' goal/id ', note: ' 准备资金 ' }
    const file = serializeExcelBackup(data.transactions, data.savingsBuckets, data.savingsMovements, data.openingDisposableBalance)
    expect(parseExcelBackup(file)).toEqual({ ...data, skipped: 0 })
  })

  it.each([-100, 0, 'abc', '12.34', null, 0.001, 0.00000001, Number.MAX_VALUE])('rejects invalid JSON amount %s', (amount) => {
    const data = sample()
    expect(() => parseBackup(JSON.stringify({ version: 2, exportedAt: '2026-11-19', ...data, transactions: [{ ...data.transactions[0], amount }] }))).toThrow()
  })

  it.each(['2026-99-99 99:99:99', '2026-02-29', '1900-02-29', '2026-04-31', '2026-01-01 24:00:00', '0000-01-01'])('rejects impossible dates %s', (date) => {
    expect(isSupportedOccurredAt(date)).toBe(false)
  })

  it.each(['2000-02-29', '2024-02-29 23:59:59', '2026-11-19'])('accepts real calendar dates %s', (date) => {
    expect(isSupportedOccurredAt(date)).toBe(true)
  })

  it('rejects duplicate IDs, orphan movements and invalid types', () => {
    const data = sample()
    expect(() => validateBackupData({ ...data, transactions: [...data.transactions, ...data.transactions] })).toThrow('重复 ID')
    expect(() => validateBackupData({ ...data, savingsBuckets: [] })).toThrow('不存在')
    expect(() => validateBackupData({ ...data, transactions: [{ ...data.transactions[0], type: 'other' }] })).toThrow('类型')
    expect(() => validateBackupData({ ...data, openingDisposableBalance: '0' })).toThrow('初始余额')
  })

  it('fails the whole Excel import instead of silently dropping broken savings rows', () => {
    const data = sample()
    const book = XLSX.read(serializeExcelBackup(data.transactions, data.savingsBuckets, data.savingsMovements))
    book.Sheets.SavingsMovements.D2 = { t: 's', v: 'bad amount' }
    expect(() => parseExcelBackup(XLSX.write(book, { type: 'array', bookType: 'xlsx' }))).toThrow('SavingsMovements 第 2 行')
  })
})
