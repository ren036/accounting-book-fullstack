import { useMemo, useState } from 'react'
import { ActionIcon, Alert, Box, Button, Drawer, Group, NativeSelect, Paper, SegmentedControl, SimpleGrid, Stack, Text, TextInput, Title } from '@mantine/core'
import { ArrowLeft, Search, SlidersHorizontal, X } from 'lucide-react'
import { TransactionGroups } from '../components/TransactionGroups'
import { expenseCategories, incomeCategories } from '../domain/categories'
import { groupTransactionsByDay } from '../domain/summary'
import type { Transaction } from '../domain/transaction'
import { countSearchFilters, defaultSearchFilters, filterSearchTransactions, summarizeSearchResults, validateSearchFilters, type TransactionSearchFilters } from '../domain/transactionSearch'
import { currentYear } from '../lib/dates'
import { formatMoney } from '../lib/money'
import { balanceColor, EmptyState, SummaryMetric } from '../ui/display'
import { PageLayout } from '../ui/layout'

type TransactionSearchPageProps = {
  transactions: Transaction[]
  query: string
  filters: TransactionSearchFilters
  scrollId?: string
  onQueryChange: (value: string) => void
  onFiltersChange: (value: TransactionSearchFilters) => void
  onOpen: (id: string) => void
  onBack: () => void
}

const transactionTypes = [{ label: '全部收支', value: 'all' }, { label: '支出', value: 'expense' }, { label: '收入', value: 'income' }]

export function TransactionSearchPage({ transactions, query, filters, scrollId, onQueryChange, onFiltersChange, onOpen, onBack }: TransactionSearchPageProps) {
  const [filterOpen, setFilterOpen] = useState(false)
  const [draft, setDraft] = useState(filters)
  const draftError = validateSearchFilters(draft)
  const availableYears = useMemo(() => {
    const years = new Set([currentYear(), ...transactions.map((item) => item.occurredAt.slice(0, 4))])
    if (filters.year !== 'all') years.add(filters.year)
    return [...years].sort().reverse()
  }, [transactions, filters.year])
  const appliedCategory = draft.type === filters.type ? filters.category : ''
  const categories = useMemo(() => {
    const defaults = draft.type === 'income' ? incomeCategories : draft.type === 'expense' ? expenseCategories : [...expenseCategories, ...incomeCategories]
    const recorded = transactions.filter((item) => draft.type === 'all' || item.type === draft.type).map((item) => item.category)
    return [...new Set([...defaults, ...recorded, appliedCategory].filter(Boolean))]
  }, [transactions, draft.type, appliedCategory])
  const results = useMemo(() => filterSearchTransactions(transactions, query, filters), [transactions, query, filters])
  const groups = useMemo(() => groupTransactionsByDay(results).map((group) => ({ ...group, label: filters.year === 'all' ? `${group.date.slice(0, 4)}年${group.label}` : group.label })), [results, filters.year])
  const summary = useMemo(() => summarizeSearchResults(results), [results])
  const filterCount = countSearchFilters(filters)
  const conditionText = [
    filters.year === 'all' ? '全部年份' : `${filters.year}年`,
    transactionTypes.find(({ value }) => value === filters.type)?.label,
    filters.expenseScope === 'daily' ? '支出仅含日常消费' : '', filters.category,
    filters.startDate || filters.endDate ? `${filters.startDate || '不限开始'} 至 ${filters.endDate || '不限结束'}` : '',
    filters.minAmount || filters.maxAmount ? `金额 ${filters.minAmount || '0'} 至 ${filters.maxAmount || '不限'}` : '',
  ].filter(Boolean).join(' · ')

  function changeType(type: TransactionSearchFilters['type'], current: TransactionSearchFilters): TransactionSearchFilters {
    return { ...current, type, category: '', expenseScope: type === 'income' ? 'all' : current.expenseScope }
  }

  return (
    <>
      <PageLayout gap="sm" headerGap="sm" contentGap="sm" paddingTop="xs" scrollId={scrollId} header={<>
        <Group justify="space-between" wrap="nowrap">
          <ActionIcon color="dark" variant="subtle" size="lg" aria-label="返回" onClick={onBack}><ArrowLeft size={22} /></ActionIcon>
          <Title order={2} size="h4">搜索账单</Title>
          <Box w={36} aria-hidden="true" />
        </Group>
        <TextInput
          aria-label="搜索账单"
          leftSection={<Search aria-hidden="true" size={19} strokeWidth={2.2} />}
          rightSection={query ? <ActionIcon color="ink" variant="light" size="sm" aria-label="清空搜索" onClick={() => onQueryChange('')}><X aria-hidden="true" size={15} /></ActionIcon> : undefined}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder="搜索分类、备注、金额或收支类型"
          type="search" value={query} size="md"
        />
        <Group gap="xs" wrap="nowrap">
          <SegmentedControl flex={1} fullWidth aria-label="收支类型" data={transactionTypes} value={filters.type} onChange={(value) => onFiltersChange(changeType(value as TransactionSearchFilters['type'], filters))} />
          <Button variant="light" px="sm" leftSection={<SlidersHorizontal size={16} />} onClick={() => { setDraft({ ...filters }); setFilterOpen(true) }}>筛选{filterCount ? ` (${filterCount})` : ''}</Button>
        </Group>
        <Text size="xs" c="dimmed" lineClamp={2}>{conditionText}</Text>
        <Paper p="sm" aria-label="筛选结果合计">
          <SimpleGrid cols={3} spacing="xs">
            <SummaryMetric label="收入合计" value={formatMoney(summary.income)} color="teal.7" />
            <SummaryMetric label="支出合计" value={formatMoney(summary.expense)} />
            <SummaryMetric label="收支结余" value={formatMoney(summary.balance)} color={balanceColor(summary.balance)} />
          </SimpleGrid>
        </Paper>
      </>}>
        <Group justify="space-between" align="center">
          <Text size="sm" fw={700}>找到 {results.length} 笔</Text>
          {filterCount > 0 && <Button variant="subtle" color="gray" size="compact-xs" onClick={() => onFiltersChange({ ...defaultSearchFilters })}>清除筛选</Button>}
        </Group>
        {groups.length === 0 ? <EmptyState>{query.trim() || filterCount ? '没有找到符合条件的账单' : '还没有账单'}</EmptyState> : <TransactionGroups groups={groups} onOpen={onOpen} />}
      </PageLayout>

      <Drawer opened={filterOpen} onClose={() => setFilterOpen(false)} title="筛选账单" position="bottom" size="85%">
        <Stack component="form" gap="md" pb="env(safe-area-inset-bottom)" onSubmit={(event) => {
          event.preventDefault()
          if (draftError) return
          onFiltersChange({ ...draft, minAmount: draft.minAmount.trim(), maxAmount: draft.maxAmount.trim() }); setFilterOpen(false)
        }}>
          <NativeSelect label="年份" value={draft.year} onChange={(event) => setDraft({ ...draft, year: event.target.value })} data={[{ value: 'all', label: '全部年份' }, ...availableYears.map((year) => ({ value: year, label: `${year}年` }))]} />
          <NativeSelect label="收支类型" value={draft.type} onChange={(event) => setDraft(changeType(event.target.value as TransactionSearchFilters['type'], draft))} data={transactionTypes} />
          <NativeSelect label="分类" value={draft.category} onChange={(event) => setDraft({ ...draft, category: event.target.value })} data={[{ value: '', label: '全部分类' }, ...categories.map((category) => ({ value: category, label: category }))]} />
          {draft.type !== 'income' && <Box><Text size="sm" fw={500} mb={4}>支出范围</Text><SegmentedControl fullWidth aria-label="支出范围" value={draft.expenseScope} onChange={(value) => setDraft({ ...draft, expenseScope: value as TransactionSearchFilters['expenseScope'] })} data={[{ value: 'all', label: '全部支出' }, { value: 'daily', label: '仅日常消费' }]} /></Box>}
          <SimpleGrid cols={2} spacing="xs">
            <TextInput label="开始日期" type="date" value={draft.startDate} onChange={(event) => setDraft({ ...draft, startDate: event.target.value })} />
            <TextInput label="结束日期" type="date" value={draft.endDate} onChange={(event) => setDraft({ ...draft, endDate: event.target.value })} />
          </SimpleGrid>
          <Text size="xs" c="dimmed" mt={-8}>包含起止日期；年份和日期范围同时生效。</Text>
          <SimpleGrid cols={2} spacing="xs">
            <TextInput label="最低金额" inputMode="decimal" placeholder="不限" value={draft.minAmount} onChange={(event) => setDraft({ ...draft, minAmount: event.target.value })} />
            <TextInput label="最高金额" inputMode="decimal" placeholder="不限" value={draft.maxAmount} onChange={(event) => setDraft({ ...draft, maxAmount: event.target.value })} />
          </SimpleGrid>
          {draftError && <Alert color="red" role="alert">{draftError}</Alert>}
          <Group grow><Button type="button" variant="light" color="gray" onClick={() => setDraft({ ...defaultSearchFilters })}>重置筛选</Button><Button type="submit" disabled={Boolean(draftError)}>应用筛选</Button></Group>
        </Stack>
      </Drawer>
    </>
  )
}
