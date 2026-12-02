import { useState } from 'react'
import { ActionIcon, Box, Button, Drawer, Group, NativeSelect, NumberInput, Paper, Progress, SimpleGrid, Stack, Text, Title } from '@mantine/core'
import { ArrowRight, Pencil, Plus, Trash2 } from 'lucide-react'
import type { LedgerMutation } from '../../context/AppDataContext'
import { summarizeCategoryBudgets, type CategoryBudget } from '../../domain/budget'
import { expenseCategories } from '../../domain/categories'
import type { Transaction } from '../../domain/transaction'
import { useAsyncAction } from '../../hooks/useAsyncAction'
import { deleteCategoryBudget, saveCategoryBudget } from '../../lib/ledgerStore'
import { formatMoney, parsePositiveMoney } from '../../lib/money'
import { SummaryMetric } from '../../ui/display'
import { confirmAction, showMessage } from '../../ui/feedback'

type CategoryBudgetsSectionProps = {
  month: string
  transactions: Transaction[]
  budgets: CategoryBudget[]
  mutateLedger: LedgerMutation
  onOpenCategory: (month: string, category: string) => void
}

export function CategoryBudgetsSection({ month, transactions, budgets, mutateLedger, onOpenCategory }: CategoryBudgetsSectionProps) {
  const [editor, setEditor] = useState<{ budget: CategoryBudget | null } | null>(null)
  const { busy, run } = useAsyncAction()
  const rows = summarizeCategoryBudgets(transactions, budgets, month)
  const configured = new Set(rows.map(({ budget }) => budget.category))
  const recordedCategories = transactions.filter(({ type }) => type === 'expense').map(({ category }) => category)
  const availableCategories = [...new Set([...expenseCategories, ...recordedCategories])].filter((category) => !configured.has(category))

  async function removeBudget(budget: CategoryBudget) {
    const confirmed = await confirmAction({ message: `清除 ${budget.month.replace('-', '年')}月的「${budget.category}」预算？`, confirmLabel: '清除预算', destructive: true })
    if (confirmed) await mutateLedger(() => deleteCategoryBudget(budget.month, budget.category), () => showMessage('分类预算已清除'))
  }

  return <Stack component="section" gap="xs" aria-labelledby="category-budgets-heading">
    <Group justify="space-between" gap="xs" wrap="nowrap">
      <Title id="category-budgets-heading" order={3} size="h5">分类预算</Title>
      <Button size="compact-sm" variant="light" disabled={busy || availableCategories.length === 0} leftSection={<Plus size={15} aria-hidden />} onClick={() => setEditor({ budget: null })}>新增分类预算</Button>
    </Group>
    <Text size="xs" c="dimmed">只统计本月对应分类的日常消费。</Text>
    {rows.map(({ budget, spent, remaining, percentage }) => {
      const exceeded = remaining < 0
      const { category } = budget
      return <Paper component="article" key={category} p="sm" withBorder aria-label={`${category}分类预算`}>
        <Stack gap="xs">
          <Group justify="space-between" wrap="nowrap" gap="xs">
            <Text fw={700} style={{ overflowWrap: 'anywhere' }}>{category}</Text>
            <Group gap={4} wrap="nowrap">
              <ActionIcon color="gray" variant="subtle" disabled={busy} aria-label={`编辑${category}预算`} onClick={() => setEditor({ budget })}><Pencil size={16} /></ActionIcon>
              <ActionIcon color="red" variant="subtle" disabled={busy} aria-label={`清除${category}预算`} onClick={() => void run(() => removeBudget(budget))}><Trash2 size={16} /></ActionIcon>
            </Group>
          </Group>
          <Progress value={Math.min(percentage, 100)} size="sm" color={exceeded ? 'red' : 'teal'} aria-label={`${category}预算使用进度`} />
          <SimpleGrid cols={3} spacing={4}>
            <SummaryMetric label="已用" value={formatMoney(spent)} />
            <SummaryMetric label="额度" value={formatMoney(budget.amount)} />
            <SummaryMetric label={exceeded ? '已超出' : '剩余'} value={formatMoney(Math.abs(remaining))} color={exceeded ? 'red.6' : 'teal.7'} />
          </SimpleGrid>
          <Button ml="auto" size="compact-sm" variant="subtle" aria-label={`查看${category}日常支出`} rightSection={<ArrowRight size={14} aria-hidden />} onClick={() => onOpenCategory(month, category)}>查看账单</Button>
        </Stack>
      </Paper>
    })}
    {editor && <CategoryBudgetEditor month={month} budget={editor.budget} categories={availableCategories} mutateLedger={mutateLedger} onClose={() => setEditor(null)} />}
  </Stack>
}

type CategoryBudgetEditorProps = {
  month: string
  budget: CategoryBudget | null
  categories: string[]
  mutateLedger: LedgerMutation
  onClose: () => void
}

function CategoryBudgetEditor({ month, budget, categories, mutateLedger, onClose }: CategoryBudgetEditorProps) {
  const [category, setCategory] = useState(budget?.category ?? categories[0] ?? '')
  const [amount, setAmount] = useState(budget ? String(budget.amount) : '')
  const { busy, run } = useAsyncAction()

  async function save() {
    if (!category) return showMessage('请选择预算分类')
    const limit = parsePositiveMoney(amount)
    if (limit === null) return showMessage('请输入大于 0 的预算金额')
    await mutateLedger(() => saveCategoryBudget({ month, category, amount: limit }, budget ? 'edit' : 'create'), () => showMessage('分类预算已保存'))
    onClose()
  }

  return <Drawer opened title={budget ? '编辑分类预算' : '新增分类预算'} onClose={() => { if (!busy) onClose() }} closeOnEscape={!busy} closeOnClickOutside={!busy}>
    <Stack component="form" gap="sm" pb="env(safe-area-inset-bottom)" onSubmit={(event) => { event.preventDefault(); void run(save) }}>
      <Box><Text size="sm" c="dimmed">{month.replace('-', '年')}月</Text></Box>
      <NativeSelect label="支出分类" disabled={busy || budget !== null} data={budget ? [budget.category] : categories} value={category} onChange={(event) => setCategory(event.target.value)} />
      <NumberInput label="分类预算金额" disabled={busy} min={0.01} decimalScale={2} value={amount} onChange={(value) => setAmount(String(value))} />
      <Button type="submit" loading={busy}>保存分类预算</Button>
    </Stack>
  </Drawer>
}
