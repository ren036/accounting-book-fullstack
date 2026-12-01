import { isSupportedOccurredAt } from '../lib/dates'
import { fromCents, toCents } from '../lib/money'
import { sumTransactionAmounts } from './summary'
import { isDailyExpense, searchTransactions, type Transaction, type TransactionScope, type TransactionType } from './transaction'

export type TransactionSearchFilters = {
  year: string
  type: 'all' | TransactionType
  expenseScope: TransactionScope
  category: string
  startDate: string
  endDate: string
  minAmount: string
  maxAmount: string
}

export const defaultSearchFilters: TransactionSearchFilters = {
  year: 'all', type: 'all', expenseScope: 'all', category: '', startDate: '', endDate: '', minAmount: '', maxAmount: '',
}

export function validateSearchFilters(filters: TransactionSearchFilters): string | null {
  if (filters.year !== 'all' && !isSupportedOccurredAt(`${filters.year}-01-01`)) return '请选择有效年份'
  for (const date of [filters.startDate, filters.endDate]) {
    if (date && (date.length !== 10 || !isSupportedOccurredAt(date))) return '请选择有效日期'
  }
  if (filters.startDate && filters.endDate && filters.startDate > filters.endDate) return '开始日期不能晚于结束日期'
  for (const value of [filters.minAmount, filters.maxAmount]) {
    if (value.trim() && (!/^\d+(?:\.\d{1,2})?$/.test(value.trim()) || !Number.isSafeInteger(toCents(Number(value))))) return '金额须为不小于 0 的数字，最多两位小数'
  }
  if (filters.minAmount.trim() && filters.maxAmount.trim() && Number(filters.minAmount) > Number(filters.maxAmount)) return '最低金额不能大于最高金额'
  return null
}

export function filterSearchTransactions(transactions: Transaction[], query: string, filters: TransactionSearchFilters): Transaction[] {
  if (validateSearchFilters(filters)) return []
  const min = filters.minAmount.trim() ? toCents(Number(filters.minAmount)) : null
  const max = filters.maxAmount.trim() ? toCents(Number(filters.maxAmount)) : null
  const filtered = transactions.filter((transaction) => {
    const date = transaction.occurredAt.slice(0, 10)
    const amount = toCents(transaction.amount)
    return (filters.year === 'all' || date.startsWith(`${filters.year}-`))
      && (filters.type === 'all' || transaction.type === filters.type)
      && (filters.expenseScope !== 'daily' || transaction.type === 'income' || isDailyExpense(transaction))
      && (!filters.category || transaction.category === filters.category)
      && (!filters.startDate || date >= filters.startDate)
      && (!filters.endDate || date <= filters.endDate)
      && (min === null || amount >= min) && (max === null || amount <= max)
  })
  return searchTransactions(filtered, query)
}

export function summarizeSearchResults(transactions: Transaction[]) {
  const { incomeCents, expenseCents } = sumTransactionAmounts(transactions)
  return { income: fromCents(incomeCents), expense: fromCents(expenseCents), balance: fromCents(incomeCents - expenseCents) }
}

export function countSearchFilters(filters: TransactionSearchFilters): number {
  return Number(filters.year !== 'all') + Number(filters.type !== 'all') + Number(filters.expenseScope !== 'all')
    + Number(Boolean(filters.category)) + Number(Boolean(filters.startDate || filters.endDate))
    + Number(Boolean(filters.minAmount.trim() || filters.maxAmount.trim()))
}
