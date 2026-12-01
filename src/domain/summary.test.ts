import { describe, expect, it } from 'vitest'
import { getAvailableStatYears, summarizeCategoriesByPrefix, summarizeMonth, summarizeYearMonths } from './summary'
import { summarizeBudget, summarizeBudgetSpending } from './budget'
import { summarizeDisposable } from './savings'
import { summarizeSearchResults } from './transactionSearch'
import { filterTransactionsByScope, type Transaction } from './transaction'

const expense: Transaction = { id: 'a', type: 'expense', amount: 25, category: '餐饮', note: '', occurredAt: '2026-12-19', includeInBudget: false }

describe('statistical periods', () => {
  it('uses the same cents and spending scopes across the dashboard, statistics, budget and search', () => {
    const transactions: Transaction[] = [
      { ...expense, type: 'income', id: 'income', amount: 1 },
      { ...expense, id: 'daily-1', amount: 0.1, includeInBudget: true },
      { ...expense, id: 'daily-2', amount: 0.2, includeInBudget: true },
      { ...expense, id: 'non-daily', amount: 0.05 },
    ]
    const month = summarizeMonth(transactions, '2026-12')
    expect(month).toMatchObject({ income: 1, totalExpense: 0.35, dailyExpense: 0.3, actualBalance: 0.65 })
    expect(summarizeYearMonths(transactions, '2026', '2026-12', 'daily')[0]).toMatchObject({
      ...month, expense: 0.3, balance: 0.7,
    })
    const budget = { month: '2026-12', amount: 0.31 }
    expect(summarizeBudgetSpending(month.dailyExpense, budget.amount)).toEqual(summarizeBudget(transactions, budget))
    expect(summarizeBudget(transactions, budget)).toMatchObject({ spent: 0.3, remaining: 0.01 })
    expect(summarizeSearchResults(transactions)).toEqual({ income: 1, expense: 0.35, balance: 0.65 })
    expect(summarizeSearchResults(filterTransactionsByScope(transactions, 'daily')).expense).toBe(0.3)
    expect(summarizeCategoriesByPrefix(transactions, '2026-12', 'expense')[0].amount).toBe(0.35)
    expect(summarizeDisposable(transactions, [], 0).balance).toBe(0.65)
  })

  it('includes recorded later months even when viewing daily consumption before those dates', () => {
    const months = summarizeYearMonths([expense], '2026', '2026-11', 'daily')
    expect(months[0]).toMatchObject({ month: '2026-12', expense: 0, totalExpense: 25, actualBalance: -25 })
    expect(months.at(-1)?.month).toBe('2026-01')
  })

  it('exposes years with imported bills and omits empty future months after the latest bill', () => {
    const transactions = [{ ...expense, occurredAt: '2028-02-01' }]
    expect(getAvailableStatYears(transactions, '2026-11')).toEqual(['2028', '2026'])
    expect(summarizeYearMonths(transactions, '2028', '2026-11').map(({ month }) => month)).toEqual(['2028-02', '2028-01'])
  })

  it('offers a year with a budget even if no transactions are recorded for that year', () => {
    expect(getAvailableStatYears([], '2026-11', ['2025-12', '2027-02'])).toEqual(['2027', '2026', '2025'])
  })
})
