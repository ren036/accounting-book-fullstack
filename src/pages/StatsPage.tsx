import { useRef } from 'react'
import { ExpenseCategoryChart, MonthlyTrendChart } from '../components/StatisticsCharts'
import { summarizeBudgetSpending, type CategoryBudget, type MonthlyBudget } from '../domain/budget'
import { summarizeCategoriesByPrefix, summarizeYear, summarizeYearMonths } from '../domain/summary'
import { filterTransactionsByScope, filterTransactionsByYear, type Transaction, type TransactionScope, type TransactionType } from '../domain/transaction'
import { currentMonth } from '../lib/dates'
import { formatMoney } from '../lib/money'
import { Box, Button, Group, Paper, SegmentedControl, Select, SimpleGrid, Stack, Text, Title, UnstyledButton } from '@mantine/core'
import { ChevronDown, Search } from 'lucide-react'
import { SummaryMetric, balanceColor } from '../ui/display'
import { PageLayout } from '../ui/layout'

type StatsPageProps = {
  transactions: Transaction[]
  budgets: MonthlyBudget[]
  categoryBudgets: CategoryBudget[]
  year: string
  availableYears: string[]
  expenseScope: TransactionScope
  onYearChange: (value: string) => void
  onExpenseScopeChange: (value: TransactionScope) => void
  onOpenMonth: (month: string, type?: TransactionType) => void
  onOpenBudget: (month: string) => void
  onOpenSearch: (category?: string) => void
}

export function StatsPage({ transactions, budgets, categoryBudgets, year, availableYears, expenseScope, onYearChange, onExpenseScopeChange, onOpenMonth, onOpenBudget, onOpenSearch }: StatsPageProps) {
  const chartsRef = useRef<HTMLElement>(null)
  const yearTransactions = filterTransactionsByYear(transactions, year)
  const scopedTransactions = filterTransactionsByScope(yearTransactions, expenseScope)
  const summary = summarizeYear(yearTransactions, year, expenseScope)
  const expenseCategories = summarizeCategoriesByPrefix(scopedTransactions, year, 'expense')
  const months = summarizeYearMonths(yearTransactions, year, currentMonth(), expenseScope)
  const monthsByDate = new Map(months.map((summary) => [summary.month, summary]))
  const yearBudgets = new Map(budgets.filter(({ month }) => month.startsWith(`${year}-`)).map((budget) => [budget.month, budget]))
  const categoryCounts = new Map<string, number>()
  for (const { month } of categoryBudgets) {
    if (month.startsWith(`${year}-`)) categoryCounts.set(month, (categoryCounts.get(month) ?? 0) + 1)
  }
  const overviewMonths = [...new Set([...monthsByDate.keys(), ...yearBudgets.keys(), ...categoryCounts.keys()])].sort().reverse()
  const daily = expenseScope === 'daily'
  const expenseLabel = daily ? '日常消费' : '支出'
  const balanceLabel = daily ? '日常结余' : '结余'

  function openCharts() {
    chartsRef.current?.focus({ preventScroll: true })
    chartsRef.current?.scrollIntoView({ block: 'start' })
  }

  return (
    <PageLayout header={<>
        <Group justify="space-between" gap="md" wrap="nowrap">
          <Title order={2} size="h4">统计分析</Title>
          <Group gap="xs" wrap="nowrap">
            <Button variant="subtle" color="gray" size="compact-sm" leftSection={<Search size={16} aria-hidden />} onClick={() => onOpenSearch()}>搜索本年</Button>
            <Select
              w={110}
              aria-label="统计年份"
              value={year}
              data={availableYears.map((item) => ({ value: item, label: `${item}年` }))}
              onChange={(value) => value && onYearChange(value)}
            />
          </Group>
        </Group>

        <SegmentedControl
          fullWidth
          aria-label="支出范围"
          data={[{ label: '全部支出', value: 'all' }, { label: '日常消费', value: 'daily' }]}
          value={expenseScope}
          onChange={(value) => onExpenseScopeChange(value as TransactionScope)}
        />

        <Paper p="sm">
          <SimpleGrid cols={3}>
            <SummaryMetric label="总收入" value={formatMoney(summary.income)} color="teal.7" />
            <SummaryMetric label={daily ? expenseLabel : '总支出'} value={formatMoney(summary.expense)} />
            <SummaryMetric label={balanceLabel} value={`${summary.balance >= 0 ? '+' : ''}${formatMoney(summary.balance)}`} color={balanceColor(summary.balance)} />
          </SimpleGrid>
        </Paper>

      </>}>
        <Group mt="xs" justify="space-between" align="center" gap="xs" wrap="nowrap">
          <Box miw={0}>
            <Title order={2} size="h4">月度概览</Title>
            <Text size="xs" c="dimmed">实际结余为收入减全部支出，预算只统计日常消费</Text>
          </Box>
          <Button flex="0 0 auto" variant="subtle" color="gray" size="compact-sm" rightSection={<ChevronDown size={14} aria-hidden />} onClick={openCharts}>年度图表</Button>
        </Group>
        <Stack gap="xs">
          {overviewMonths.map((month) => {
            const amounts = monthsByDate.get(month)
            const label = `${Number(month.slice(5))}月`
            const actualBalance = amounts?.actualBalance ?? 0
            const budget = yearBudgets.get(month)
            const remaining = budget ? summarizeBudgetSpending(amounts?.dailyExpense ?? 0, budget.amount).remaining : null
            const budgetExceeded = remaining !== null && remaining < 0
            const categoryCount = categoryCounts.get(month) ?? 0
            const categoryOnly = remaining === null && categoryCount > 0

            return <Paper component="article" p="sm" key={month} aria-label={`${year}年${label}概览`}>
              <UnstyledButton className="ledger-metric-link" type="button" onClick={() => onOpenMonth(month)}>
                <Text size="sm" fw={700}>{label}</Text>
              </UnstyledButton>
              <SimpleGrid cols={4} spacing={4} mt={4}>
                <OverviewMetric month={label} label="收入" value={formatMoney(amounts?.income ?? 0)} color="teal.7" onOpen={() => onOpenMonth(month, 'income')} />
                <OverviewMetric month={label} label="全部支出" value={formatMoney(amounts?.totalExpense ?? 0)} onOpen={() => onOpenMonth(month, 'expense')} />
                <OverviewMetric month={label} label="实际结余" value={formatMoney(actualBalance)} color={balanceColor(actualBalance)} onOpen={() => onOpenMonth(month, 'expense')} />
                <OverviewMetric
                  month={label}
                  label={categoryOnly ? '分类预算' : budgetExceeded ? '预算超出' : '预算剩余'}
                  value={remaining !== null ? formatMoney(Math.abs(remaining)) : categoryOnly ? `${categoryCount} 项` : '未设置'}
                  color={budgetExceeded ? 'red.6' : remaining === null && !categoryOnly ? 'dimmed' : undefined}
                  onOpen={() => onOpenBudget(month)}
                />
              </SimpleGrid>
            </Paper>
          })}
        </Stack>
        <Box component="section" ref={chartsRef} tabIndex={-1} aria-label="年度图表">
          <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
            <MonthlyTrendChart months={months} expenseLabel={expenseLabel} />
            <ExpenseCategoryChart categories={expenseCategories} daily={daily} onOpenCategory={onOpenSearch} />
          </SimpleGrid>
        </Box>
    </PageLayout>
  )
}

function OverviewMetric({ month, label, value, color, onOpen }: { month: string; label: string; value: string; color?: string; onOpen: () => void }) {
  return <UnstyledButton type="button" className="monthly-overview-metric" aria-label={`${month}${label} ${value}`} onClick={onOpen}>
    <SummaryMetric label={label} value={value} color={color} compact />
  </UnstyledButton>
}
