import type { CategoryBudget, MonthlyBudget } from '../domain/budget'
import type { SavingsBucket, SavingsMovement } from '../domain/savings'
import type { BillTemplateDraft } from '../domain/templates'
import type { Transaction } from '../domain/transaction'
import { requestApi, sendApi } from './api'
import type { BackupData } from './backup'
import * as local from './db'
import { fullLedgerFile, type LedgerData } from './fullLedgerBackup'
import { toCents } from './money'
import { cloudMode } from './storageMode'

type ApiTransaction = Omit<Transaction, 'amount'> & { amountCents: number }
type LedgerResponse = { data: LedgerData; revision: number }
type SaveMode = 'create' | 'edit'

const fetchLedger = () => requestApi<LedgerResponse>('/ledger')
const write = (path: string, method: 'POST' | 'PUT' | 'DELETE', body?: unknown) => sendApi<void>(path, method, body)

export async function loadLedgerSnapshot(): Promise<local.LedgerSnapshot> {
  if (!cloudMode) return local.loadLedgerSnapshot()
  const [{ data }, hidden, background] = await Promise.all([
    fetchLedger(),
    local.getPreference('savings-amounts-hidden').catch(() => null),
    local.getPreference('balance-card-background').catch(() => null),
  ])
  return { ...data, savingsAmountsHidden: hidden === 'true', balanceCardBackground: background }
}

export const ensureGeneralSavingsBucket = () => cloudMode ? Promise.resolve() : local.ensureGeneralSavingsBucket()

function transactionInput({ amount, ...fields }: Transaction): ApiTransaction {
  return { ...fields, amountCents: toCents(amount) }
}

export async function createTransaction(transaction: Transaction) {
  if (!cloudMode) return local.saveTransaction(transaction)
  await sendApi('/transactions', 'POST', transactionInput(transaction))
}

export async function editTransaction(transaction: Transaction) {
  if (!cloudMode) return local.saveTransaction(transaction)
  await sendApi(`/transactions/${encodeURIComponent(transaction.id)}`, 'PATCH', transactionInput(transaction))
}

export async function deleteTransaction(id: string) {
  if (!cloudMode) return local.deleteTransaction(id)
  await write(`/transactions/${encodeURIComponent(id)}`, 'DELETE')
}

export const saveBudget = (budget: MonthlyBudget) => cloudMode ? write('/budgets/monthly', 'PUT', budget) : local.saveBudget(budget)
export const deleteBudget = (month: string) => cloudMode ? write(`/budgets/monthly/${encodeURIComponent(month)}`, 'DELETE') : local.deleteBudget(month)
export const inheritPreviousBudget = (month: string) => cloudMode ? write(`/budgets/monthly/${encodeURIComponent(month)}/inherit`, 'POST') : local.inheritPreviousBudget(month)
export const saveCategoryBudget = (budget: CategoryBudget, mode: SaveMode) => cloudMode ? write('/budgets/categories', 'PUT', { budget, mode }) : local.saveCategoryBudget(budget, mode)
export const deleteCategoryBudget = (month: string, category: string) => cloudMode ? write(`/budgets/categories/${encodeURIComponent(month)}?${new URLSearchParams({ category })}`, 'DELETE') : local.deleteCategoryBudget(month, category)

export const saveSavingsBucket = (bucket: SavingsBucket) => cloudMode ? write('/savings/buckets', 'PUT', bucket) : local.saveSavingsBucket(bucket)
export const saveSavingsMovement = (movement: SavingsMovement) => cloudMode ? write('/savings/movements', 'PUT', movement) : local.saveSavingsMovement(movement)
export const deleteSavingsMovement = (id: string) => cloudMode ? write(`/savings/movements?${new URLSearchParams({ id })}`, 'DELETE') : local.deleteSavingsMovement(id)
export const calibrateDisposableBalance = (amount: number) => cloudMode ? write('/ledger/opening-balance', 'PUT', { amount }) : local.calibrateDisposableBalance(amount)

export const saveBillTemplate = (template: BillTemplateDraft, mode: SaveMode) => cloudMode ? write('/templates', 'PUT', { template, mode }) : local.saveBillTemplate(template, mode)
export const deleteBillTemplate = (id: string) => cloudMode ? write(`/templates?${new URLSearchParams({ id })}`, 'DELETE') : local.deleteBillTemplate(id)
export const setBillReminderPaused = (id: string, paused: boolean) => cloudMode ? write('/templates/reminder/pause', 'PUT', { id, paused }) : local.setBillReminderPaused(id, paused)
export const skipBillReminder = (id: string, date: string) => cloudMode ? write('/templates/reminder/skip', 'POST', { id, date }) : local.skipBillReminder(id, date)
export const confirmBillReminder = (id: string, date: string, transaction: Transaction) => cloudMode ? write('/templates/reminder/confirm', 'POST', { id, date, transaction }) : local.confirmBillReminder(id, date, transaction)

export const clearAllData = () => cloudMode ? write('/ledger', 'DELETE') : local.clearAllData()
export const getBackupStatus = () => cloudMode ? requestApi<{ lastExportAt: string | null; changes: number }>('/ledger/backup-status') : local.getBackupStatus()
export const recordBackupExport = (revision: number) => cloudMode ? write('/ledger/backup-status', 'PUT', { revision }) : local.recordBackupExport(revision)
export const loadBackupSnapshot = (): Promise<{ data: BackupData; revision: number }> => cloudMode ? fetchLedger() : local.loadBackupSnapshot()
export const importBackupData = (data: BackupData, mode: local.ImportMode) => cloudMode ? write('/ledger/import/backup', 'POST', { data, mode }) : local.importBackupData(data, mode)
export const importNewTransactions = (transactions: Transaction[]) => cloudMode ? sendApi<{ added: number; skipped: number }>('/ledger/import/csv', 'POST', { transactions }) : local.importNewTransactions(transactions)

export const loadFullLedger = async (): Promise<LedgerData> => cloudMode ? (await fetchLedger()).data : local.loadLedgerSnapshot()
export const readLocalLedger = (): Promise<LedgerData> => local.loadLedgerSnapshot()
export const importFullLedger = (data: LedgerData) => write('/ledger/import/full', 'POST', fullLedgerFile(data))
