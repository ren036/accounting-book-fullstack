import { isDailyExpense, type Transaction, type TransactionScope, type TransactionType } from './transaction'
import { fromCents, toCents } from '../lib/money'

export type MonthSummary = {
  income: number
  expense: number
  balance: number
}

export type CategorySummary = {
  category: string
  amount: number
}

type SpendingSummary = MonthSummary & {
  totalExpense: number
  dailyExpense: number
  actualBalance: number
}

type TransactionTotals = { incomeCents: number; expenseCents: number; dailyExpenseCents: number }

export type MonthDetailSummary = SpendingSummary & {
  month: string
  label: string
}

export type DailyTransactionGroup = {
  date: string
  label: string
  transactions: Transaction[]
}

export function summarizeMonth(transactions: Transaction[], month: string, scope: TransactionScope = 'all'): SpendingSummary {
  return displayTotals(sumTransactionAmounts(transactions, ({ occurredAt }) => occurredAt.startsWith(`${month}-`)), scope)
}

export function summarizeCategoriesByPrefix(
  transactions: Transaction[],
  prefix: string,
  type: TransactionType,
  scope: TransactionScope = 'all'
): CategorySummary[] {
  const totals = transactions
    .filter((transaction) => transaction.type === type && transaction.occurredAt.startsWith(prefix)
      && (scope === 'all' || type === 'income' || isDailyExpense(transaction)))
    .reduce((result, transaction) => {
      result.set(transaction.category, (result.get(transaction.category) ?? 0) + toCents(transaction.amount))
      return result
    }, new Map<string, number>())

  return Array.from(totals)
    .map(([category, cents]) => ({ category, amount: fromCents(cents) }))
    .sort((a, b) => b.amount - a.amount)
}

export function filterMonthTransactionsByType(transactions: Transaction[], month: string, type: TransactionType): Transaction[] {
  return transactions.filter((transaction) => transaction.type === type && transaction.occurredAt.startsWith(month))
}

export function summarizeYear(transactions: Transaction[], year: string, scope: TransactionScope = 'all'): SpendingSummary {
  return displayTotals(sumTransactionAmounts(transactions, ({ occurredAt }) => occurredAt.startsWith(`${year}-`)), scope)
}

export function summarizeYearMonths(transactions: Transaction[], year: string, currentMonth?: string, scope: TransactionScope = 'all'): MonthDetailSummary[] {
  const currentYear = currentMonth?.slice(0, 4)
  const elapsedMonths = !currentYear || year < currentYear ? 12 : year === currentYear ? Number(currentMonth?.slice(5, 7)) : 0
  const totalsByMonth = new Map<number, TransactionTotals>()
  let upperBoundMonth = elapsedMonths
  for (const transaction of transactions) {
    if (!transaction.occurredAt.startsWith(`${year}-`)) continue
    const monthNumber = Number(transaction.occurredAt.slice(5, 7))
    const totals = totalsByMonth.get(monthNumber) ?? emptyTotals()
    addTransaction(totals, transaction)
    totalsByMonth.set(monthNumber, totals)
    upperBoundMonth = Math.max(upperBoundMonth, monthNumber)
  }
  return Array.from({ length: upperBoundMonth }, (_item, index) => upperBoundMonth - index).map((monthNumber) => {
    const month = `${year}-${String(monthNumber).padStart(2, '0')}`
    return {
      ...displayTotals(totalsByMonth.get(monthNumber) ?? emptyTotals(), scope),
      month,
      label: `${monthNumber}月`,
    }
  })
}

export function getAvailableStatYears(transactions: Transaction[], currentMonth: string, budgetMonths: string[] = []): string[] {
  const currentYear = currentMonth.slice(0, 4)
  const dates = [...transactions.map(({ occurredAt }) => occurredAt), ...budgetMonths]
  const recordedYears = dates.map((date) => date.slice(0, 4)).filter((year) => /^\d{4}$/.test(year) && year !== '0000')
  const years = new Set([currentYear, ...recordedYears])
  const oldestYear = Math.min(Number(currentYear), ...Array.from(years, Number))
  for (let year = Number(currentYear); year >= oldestYear; year--) years.add(String(year).padStart(4, '0'))
  return [...years].sort().reverse()
}

export function groupMonthTransactionsByDay(transactions: Transaction[], month: string): DailyTransactionGroup[] {
  return groupTransactionsByDay(transactions.filter((transaction) => transaction.occurredAt.startsWith(month)))
}

export function groupTransactionsByDay(transactions: Transaction[]): DailyTransactionGroup[] {
  const groups = transactions
    .reduce<Record<string, Transaction[]>>((result, transaction) => {
      const date = transaction.occurredAt.slice(0, 10)
      result[date] = result[date] ?? []
      result[date].push(transaction)
      return result
    }, {})

  return Object.entries(groups)
    .sort(([dateA], [dateB]) => dateB.localeCompare(dateA))
    .map(([date, dayTransactions]) => {
      const monthNumber = Number(date.slice(5, 7))
      const dayNumber = Number(date.slice(8, 10))
      return {
        date,
        label: `${monthNumber}月${dayNumber}日`,
        transactions: [...dayTransactions].sort((a, b) => getTimePart(b.occurredAt).localeCompare(getTimePart(a.occurredAt)))
      }
    })
}

function getTimePart(occurredAt: string): string {
  return occurredAt.match(/ (\d{2}:\d{2}:\d{2})$/)?.[1] ?? ''
}

export function sumTransactionAmounts(transactions: Transaction[], matches?: (transaction: Transaction) => boolean): TransactionTotals {
  const totals = emptyTotals()
  for (const transaction of transactions) {
    if (!matches || matches(transaction)) addTransaction(totals, transaction)
  }
  return totals
}

function emptyTotals(): TransactionTotals {
  return { incomeCents: 0, expenseCents: 0, dailyExpenseCents: 0 }
}

function addTransaction(totals: TransactionTotals, transaction: Transaction) {
  const amount = toCents(transaction.amount)
  if (transaction.type === 'income') {
    totals.incomeCents += amount
  } else {
    totals.expenseCents += amount
    if (isDailyExpense(transaction)) totals.dailyExpenseCents += amount
  }
}

function displayTotals(totals: TransactionTotals, scope: TransactionScope): SpendingSummary {
  const expense = scope === 'daily' ? totals.dailyExpenseCents : totals.expenseCents
  return {
    income: fromCents(totals.incomeCents),
    expense: fromCents(expense),
    balance: fromCents(totals.incomeCents - expense),
    totalExpense: fromCents(totals.expenseCents),
    dailyExpense: fromCents(totals.dailyExpenseCents),
    actualBalance: fromCents(totals.incomeCents - totals.expenseCents),
  }
}
