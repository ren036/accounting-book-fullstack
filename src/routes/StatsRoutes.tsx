import { lazy } from 'react'
import { Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useAppData } from '../context/AppDataContext'
import { usePageMemory, usePageState } from '../context/PageStateContext'
import { getAvailableStatYears } from '../domain/summary'
import type { TransactionScope, TransactionType } from '../domain/transaction'
import { defaultSearchFilters } from '../domain/transactionSearch'
import { useLedgerNavigation } from '../hooks/useLedgerNavigation'
import { currentMonth, currentYear, getMonthEndDate, isSupportedOccurredAt, todayInputValue } from '../lib/dates'
import { budgetPath, monthPath, transactionPath } from './ledgerPaths'

const StatsPage = lazy(async () => ({ default: (await import('../pages/StatsPage')).StatsPage }))
const TransactionSearchPage = lazy(async () => ({ default: (await import('../pages/TransactionSearchPage')).TransactionSearchPage }))
const MonthTransactionsPage = lazy(async () => ({ default: (await import('../pages/MonthTransactionsPage')).MonthTransactionsPage }))

function getBudgetMonths({ budgets, categoryBudgets }: ReturnType<typeof useAppData>) {
  return [...new Set([...budgets, ...categoryBudgets].map(({ month }) => month))]
}

function useStatsScope() {
  const [expenseScope, onExpenseScopeChange] = usePageState<TransactionScope>('stats-scope', 'daily')
  return { expenseScope, onExpenseScopeChange }
}

export function StatsRoute() {
  const scope = useStatsScope()
  const [selectedYear, setYear] = usePageState('stats-year', currentYear())
  const data = useAppData()
  const { open } = useLedgerNavigation()
  const availableYears = getAvailableStatYears(data.transactions, currentMonth(), getBudgetMonths(data))
  const year = availableYears.includes(selectedYear) ? selectedYear : currentYear()
  return <StatsPage
    {...scope}
    transactions={data.transactions}
    budgets={data.budgets}
    categoryBudgets={data.categoryBudgets}
    year={year}
    availableYears={availableYears}
    onYearChange={setYear}
    onOpenMonth={(month, type) => open(monthPath(month, type ? { type, scope: 'all' } : undefined))}
    onOpenBudget={(month) => open(budgetPath(month))}
    onOpenSearch={(category) => open('/stats/search', {
      searchFilters: { year, expenseScope: scope.expenseScope, category: category ?? '', type: category ? 'expense' : 'all' },
    })}
  />
}

export function TransactionSearchRoute() {
  const { key } = useLocation()
  return <TransactionSearchRouteContent key={key} />
}

function TransactionSearchRouteContent() {
  const { key } = useLocation()
  const { open, back, state } = useLedgerNavigation()
  const memory = usePageMemory()
  const data = useAppData()
  const searchId = state?.searchFilters ? `search:${key}` : 'search'
  const sourceQuery = state?.searchQueryKey ? memory?.get(state.searchQueryKey) : undefined
  const [query, setQuery] = usePageState(`${searchId}:query`, typeof sourceQuery === 'string' ? sourceQuery : '')
  const [filters, setFilters] = usePageState(`${searchId}:filters`, { ...defaultSearchFilters, ...state?.searchFilters })
  return <TransactionSearchPage
    transactions={data.transactions}
    query={query}
    filters={filters}
    scrollId={searchId}
    onQueryChange={setQuery}
    onFiltersChange={setFilters}
    onOpen={(id) => open(transactionPath(id))}
    onBack={() => back('/stats')}
  />
}

export function MonthRoute() {
  const scope = useStatsScope()
  const { month = '' } = useParams()
  if (!isSupportedOccurredAt(`${month}-01`)) return <Navigate to="/stats" replace />
  return <MonthRouteContent {...scope} key={month} month={month} />
}

function MonthRouteContent({ month, expenseScope, onExpenseScopeChange }: ReturnType<typeof useStatsScope> & { month: string }) {
  const data = useAppData()
  const { open, back } = useLedgerNavigation()
  const location = useLocation()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [rememberedType, setRememberedType] = usePageState<TransactionType>(`month-type:${month}`, 'expense')
  const typeParam = params.get('type')
  const scopeParam = params.get('scope')
  const type = typeParam === 'income' || typeParam === 'expense' ? typeParam : rememberedType
  const scope = scopeParam === 'all' || scopeParam === 'daily' ? scopeParam : expenseScope
  const monthEnd = getMonthEndDate(month)
  const today = todayInputValue()

  function updateParam(key: string, value: string) {
    const next = new URLSearchParams(params)
    next.set(key, value)
    setParams(next, { replace: true, state: location.state })
  }

  return <MonthTransactionsPage
    month={month}
    transactions={data.transactions}
    budget={data.budgets.find((budget) => budget.month === month)}
    budgetMonths={getBudgetMonths(data)}
    categoryBudgetCount={data.categoryBudgets.filter((budget) => budget.month === month).length}
    activeType={type}
    onTypeChange={(value) => typeParam ? updateParam('type', value) : setRememberedType(value)}
    expenseScope={scope}
    onExpenseScopeChange={(value) => scopeParam ? updateParam('scope', value) : onExpenseScopeChange(value)}
    onBack={() => back('/stats')}
    onChangeMonth={(nextMonth) => navigate(`${monthPath(nextMonth)}${location.search}`, { replace: true, state: location.state })}
    onOpen={(id) => open(transactionPath(id))}
    onOpenBudget={() => open(budgetPath(month))}
    onCreate={month <= currentMonth() ? () => open(`/entry?type=${type}&date=${monthEnd < today ? monthEnd : today}`) : undefined}
    onOpenSearch={(category) => open('/stats/search', {
      searchFilters: { year: month.slice(0, 4), startDate: `${month}-01`, endDate: monthEnd, type, expenseScope: type === 'expense' ? scope : 'all', category: category ?? '' },
      searchQueryKey: `month-search:${month}`,
    })}
  />
}
