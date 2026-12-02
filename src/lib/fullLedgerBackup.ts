import type { CategoryBudget, MonthlyBudget } from '../domain/budget'
import type { BillTemplate } from '../domain/templates'
import { validateBackupData, type BackupData } from './backup'
import { isSupportedOccurredAt } from './dates'
import { requireDate, requireMoney, requireUniqueIds, validateTransaction } from './dataValidation'

const format = 'accounting-book-full'

export type LedgerData = BackupData & {
  budgets: MonthlyBudget[]
  categoryBudgets: CategoryBudget[]
  billTemplates: BillTemplate[]
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('数据记录格式不正确')
  return value as Record<string, unknown>
}

export function validateBudget(value: unknown): MonthlyBudget {
  const { month, amount } = record(value)
  if (typeof month !== 'string' || !isSupportedOccurredAt(`${month}-01`)) throw new Error('预算月份无效')
  return { month, amount: requireMoney(amount, '预算金额') }
}

export function validateCategoryBudget(value: unknown): CategoryBudget {
  const budget = validateBudget(value)
  const { category } = record(value)
  if (typeof category !== 'string' || !category.trim()) throw new Error('请选择预算分类')
  return { ...budget, category }
}

export function validateBillTemplate(value: unknown): BillTemplate {
  const item = record(value)
  const { id, type, amount, category, note, includeInBudget } = validateTransaction({ ...item, occurredAt: '2000-01-01' })
  const name = typeof item.name === 'string' ? item.name.trim() : ''
  if (!name || name.length > 40) throw new Error('模板名称须为 1 至 40 个字符')
  let reminder: BillTemplate['reminder'] = null
  if (item.reminder !== null) {
    const { frequency, startDate, paused } = record(item.reminder)
    if ((frequency !== 'weekly' && frequency !== 'monthly' && frequency !== 'yearly') || typeof paused !== 'boolean') throw new Error('请选择有效的周期')
    const date = requireDate(startDate)
    if (date.length !== 10) throw new Error('请选择有效的提醒日期')
    reminder = { frequency, startDate: date, paused }
  }
  const lastHandledDate = item.lastHandledDate === null ? null : requireDate(item.lastHandledDate)
  if (lastHandledDate && lastHandledDate.length !== 10) throw new Error('提醒处理日期无效')
  return { id, name, type, amount, category, note, includeInBudget, reminder, lastHandledDate }
}

export function isFullLedgerFile(value: unknown): boolean {
  return !!value && typeof value === 'object' && 'format' in value && value.format === format
}

export function fullLedgerFile(data: LedgerData) {
  const { transactions, savingsBuckets, savingsMovements, openingDisposableBalance, budgets, categoryBudgets, billTemplates } = data
  return { format, version: 1, transactions, savingsBuckets, savingsMovements, openingDisposableBalance, budgets, categoryBudgets, billTemplates }
}

export function parseFullLedger(value: unknown): LedgerData {
  const item = record(value)
  if (!isFullLedgerFile(value) || item.version !== 1) throw new Error('完整账本版本不受支持')
  if (!Array.isArray(item.budgets) || !Array.isArray(item.categoryBudgets) || !Array.isArray(item.billTemplates)) throw new Error('文件缺少预算或模板数据')
  const data = validateBackupData(item)
  const budgets = item.budgets.map(validateBudget)
  const categoryBudgets = item.categoryBudgets.map(validateCategoryBudget)
  const billTemplates = item.billTemplates.map(validateBillTemplate)
  requireUniqueIds(budgets.map(({ month }) => ({ id: month })), '总预算')
  requireUniqueIds(categoryBudgets.map(({ month, category }) => ({ id: JSON.stringify([month, category]) })), '分类预算')
  requireUniqueIds(billTemplates, '账单模板')
  return { ...data, budgets, categoryBudgets, billTemplates }
}
