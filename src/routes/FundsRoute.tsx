import { useEffect } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import { useAppData } from '../context/AppDataContext'
import { usePageMemory } from '../context/PageStateContext'
import { useLedgerNavigation } from '../hooks/useLedgerNavigation'
import { currentMonth, getMonthEndDate, isSupportedOccurredAt } from '../lib/dates'
import { FundsPage, type FundsTab } from '../pages/FundsPage'
import { monthPath } from './ledgerPaths'

export function FundsRoute() {
  const [params, setParams] = useSearchParams()
  const { open, back, canGoBack } = useLedgerNavigation()
  const location = useLocation()
  const memory = usePageMemory()
  const data = useAppData()
  const tab: FundsTab = params.get('tab') === 'budget' ? 'budget' : 'savings'
  const monthParam = params.get('month') ?? ''
  const rememberedMonth = memory?.get('budget-month')
  const budgetMonth = isSupportedOccurredAt(`${monthParam}-01`)
    ? monthParam
    : typeof rememberedMonth === 'string' ? rememberedMonth : currentMonth()
  useEffect(() => {
    memory?.set('funds-tab', tab)
    if (tab === 'budget') memory?.set('budget-month', budgetMonth)
  }, [memory, tab, budgetMonth])

  function updateParams(key: string, value: string) {
    const next = new URLSearchParams(params)
    next.set(key, value)
    setParams(next, { replace: true, state: location.state })
  }

  return <FundsPage
    tab={tab}
    budgetMonth={budgetMonth}
    transactions={data.transactions}
    budgets={data.budgets}
    categoryBudgets={data.categoryBudgets}
    savingsBuckets={data.savingsBuckets}
    savingsMovements={data.savingsMovements}
    openingDisposableBalance={data.openingDisposableBalance}
    amountsHidden={data.savingsAmountsHidden}
    onBack={canGoBack ? () => back('/') : undefined}
    onTabChange={(value) => updateParams('tab', value)}
    onBudgetMonthChange={(value) => updateParams('month', value)}
    mutateLedger={data.mutateLedger}
    onCalibrateBalance={data.calibrateBalance}
    onToggleAmountsHidden={data.toggleSavingsAmountsHidden}
    onOpenMonth={(month) => open(monthPath(month, { type: 'expense', scope: 'daily' }))}
    onOpenCategory={(month, category) => open('/stats/search', { searchFilters: {
      year: month.slice(0, 4), startDate: `${month}-01`, endDate: getMonthEndDate(month),
      type: 'expense', expenseScope: 'daily', category,
    } })}
  />
}
