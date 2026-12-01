import { useAppData } from '../context/AppDataContext'
import { getTotalSavings, summarizeDisposable } from '../domain/savings'
import { dueReminderDate } from '../domain/templates'
import { useLedgerNavigation } from '../hooks/useLedgerNavigation'
import { useToday } from '../hooks/useToday'
import { currentMonth } from '../lib/dates'
import { DashboardPage } from '../pages/DashboardPage'
import { budgetPath, monthPath, transactionPath } from './ledgerPaths'

export function DashboardRoute() {
  const { open } = useLedgerNavigation()
  const data = useAppData()
  const today = useToday()
  const month = currentMonth()
  const disposableBalance = summarizeDisposable(data.transactions, data.savingsMovements, data.openingDisposableBalance).balance
  return <DashboardPage
    transactions={data.transactions}
    budgets={data.budgets}
    categoryBudgetCount={data.categoryBudgets.filter((budget) => budget.month === month).length}
    balanceCardBackground={data.balanceCardBackground}
    disposableBalance={disposableBalance}
    totalSavings={getTotalSavings(data.savingsMovements, data.savingsBuckets)}
    savingsAmountsHidden={data.savingsAmountsHidden}
    dueBillCount={data.billTemplates.filter((template) => dueReminderDate(template, today)).length}
    onToggleAmountsHidden={data.toggleSavingsAmountsHidden}
    onOpen={(id) => open(transactionPath(id))}
    onCreate={() => open('/entry')}
    onOpenBudget={() => open(budgetPath(month))}
    onOpenSavings={() => open('/funds?tab=savings')}
    onOpenMonth={(selectedMonth, type, scope) => open(monthPath(selectedMonth, { type, scope }))}
    onOpenSearch={() => open('/stats/search')}
    onOpenTemplates={() => open('/templates')}
    onBalanceCardBackgroundChange={data.handleBalanceCardBackgroundChange}
  />
}
