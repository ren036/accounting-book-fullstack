import type { Transaction } from './transaction'
import { summarizeCategoriesByPrefix, summarizeMonth } from './summary'
import { currentMonth, getMonthEndDate } from '../lib/dates'
import { fromCents, toCents } from '../lib/money'

export type MonthlyBudget = {
  month: string
  amount: number
}

export type CategoryBudget = MonthlyBudget & { category: string }

type BudgetProgress = {
  spent: number
  remaining: number
  percentage: number
}

export function summarizeBudget(transactions: Transaction[], budget: MonthlyBudget): BudgetProgress {
  return summarizeBudgetSpending(summarizeMonth(transactions, budget.month).dailyExpense, budget.amount)
}

export function summarizeBudgetSpending(spent: number, budgetAmount: number): BudgetProgress {
  const spentCents = toCents(spent)
  const budgetCents = toCents(budgetAmount)
  return {
    spent,
    remaining: fromCents(budgetCents - spentCents),
    percentage: budgetCents > 0 ? spentCents / budgetCents * 100 : 0
  }
}

export function summarizeCategoryBudgets(transactions: Transaction[], budgets: CategoryBudget[], month: string) {
  const configured = budgets.filter((budget) => budget.month === month)
  if (configured.length === 0) return []
  const spending = new Map(summarizeCategoriesByPrefix(transactions, `${month}-`, 'expense', 'daily')
    .map(({ category, amount }) => [category, amount]))

  return configured.map((budget) => ({
    budget,
    ...summarizeBudgetSpending(spending.get(budget.category) ?? 0, budget.amount),
  })).sort((a, b) => a.budget.category.localeCompare(b.budget.category, 'zh-CN'))
}

export function getBudgetPace(month: string, remaining: number, today = new Date()) {
  const daysInMonth = Number(getMonthEndDate(month).slice(-2))
  const current = currentMonth(today)
  const remainingDays = month < current ? 0 : month > current ? daysInMonth : daysInMonth - today.getDate() + 1
  return {
    remainingDays,
    dailyAllowance: remainingDays ? fromCents(Math.floor(Math.max(toCents(remaining), 0) / remainingDays)) : null,
    period: month < current ? 'past' as const : month > current ? 'future' as const : 'current' as const,
  }
}
