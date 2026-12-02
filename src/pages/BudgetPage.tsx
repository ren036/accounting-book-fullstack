import { useEffect, useState } from 'react'
import { Box, Button, Divider, Group, NumberInput, Paper, Progress, SimpleGrid, Stack, Text, TextInput } from '@mantine/core'
import { Copy } from 'lucide-react'
import type { CategoryBudget, MonthlyBudget } from '../domain/budget'
import { getBudgetPace, summarizeBudget } from '../domain/budget'
import type { Transaction } from '../domain/transaction'
import { currentMonth, isSupportedOccurredAt, shiftMonth } from '../lib/dates'
import { deleteBudget, inheritPreviousBudget, saveBudget } from '../lib/ledgerStore'
import { formatMoney, parsePositiveMoney } from '../lib/money'
import { confirmAction, showMessage } from '../ui/feedback'
import { useAsyncAction } from '../hooks/useAsyncAction'
import type { LedgerMutation } from '../context/AppDataContext'
import { CategoryBudgetsSection } from './budget/CategoryBudgetsSection'

type BudgetPageProps = {
  transactions: Transaction[]
  budgets: MonthlyBudget[]
  categoryBudgets: CategoryBudget[]
  month: string
  onMonthChange: (month: string) => void
  mutateLedger: LedgerMutation
  onOpenMonth: (month: string) => void
  onOpenCategory: (month: string, category: string) => void
}

export function BudgetPage({ transactions, budgets, categoryBudgets, month, onMonthChange, mutateLedger, onOpenMonth, onOpenCategory }: BudgetPageProps) {
  const { busy, run } = useAsyncAction()
  const activeBudget = budgets.find((budget) => budget.month === month)
  const savedAmount = activeBudget?.amount
  const [amount, setAmount] = useState('')

  useEffect(() => {
    setAmount(savedAmount === undefined ? '' : String(savedAmount))
  }, [savedAmount, month])

  const progress = activeBudget ? summarizeBudget(transactions, activeBudget) : null
  const previousMonth = shiftMonth(month, -1)
  const previousBudget = budgets.find((budget) => budget.month === previousMonth)
  const spent = progress?.spent ?? summarizeBudget(transactions, { month, amount: 0 }).spent
  const pace = progress ? getBudgetPace(month, progress.remaining) : null
  const barPercentage = progress ? Math.min(Math.max(progress.percentage, 0), 100) : 0

  async function handleInherit() {
    await mutateLedger(() => inheritPreviousBudget(month), () => showMessage('已沿用上月总预算'))
  }

  async function handleSave() {
    const numericAmount = parsePositiveMoney(amount)
    if (numericAmount === null) {
      showMessage('请输入大于 0 的总预算金额')
      return
    }

    await mutateLedger(() => saveBudget({ month, amount: numericAmount }), () => showMessage('总预算已保存'))
  }

  async function handleDelete() {
    if (!activeBudget) return
    const confirmed = await confirmAction({
      message: `确定清除 ${month.replace('-', '年')}月的总预算吗？`,
      confirmLabel: '清除',
      cancelLabel: '取消',
      destructive: true,
    })
    if (!confirmed) return
    await mutateLedger(() => deleteBudget(month), () => showMessage('总预算已清除'))
  }

  return (
    <Stack gap="md">

        <TextInput
          label="选择月份"
          type="month"
          disabled={busy}
          value={month}
          onChange={(event) => {
            const next = event.target.value || currentMonth()
            if (isSupportedOccurredAt(`${next}-01`)) onMonthChange(next)
          }}
        />

        <Paper component="button" type="button" p="lg" w="100%" ta="left" c="inherit" onClick={() => onOpenMonth(month)} aria-label={`查看 ${month.replace('-', '年')}月日常支出`}>
          <Stack gap="md">
            <Group justify="space-between" align="flex-end">
              <Box>
                <Text size="sm" c="dimmed">{activeBudget ? '月度总预算' : '尚未设置总预算'}</Text>
                <Text mt={4} fz={30} fw={700}>{activeBudget ? formatMoney(activeBudget.amount) : '—'}</Text>
              </Box>
              {progress && <Text fw={600} c={progress.remaining < 0 ? 'red.6' : 'teal.7'}>{progress.percentage.toFixed(0)}%</Text>}
            </Group>

            <Progress value={barPercentage} color={progress && progress.percentage > 100 ? 'red' : 'teal'} size="md" aria-label="预算使用进度" />

            <Group grow align="flex-start">
              <Box><Text size="sm" c="dimmed">日常消费</Text><Text mt={4} fz="lg" fw={700}>{formatMoney(spent)}</Text></Box>
              <Box><Text size="sm" c="dimmed">{progress && progress.remaining < 0 ? '已超出' : '剩余'}</Text><Text mt={4} fz="lg" fw={700} c={progress && progress.remaining < 0 ? 'red.6' : undefined}>{progress ? formatMoney(Math.abs(progress.remaining)) : '—'}</Text></Box>
            </Group>
            {pace && <>
              <Divider />
              <SimpleGrid cols={2} spacing="xs">
                <Box><Text size="sm" c="dimmed">{pace.period === 'future' ? '月份天数' : '剩余天数'}</Text><Text mt={4} fz="lg" fw={700}>{pace.remainingDays} 天</Text></Box>
                <Box><Text size="sm" c="dimmed">每日可用</Text><Text mt={4} fz="lg" fw={700}>{pace.dailyAllowance === null ? '—' : formatMoney(pace.dailyAllowance)}</Text></Box>
              </SimpleGrid>
              <Text size="xs" c="dimmed">{pace.period === 'past' ? '该月份已结束' : progress && progress.remaining < 0 ? '预算已超出，每日可用额度为 0' : pace.period === 'future' ? '按整月天数平均分配剩余预算' : '按剩余预算平均分配，剩余天数包含今天'}</Text>
            </>}
            <Text ta="right" size="xs" fw={700} c="var(--book-ink)">查看本月日常支出 →</Text>
          </Stack>
        </Paper>

        <Paper component="form" p="lg" onSubmit={(event) => { event.preventDefault(); void run(handleSave) }}>
          <Stack gap="md">
            {!activeBudget && (previousBudget ? <Box>
              <Text size="sm" c="dimmed" mb="xs">{previousMonth.replace('-', '年')}月总预算 {formatMoney(previousBudget.amount)}</Text>
              <Button type="button" fullWidth variant="light" leftSection={<Copy size={16} />} disabled={busy} onClick={() => void run(handleInherit)}>沿用上月总预算</Button>
            </Box> : <Text size="sm" c="dimmed">上月未设置总预算。</Text>)}
            <NumberInput
              label="总预算金额"
              disabled={busy}
              min={0.01}
              decimalScale={2}
              step={1}
              placeholder="请输入本月总预算"
              value={amount}
              onChange={(value) => setAmount(String(value))}
            />
            <Button type="submit" loading={busy}>{activeBudget ? '更新总预算' : '设置总预算'}</Button>
            {activeBudget && <Button color="red" variant="subtle" type="button" disabled={busy} onClick={() => void run(handleDelete)}>清除总预算</Button>}
          </Stack>
        </Paper>
        <CategoryBudgetsSection key={month} month={month} transactions={transactions} budgets={categoryBudgets} mutateLedger={mutateLedger} onOpenCategory={onOpenCategory} />
    </Stack>
  )
}
