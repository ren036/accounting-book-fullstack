import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { calibrateDisposableBalance, clearAllData, confirmBillReminder, db, deleteCategoryBudget, ensureGeneralSavingsBucket, getBackupStatus, getPreference, importBackupData, importNewTransactions, inheritPreviousBudget, listTransactions, loadBackupSnapshot, loadLedgerSnapshot, recordBackupExport, saveBillTemplate, saveBudget, saveCategoryBudget, saveSavingsBucket, saveSavingsMovement, deleteSavingsMovement, saveTransaction, setBillReminderPaused, setPreference, skipBillReminder } from './db'
import { createGeneralSavingsBucket, getBucketBalance, summarizeDisposable, type SavingsBucket } from '../domain/savings'
import type { BackupData } from './backup'
import { nextReminderDate, type BillTemplateDraft } from '../domain/templates'

const transaction = { id: 't', type: 'expense' as const, amount: 20, category: '餐饮', note: '', occurredAt: '2026-11-19', includeInBudget: true }
const backup = (): BackupData => ({ transactions: [transaction], savingsBuckets: [createGeneralSavingsBucket()], savingsMovements: [], openingDisposableBalance: 200 })

beforeEach(async () => { await db.delete(); await db.open() })
afterEach(async () => { vi.restoreAllMocks(); await db.delete() })

describe('ledger snapshot', () => {
  it('loads the active ledger, budgets and preferences together', async () => {
    await ensureGeneralSavingsBucket()
    await saveTransaction(transaction)
    const budget = { month: '2026-11', amount: 30 }
    await saveBudget(budget)
    await setPreference('opening-disposable-balance', '120.50')
    await setPreference('savings-amounts-hidden', 'true')
    await setPreference('balance-card-background', 'cover')
    const snapshot = await loadLedgerSnapshot()
    expect(snapshot).toMatchObject({
      transactions: [transaction], budgets: [budget], openingDisposableBalance: 120.5,
      savingsAmountsHidden: true, balanceCardBackground: 'cover', savingsMovements: [],
    })
    expect(snapshot.savingsBuckets.map(({ kind }) => kind)).toEqual(['general'])
  })
})

describe('adding imported bills', () => {
  const rows = [{ ...transaction, id: 'csv-1' }, { ...transaction, id: 'csv-2', amount: 12 }]

  it('skips existing IDs atomically across concurrent imports and keeps local edits', async () => {
    await saveTransaction({ ...transaction, id: 'local' })
    await saveTransaction({ ...rows[0], amount: 30 })
    const revision = (await loadBackupSnapshot()).revision
    const results = await Promise.all([importNewTransactions(rows), importNewTransactions(rows)])

    expect(results).toEqual([{ added: 1, skipped: 1 }, { added: 0, skipped: 2 }])
    expect(await db.transactions.orderBy('id').toArray()).toEqual([{ ...rows[0], amount: 30 }, rows[1], { ...transaction, id: 'local' }])
    expect((await loadBackupSnapshot()).revision).toBe(revision + 1)
  })

  it('rolls back all writes if a batch fails and can retry', async () => {
    const before = await loadBackupSnapshot()
    const bulkAdd = db.transactions.bulkAdd.bind(db.transactions)
    vi.spyOn(db.transactions, 'bulkAdd').mockImplementationOnce(() => bulkAdd([rows[0]]).then(() => {
      throw new Error('模拟写入失败')
    }))
    await expect(importNewTransactions(rows)).rejects.toThrow('模拟写入失败')
    expect(await loadBackupSnapshot()).toEqual(before)
    await expect(importNewTransactions(rows)).resolves.toEqual({ added: 2, skipped: 0 })
  })
})

describe('bill templates', () => {
  const template: BillTemplateDraft = {
    id: 'rent', name: '房租', type: 'expense', amount: 1200, category: '住房', note: '房租', includeInBudget: false,
    reminder: { frequency: 'monthly', startDate: '2026-10-31', paused: false },
  }
  const due = '2026-10-31'

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 30, 12))
  })
  afterEach(() => { vi.useRealTimers() })

  it('persists templates separately from bills and clears them with the ledger', async () => {
    await saveBillTemplate(template, 'create')
    expect((await loadLedgerSnapshot()).billTemplates).toEqual([{ ...template, lastHandledDate: null }])
    expect(await listTransactions()).toEqual([])
    await clearAllData()
    expect((await loadLedgerSnapshot()).billTemplates).toEqual([])
  })

  it('confirms a period once even when two requests try to save it concurrently', async () => {
    await saveBillTemplate(template, 'create')
    const results = await Promise.allSettled([
      confirmBillReminder(template.id, due, { ...transaction, id: 'first', occurredAt: due }),
      confirmBillReminder(template.id, due, { ...transaction, id: 'second', occurredAt: due }),
    ])
    expect(results.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected'])
    expect(await db.transactions.count()).toBe(1)
    const saved = await db.billTemplates.get(template.id)
    expect(saved?.lastHandledDate).toBe(due)
    expect(nextReminderDate(saved!)).toBe('2026-11-30')
    expect((await getBackupStatus()).changes).toBe(1)
  })

  it('rolls back an inserted bill if updating the period fails', async () => {
    await saveBillTemplate(template, 'create')
    vi.spyOn(db.billTemplates, 'put').mockRejectedValueOnce(new Error('模拟写入失败'))
    await expect(confirmBillReminder(template.id, due, transaction)).rejects.toThrow('模拟写入失败')
    expect(await db.transactions.count()).toBe(0)
    expect((await db.billTemplates.get(template.id))?.lastHandledDate).toBeNull()
    expect((await getBackupStatus()).changes).toBe(0)
  })

  it('keeps skipped periods handled across schedule edits and rejects confirmation while paused', async () => {
    await saveBillTemplate(template, 'create')
    await setBillReminderPaused(template.id, true)
    await saveBillTemplate({ ...template, amount: 1300 }, 'edit')
    await expect(confirmBillReminder(template.id, due, transaction)).rejects.toThrow('这期提醒已处理、暂停或变更')
    await setBillReminderPaused(template.id, false)
    await skipBillReminder(template.id, due)
    await saveBillTemplate({ ...template, reminder: null }, 'edit')
    await saveBillTemplate(template, 'edit')
    await expect(confirmBillReminder(template.id, due, transaction)).rejects.toThrow('这期提醒已处理、暂停或变更')
    expect(await listTransactions()).toEqual([])
    expect(nextReminderDate((await db.billTemplates.get(template.id))!)).toBe('2026-11-30')
  })
})

describe('atomic backup operations', () => {
  it('restores the backup while retaining local budgets and appearance', async () => {
    await saveBudget({ month: '2026-11', amount: 1000 })
    await setPreference('balance-card-background', 'local-cover')
    await saveTransaction({ ...transaction, id: 'local' })
    await importBackupData(backup(), 'restore')
    expect(await listTransactions()).toEqual([transaction])
    expect(await getPreference('opening-disposable-balance')).toBe('200')
    expect(await db.budgets.get('2026-11')).toEqual({ month: '2026-11', amount: 1000 })
    expect(await getPreference('balance-card-background')).toBe('local-cover')
  })

  it('merges idempotently and preserves the local opening balance', async () => {
    await setPreference('opening-disposable-balance', '500')
    await saveTransaction({ ...transaction, id: 'local' })
    await importBackupData(backup(), 'merge')
    await importBackupData(backup(), 'merge')
    expect(await db.transactions.count()).toBe(2)
    expect(await getPreference('opening-disposable-balance')).toBe('500')
  })

  it('rolls back cleared tables, new records, opening balance and revision on a mid-import write failure', async () => {
    await saveTransaction({ ...transaction, id: 'local' })
    await setPreference('opening-disposable-balance', '500')
    const before = await loadBackupSnapshot()
    vi.spyOn(db.savingsMovements, 'bulkPut').mockRejectedValueOnce(new Error('simulated disk full'))
    await expect(importBackupData(backup(), 'restore')).rejects.toThrow('disk full')
    expect(await loadBackupSnapshot()).toEqual(before)
  })

  it('rolls back a merge that would invalidate existing savings history', async () => {
    const bucket = await ensureGeneralSavingsBucket()
    await saveSavingsMovement({ id: 'd', bucketId: bucket.id, type: 'deposit', amount: 1000, occurredAt: '2026-01-01', note: '' })
    await saveSavingsMovement({ id: 'w', bucketId: bucket.id, type: 'withdrawal', amount: 800, occurredAt: '2026-02-01', note: '' })
    const data = backup()
    data.savingsMovements = [{ id: 'd', bucketId: bucket.id, type: 'deposit', amount: 100, occurredAt: '2026-01-01', note: '' }]
    const before = await loadBackupSnapshot()
    await expect(importBackupData(data, 'merge')).rejects.toThrow('余额不足')
    expect(await loadBackupSnapshot()).toEqual(before)
  })

  it('tracks changes after a snapshot without marking newer edits as exported', async () => {
    await saveTransaction(transaction)
    const snapshot = await loadBackupSnapshot()
    await saveTransaction({ ...transaction, id: 'new' })
    await recordBackupExport(snapshot.revision)
    expect((await getBackupStatus()).changes).toBe(1)
    await saveBudget({ month: '2026-11', amount: 10 })
    expect((await getBackupStatus()).changes).toBe(1)
  })

  it('keeps appearance settings and accounts for a backup that finishes after a ledger reset', async () => {
    await saveTransaction(transaction)
    await setPreference('opening-disposable-balance', '500')
    await setPreference('balance-card-background', 'cover')
    await setPreference('savings-amounts-hidden', 'true')
    const beforeReset = await loadBackupSnapshot()
    await clearAllData()
    expect(await listTransactions()).toEqual([])
    expect(await getPreference('opening-disposable-balance')).toBeNull()
    expect(await getPreference('balance-card-background')).toBe('cover')
    expect(await getPreference('savings-amounts-hidden')).toBe('true')
    expect((await loadLedgerSnapshot()).savingsBuckets.map(({ kind }) => kind)).toEqual(['general'])
    await recordBackupExport(beforeReset.revision)
    expect((await getBackupStatus()).changes).toBe(1)
  })
})

describe('savings writes', () => {
  it('uses all committed bills and savings transfers when calibrating the displayed balance', async () => {
    const bucket = await ensureGeneralSavingsBucket()
    await saveTransaction({ ...transaction, includeInBudget: false })
    await saveSavingsMovement({ id: 'd', bucketId: bucket.id, type: 'deposit', amount: 7.5, occurredAt: '2026-10-01', note: '' })
    await calibrateDisposableBalance(100)
    const { data } = await loadBackupSnapshot()
    expect(data.openingDisposableBalance).toBe(127.5)
    expect(summarizeDisposable(data.transactions, data.savingsMovements, data.openingDisposableBalance).balance).toBe(100)
  })

  it('allows deposits down to the exact remaining cent and rolls back changes that bypass the goal cap', async () => {
    const goal: SavingsBucket = { id: 'g', kind: 'goal', name: '电脑', targetAmount: 0.30, targetDate: null, createdAt: '2026-01-01', status: 'active' }
    const deposit = { id: 'd', bucketId: goal.id, type: 'deposit' as const, amount: 0.1, occurredAt: '2026-02-01', note: '' }
    const withdrawal = { ...deposit, id: 'w', type: 'withdrawal' as const, amount: 0.1, occurredAt: '2026-02-02' }
    await saveSavingsBucket(goal)
    await saveSavingsMovement(deposit)
    await saveSavingsMovement({ ...deposit, id: 'd2', amount: 0.2 })
    await saveSavingsMovement(withdrawal)
    await saveSavingsMovement({ ...deposit, id: 'd3', occurredAt: '2026-02-03' })
    await expect(saveSavingsMovement({ ...withdrawal, amount: 0.05 })).rejects.toThrow('超过专项目标金额')
    await expect(deleteSavingsMovement(withdrawal.id)).rejects.toThrow('超过专项目标金额')
    expect(getBucketBalance(await db.savingsMovements.toArray(), goal.id)).toBe(0.30)
    expect((await db.savingsMovements.get(withdrawal.id))?.amount).toBe(0.1)
  })

  it('refunds a goal containing future-dated imported movements without breaking its ledger chronology', async () => {
    const dated = '2099-02-01'
    const goal: SavingsBucket = { id: 'future', kind: 'goal', name: '旅行', targetAmount: 1000, targetDate: null, createdAt: '2026-01-01', status: 'active' }
    await importBackupData({ ...backup(), savingsBuckets: [goal], savingsMovements: [{ id: 'd', bucketId: goal.id, type: 'deposit', amount: 100, occurredAt: dated, note: '' }] }, 'merge')
    await saveSavingsBucket({ ...goal, status: 'cancelled' })
    const movements = await db.savingsMovements.toArray()
    expect(movements.find((item) => item.type === 'withdrawal')).toMatchObject({ occurredAt: dated, amount: 100 })
    expect(getBucketBalance(movements, goal.id)).toBe(0)
  })

  it('prevents deleting or reducing a deposit already used by withdrawals', async () => {
    const bucket = await ensureGeneralSavingsBucket()
    const deposit = { id: 'd', bucketId: bucket.id, type: 'deposit' as const, amount: 1000, occurredAt: '2026-01-01', note: '' }
    await saveSavingsMovement(deposit)
    await saveSavingsMovement({ ...deposit, id: 'w', type: 'withdrawal', amount: 800, occurredAt: '2026-02-01' })
    await expect(deleteSavingsMovement('d')).rejects.toThrow('余额不足')
    await expect(saveSavingsMovement({ ...deposit, amount: 500 })).rejects.toThrow('余额不足')
    expect((await db.savingsMovements.get('d'))?.amount).toBe(1000)
  })

  it('refunds cancellation once and forbids editing closed movements', async () => {
    const goal: SavingsBucket = { id: 'g', kind: 'goal', name: '电脑', targetAmount: 1000, targetDate: null, createdAt: '2026-01-01', status: 'active' }
    await saveSavingsBucket(goal)
    await saveSavingsMovement({ id: 'd', bucketId: 'g', type: 'deposit', amount: 500, occurredAt: '2026-01-01', note: '' })
    await saveSavingsBucket({ ...goal, status: 'cancelled' })
    await saveSavingsBucket({ ...goal, status: 'cancelled', name: '新名称' })
    expect(await db.savingsMovements.count()).toBe(2)
    expect(getBucketBalance(await db.savingsMovements.toArray(), 'g')).toBe(0)
    await expect(deleteSavingsMovement('d')).rejects.toThrow('已结束')
  })
})

describe('database migrations', () => {
  it('upgrades version 1, preserves live transactions and removes old deleted records', async () => {
    await db.delete()
    const legacy = new Dexie('accounting-book')
    legacy.version(1).stores({ transactions: 'id, type, category, occurredAt, updatedAt, syncStatus, deletedAt' })
    await legacy.table('transactions').bulkPut([
      { ...transaction, occurredAt: '2026-01-02T03:04:05Z', deletedAt: null, syncStatus: 'local' },
      { ...transaction, id: 'deleted', deletedAt: '2026-01-01' },
    ])
    legacy.close()
    await db.open()
    expect(await listTransactions()).toEqual([{ ...transaction, occurredAt: '2026-01-02' }])
    expect(db.verno).toBe(12)
  })
})

describe('inheriting monthly budgets', () => {
  it('copies the previous month across year boundaries without modifying the original', async () => {
    await saveBudget({ month: '2026-12', amount: 3000.5 })
    await inheritPreviousBudget('2027-01')
    expect(await db.budgets.get('2027-01')).toEqual({ month: '2027-01', amount: 3000.5 })
    expect(await db.budgets.get('2026-12')).toEqual({ month: '2026-12', amount: 3000.5 })
    expect((await getBackupStatus()).changes).toBe(0)
  })

  it('does not overwrite an existing month, even on repeat clicks', async () => {
    await saveBudget({ month: '2026-10', amount: 3000 })
    await saveBudget({ month: '2026-11', amount: 2000 })
    await expect(inheritPreviousBudget('2026-11')).rejects.toThrow('已经设置预算')
    expect((await db.budgets.get('2026-11'))?.amount).toBe(2000)
  })

  it('does not fall back to an older budget if the immediately previous month is missing', async () => {
    await saveBudget({ month: '2026-09', amount: 3000 })
    await expect(inheritPreviousBudget('2026-11')).rejects.toThrow('上月尚未设置预算')
    expect(await db.budgets.get('2026-11')).toBeUndefined()
  })

  it('rejects invalid months and zero amounts after rounding', async () => {
    await expect(saveBudget({ month: '2026-99', amount: 100 })).rejects.toThrow('月份无效')
    await expect(saveBudget({ month: '2026-11', amount: 0.001 })).rejects.toThrow('预算金额')
  })
})

describe('category budgets', () => {
  const mealLimit = { month: '2026-11', category: '餐饮', amount: 200 }

  it('stores each month and category separately and prevents duplicate creation or stale edits', async () => {
    const results = await Promise.allSettled([saveCategoryBudget(mealLimit, 'create'), saveCategoryBudget(mealLimit, 'create')])
    expect(results.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected'])
    const previous = { ...mealLimit, month: '2026-10' }
    const travel = { ...mealLimit, category: '交通' }
    await saveCategoryBudget(previous, 'create')
    await saveCategoryBudget(travel, 'create')
    await saveCategoryBudget({ ...mealLimit, amount: 250.75 }, 'edit')
    expect(await db.categoryBudgets.get([mealLimit.month, mealLimit.category])).toEqual({ ...mealLimit, amount: 250.75 })
    await deleteCategoryBudget(mealLimit.month, mealLimit.category)
    await expect(saveCategoryBudget(mealLimit, 'edit')).rejects.toThrow('分类预算已删除')
    expect((await loadLedgerSnapshot()).categoryBudgets).toEqual([previous, travel])
  })

  it('rejects invalid limits and keeps valid limits device-local until the ledger is cleared', async () => {
    await expect(saveCategoryBudget({ ...mealLimit, month: '2026-13' }, 'create')).rejects.toThrow('月份无效')
    await expect(saveCategoryBudget({ ...mealLimit, category: ' ' }, 'create')).rejects.toThrow('请选择预算分类')
    await expect(saveCategoryBudget({ ...mealLimit, amount: 0 }, 'create')).rejects.toThrow('分类预算金额')
    await ensureGeneralSavingsBucket()
    const before = await loadBackupSnapshot()
    await saveCategoryBudget(mealLimit, 'create')
    expect(await loadBackupSnapshot()).toEqual(before)
    await importBackupData(backup(), 'restore')
    expect((await loadLedgerSnapshot()).categoryBudgets).toEqual([mealLimit])
    await clearAllData()
    expect((await loadLedgerSnapshot()).categoryBudgets).toEqual([])
  })
})
