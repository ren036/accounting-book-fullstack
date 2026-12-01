import { useMemo } from 'react'
import { CollapsibleTransactionSearch } from '../components/CollapsibleTransactionSearch'
import { TransactionGroups } from '../components/TransactionGroups'
import { CategoryChart } from '../components/StatisticsCharts'
import type { MonthlyBudget } from '../domain/budget'
import { summarizeBudgetSpending } from '../domain/budget'
import { filterMonthTransactionsByType, groupMonthTransactionsByDay, summarizeCategoriesByPrefix, summarizeMonth } from '../domain/summary'
import { filterTransactionsByScope, searchTransactions, type Transaction, type TransactionScope, type TransactionType } from '../domain/transaction'
import { currentMonth, shiftMonth } from '../lib/dates'
import { formatMoney } from '../lib/money'
import { ActionIcon, Box, Button, Group, Paper, Progress, SegmentedControl, Select, SimpleGrid, Stack, Text } from '@mantine/core'
import { ArrowLeft, Plus, SlidersHorizontal } from 'lucide-react'
import { EmptyState, SummaryMetric, balanceColor } from '../ui/display'
import { PageLayout } from '../ui/layout'
import { usePageState } from '../context/PageStateContext'

type MonthTransactionsPageProps = {
  month: string
  transactions: Transaction[]
  budget?: MonthlyBudget
  budgetMonths: string[]
  categoryBudgetCount: number
  activeType: TransactionType
  onTypeChange: (value: TransactionType) => void
  expenseScope: TransactionScope
  onExpenseScopeChange: (value: TransactionScope) => void
  onBack: () => void
  onChangeMonth: (month: string) => void
  onOpen: (id: string) => void
  onOpenBudget: () => void
  onOpenSearch: (category?: string) => void
  onCreate?: () => void
}

export function MonthTransactionsPage({ month, transactions, budget, budgetMonths, categoryBudgetCount, activeType, onTypeChange, expenseScope, onExpenseScopeChange, onBack, onChangeMonth, onOpen, onOpenBudget, onOpenSearch, onCreate }: MonthTransactionsPageProps) {
  const [searchQuery, setSearchQuery] = usePageState(`month-search:${month}`, '')
  const selectableMonths = useMemo(() => {
    const recordedMonths = transactions
      .map((transaction) => transaction.occurredAt.slice(0, 7))
      .filter((value) => /^\d{4}-(0[1-9]|1[0-2])$/.test(value))
    const boundaries = [...recordedMonths, ...budgetMonths, currentMonth(), month].sort()
    const oldestMonth = boundaries[0]
    const newestMonth = boundaries.at(-1) ?? month
    const options: string[] = []

    for (let value = newestMonth; value >= oldestMonth; value = shiftMonth(value, -1)) {
      options.push(value)
    }
    return options
  }, [month, transactions, budgetMonths])
  const daily = expenseScope === 'daily'
  const scopedTransactions = filterTransactionsByScope(transactions, expenseScope)
  const summary = summarizeMonth(transactions, month, expenseScope)
  const budgetProgress = budget ? summarizeBudgetSpending(summary.dailyExpense, budget.amount) : null
  const budgetBarPercentage = budgetProgress ? Math.min(Math.max(budgetProgress.percentage, 0), 100) : 0
  const filteredTransactions = searchTransactions(
    filterMonthTransactionsByType(scopedTransactions, month, activeType),
    searchQuery
  )
  const categories = summarizeCategoriesByPrefix(filteredTransactions, month, activeType)
  const groups = groupMonthTransactionsByDay(filteredTransactions, month)
  const typeLabel = activeType === 'income' ? '收入' : daily ? '日常消费' : '支出'
  const emptyText = searchQuery.trim()
    ? '没有找到匹配的账单'
    : `这个月还没有${typeLabel}`

  return (
    <PageLayout gap="xs" headerGap="xs" contentGap="sm" paddingTop="xs" header={<>
        <Group justify="space-between" wrap="nowrap">
          <ActionIcon color="dark" variant="subtle" size="lg" aria-label="返回" onClick={onBack}><ArrowLeft size={22} /></ActionIcon>
          <Select
            w={210}
            aria-label="选择账单月份"
            value={month}
            data={selectableMonths.map((value) => ({ value, label: `${value.replace('-', '年')}月账单` }))}
            onChange={(value) => value && onChangeMonth(value)}
            allowDeselect={false}
          />
          <Box w={36} aria-hidden="true" />
        </Group>

        <SegmentedControl
          fullWidth
          aria-label="支出范围"
          data={[{ label: '全部支出', value: 'all' }, { label: '日常消费', value: 'daily' }]}
          value={expenseScope}
          onChange={(value) => onExpenseScopeChange(value as TransactionScope)}
        />
        <Paper p="sm"><SimpleGrid cols={daily ? 4 : 3} spacing="xs">
          <SummaryMetric label="收入" value={formatMoney(summary.income)} color="teal.7" />
          <SummaryMetric label={daily ? '日常消费' : '总支出'} value={formatMoney(summary.expense)} />
          {daily && <SummaryMetric label="日常结余" value={formatMoney(summary.balance)} color={balanceColor(summary.balance)} />}
          <SummaryMetric label="实际结余" value={formatMoney(summary.actualBalance)} color={balanceColor(summary.actualBalance)} />
        </SimpleGrid></Paper>
        <Paper p="sm">
          <Stack gap={6}>
          <Group justify="space-between" align="flex-end">
            <Group gap="xs">
              <Text size="sm" c="dimmed">{!budget && categoryBudgetCount > 0 ? '分类预算' : '本月总预算'}</Text>
              <Text fw={700}>{budget ? formatMoney(budget.amount) : categoryBudgetCount > 0 ? `${categoryBudgetCount} 项` : '未设置'}</Text>
            </Group>
            <Group gap="xs">
              {budgetProgress && <Text fw={700} c={budgetProgress.remaining < 0 ? 'red.6' : 'teal.7'}>{budgetProgress.percentage.toFixed(0)}%</Text>}
              <Button size="compact-xs" variant="light" onClick={onOpenBudget}>{budget || categoryBudgetCount > 0 ? '管理预算' : '设置预算'}</Button>
            </Group>
          </Group>
          {budgetProgress && (
            <>
              <Progress value={budgetBarPercentage} color={budgetProgress.percentage > 100 ? 'red' : 'teal'} size={6} aria-label="预算使用进度" />
              <Group justify="space-between"><Text size="xs" c="dimmed">日常消费 {formatMoney(budgetProgress.spent)}</Text><Text size="xs" c="dimmed">{budgetProgress.remaining < 0 ? '超出' : '剩余'} {formatMoney(Math.abs(budgetProgress.remaining))}</Text></Group>
            </>
          )}
          </Stack>
        </Paper>
        <CollapsibleTransactionSearch value={searchQuery} onChange={setSearchQuery}>
          <SegmentedControl fullWidth data={[
            { label: '支出', value: 'expense' },
            { label: '收入', value: 'income' },
          ]}
            value={activeType}
            onChange={(value) => onTypeChange(value as TransactionType)}
          />
        </CollapsibleTransactionSearch>
      </>}>
        <Group gap="xs" justify="space-between">
          <Button variant="subtle" color="gray" size="compact-sm" leftSection={<SlidersHorizontal size={16} />} onClick={() => onOpenSearch()}>筛选本月</Button>
          {onCreate && <Button variant="light" size="compact-sm" leftSection={<Plus size={16} />} onClick={onCreate}>记一笔</Button>}
        </Group>
        <CategoryChart
          categories={categories}
          eyebrow="月度构成"
          title={`${typeLabel}分类`}
          totalLabel={activeType === 'expense' && daily ? typeLabel : `总${typeLabel}`}
          onOpenCategory={onOpenSearch}
        />
        {groups.length === 0 ? (
          <EmptyState>{emptyText}</EmptyState>
        ) : (
          <TransactionGroups groups={groups} onOpen={onOpen} />
        )}
    </PageLayout>
  )
}
