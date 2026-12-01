import { describe, expect, it } from 'vitest'
import type { Transaction } from './transaction'
import { defaultSearchFilters, filterSearchTransactions, summarizeSearchResults, validateSearchFilters } from './transactionSearch'

const transactions: Transaction[] = [
  { id: 'old', type: 'expense', amount: 20, category: '餐饮', note: '早餐', occurredAt: '2025-12-31 23:59:59', includeInBudget: true },
  { id: 'daily', type: 'expense', amount: 30, category: '餐饮', note: '午餐', occurredAt: '2026-01-01 12:00:00', includeInBudget: true },
  { id: 'special', type: 'expense', amount: 500, category: '旅行', note: '酒店', occurredAt: '2026-01-02', includeInBudget: false },
  { id: 'income', type: 'income', amount: 1000, category: '工资', note: '', occurredAt: '2026-01-03', includeInBudget: false },
]

describe('combined transaction search', () => {
  it('includes all years by default and can restrict to a selected year', () => {
    expect(filterSearchTransactions(transactions, '', defaultSearchFilters)).toEqual(transactions)
    expect(filterSearchTransactions(transactions, '', { ...defaultSearchFilters, year: '2025' }).map(({ id }) => id)).toEqual(['old'])
  })

  it('combines keyword, date, category, type and inclusive amount limits', () => {
    const filters = { ...defaultSearchFilters, type: 'expense' as const, category: '餐饮', startDate: '2025-12-31', endDate: '2026-01-01', minAmount: '20', maxAmount: '30' }
    expect(filterSearchTransactions(transactions, '午餐', filters).map(({ id }) => id)).toEqual(['daily'])
    expect(filterSearchTransactions(transactions, '', filters).map(({ id }) => id)).toEqual(['old', 'daily'])
  })

  it('includes the whole end date even with a time part and supports open date bounds', () => {
    expect(filterSearchTransactions(transactions, '', { ...defaultSearchFilters, endDate: '2025-12-31' }).map(({ id }) => id)).toEqual(['old'])
    expect(filterSearchTransactions(transactions, '', { ...defaultSearchFilters, startDate: '2026-01-02' }).map(({ id }) => id)).toEqual(['special', 'income'])
  })

  it('daily expense scope excludes special expenses while retaining income', () => {
    expect(filterSearchTransactions(transactions, '', { ...defaultSearchFilters, expenseScope: 'daily' }).map(({ id }) => id)).toEqual(['old', 'daily', 'income'])
    expect(filterSearchTransactions(transactions, '', { ...defaultSearchFilters, type: 'income' })).toEqual([transactions[3]])
  })

  it('treats a zero upper limit as a real bound and supports historical categories', () => {
    expect(filterSearchTransactions(transactions, '', { ...defaultSearchFilters, maxAmount: '0' })).toEqual([])
    expect(filterSearchTransactions([{ ...transactions[0], category: '旧分类' }], '', { ...defaultSearchFilters, category: '旧分类' })).toHaveLength(1)
  })

  it.each([
    { startDate: '2026-02-01', endDate: '2026-01-01' },
    { startDate: '2026-02-30' }, { minAmount: '30', maxAmount: '20' },
    { minAmount: '-1' }, { maxAmount: 'abc' }, { minAmount: '0.001' },
  ])('rejects invalid ranges %j without returning misleading results', (change) => {
    const filters = { ...defaultSearchFilters, ...change }
    expect(validateSearchFilters(filters)).toBeTruthy()
    expect(filterSearchTransactions(transactions, '', filters)).toEqual([])
  })

  it('summarizes all matched results accurately in cents, including those outside the rendered page', () => {
    const results = Array.from({ length: 101 }, (_, index) => ({ ...transactions[0], id: String(index), amount: 0.1 }))
    expect(summarizeSearchResults(results)).toEqual({ income: 0, expense: 10.1, balance: -10.1 })
    expect(summarizeSearchResults(transactions)).toEqual({ income: 1000, expense: 550, balance: 450 })
    expect(summarizeSearchResults([])).toEqual({ income: 0, expense: 0, balance: 0 })
  })
})
