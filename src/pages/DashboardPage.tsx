import { useRef, useState } from 'react'
import { ActionIcon, Box, Button, Group, Menu, Paper, Progress, SimpleGrid, Stack, Text, Title, UnstyledButton } from '@mantine/core'
import { CollapsibleTransactionSearch } from '../components/CollapsibleTransactionSearch'
import { TransactionGroups } from '../components/TransactionGroups'
import { groupMonthTransactionsByDay, summarizeMonth } from '../domain/summary'
import { searchTransactions, type Transaction, type TransactionScope, type TransactionType } from '../domain/transaction'
import type { MonthlyBudget } from '../domain/budget'
import { summarizeBudgetSpending } from '../domain/budget'
import { currentMonth, shiftMonth } from '../lib/dates'
import { formatMoney, formatPrivateMoney } from '../lib/money'
import { ArrowRight, ChevronDown, Eye, EyeOff, ImagePlus, Repeat2, RotateCcw } from 'lucide-react'
import { showMessage } from '../ui/feedback'
import { EmptyState, balanceColor } from '../ui/display'
import { PageLayout } from '../ui/layout'
import { ImageCropModal } from '../components/ImageCropModal'
import { usePageState } from '../context/PageStateContext'
import { useAsyncAction } from '../hooks/useAsyncAction'
type DashboardPageProps = {
  transactions: Transaction[]
  budgets: MonthlyBudget[]
  categoryBudgetCount: number
  balanceCardBackground: string | null
  disposableBalance: number
  totalSavings: number
  savingsAmountsHidden: boolean
  dueBillCount: number
  onToggleAmountsHidden: () => Promise<void>
  onOpen: (id: string) => void
  onCreate: () => void
  onOpenBudget: () => void
  onOpenSavings: () => void
  onOpenMonth: (month: string, type: TransactionType, scope: TransactionScope) => void
  onOpenSearch: () => void
  onOpenTemplates: () => void
  onBalanceCardBackgroundChange: (value: string | null) => Promise<void>
}

export function DashboardPage({ transactions, budgets, categoryBudgetCount, balanceCardBackground, disposableBalance, totalSavings, savingsAmountsHidden, dueBillCount, onToggleAmountsHidden, onOpen, onCreate, onOpenBudget, onOpenSavings, onOpenMonth, onOpenSearch, onOpenTemplates, onBalanceCardBackgroundChange }: DashboardPageProps) {
  const [searchQuery, setSearchQuery] = usePageState('dashboard-search', '')
  const { busy, run } = useAsyncAction()
  const backgroundInputRef = useRef<HTMLInputElement | null>(null)
  const balanceCardRef = useRef<HTMLDivElement | null>(null)
  const [pendingBackground, setPendingBackground] = useState<{ source: string; aspectRatio: number } | null>(null)
  const month = currentMonth()
  const previousMonth = shiftMonth(month, -1)
  const previousMonthBalance = summarizeMonth(transactions, previousMonth).balance
  const previousMonthBalanceText = formatPrivateMoney(previousMonthBalance, savingsAmountsHidden)
  const summary = summarizeMonth(transactions, month)
  const dailyExpense = summary.dailyExpense
  const budget = budgets.find((item) => item.month === month)
  const budgetProgress = budget ? summarizeBudgetSpending(dailyExpense, budget.amount) : null
  const groups = groupMonthTransactionsByDay(searchTransactions(transactions, searchQuery), month)
  const hasSearchQuery = searchQuery.trim().length > 0
  const budgetBarPercentage = budgetProgress ? Math.min(Math.max(budgetProgress.percentage, 0), 100) : 0
  const budgetExceeded = Boolean(budgetProgress && budgetProgress.percentage > 100)
  const transactionCount = transactions.filter((transaction) => transaction.occurredAt.startsWith(month)).length

  async function handleBackgroundFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) {
      showMessage('请选择图片文件')
      return
    }
    if (file.size > 8 * 1024 * 1024) {
      showMessage('图片不能超过 8MB')
      return
    }

    try {
      const source = await readFileAsDataUrl(file)
      const card = balanceCardRef.current?.getBoundingClientRect()
      setPendingBackground({ source, aspectRatio: card && card.height > 0 ? card.width / card.height : 2 })
    } catch {
      showMessage('读取图片失败，请重试')
    }
  }

  function handleBackgroundButton() {
    backgroundInputRef.current?.click()
  }

  async function handleResetBackground() {
    await onBalanceCardBackgroundChange(null)
    showMessage('已恢复默认背景')
  }

  return (
    <PageLayout gap="xs" headerGap="xs" contentGap="xs" header={<>
        <Paper
          ref={balanceCardRef}
          className="ledger-surface"
          pos="relative"
          mih={152}
          px="lg"
          py="md"
          c={balanceCardBackground ? 'white' : 'inherit'}
          style={{
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            backgroundPosition: 'center',
            backgroundSize: 'cover',
            backgroundImage: balanceCardBackground
              ? `linear-gradient(rgb(25 24 20 / 44%), rgb(25 24 20 / 44%)), url(${JSON.stringify(balanceCardBackground)})`
              : undefined,
            backgroundColor: balanceCardBackground ? undefined : 'var(--book-surface)',
          }}
        >
          <Group justify="space-between" align="center" wrap="nowrap">
            <Group gap={4}><UnstyledButton aria-label="查看可支配余额与储蓄" onClick={onOpenSavings}><Text size="sm" c={balanceCardBackground ? 'rgba(255,255,255,.85)' : 'dimmed'} fw={500}>可支配余额</Text></UnstyledButton><ActionIcon disabled={busy} color="gray" c="inherit" variant="transparent" aria-label={savingsAmountsHidden ? '显示余额和储蓄金额' : '隐藏余额和储蓄金额'} onClick={() => void run(onToggleAmountsHidden)}>{savingsAmountsHidden ? <EyeOff size={17} /> : <Eye size={17} />}</ActionIcon></Group>
            <Menu position="bottom-end" shadow="md">
              <Menu.Target>
                <Button size="compact-xs" color={balanceCardBackground ? 'gray' : 'dark'} variant={balanceCardBackground ? 'white' : 'subtle'} rightSection={<ChevronDown size={12} />}>
                  封面
                </Button>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Item leftSection={<ImagePlus size={15} />} onClick={handleBackgroundButton}>
                  更换背景
                </Menu.Item>
                <Menu.Item leftSection={<RotateCcw size={15} />} disabled={!balanceCardBackground || busy} onClick={() => void run(handleResetBackground)}>
                  恢复默认
                </Menu.Item>
              </Menu.Dropdown>
            </Menu>
          </Group>
          <Text mt={4} fz="clamp(30px, 10vw, 38px)" fw={750} lh={1.15} style={{ letterSpacing: '-0.035em' }}>{formatPrivateMoney(disposableBalance, savingsAmountsHidden)}</Text>
          <UnstyledButton
            className="ledger-metric-link"
            w="fit-content"
            mt={4}
            mb="xs"
            aria-label={`查看上月结余 ${previousMonthBalanceText}`}
            onClick={() => onOpenMonth(previousMonth, 'expense', 'all')}
          >
            <Text size="xs" c={balanceCardBackground ? 'rgba(255,255,255,.84)' : 'dimmed'}>
              上月结余 <Text component="span" fw={650} c={balanceCardBackground ? 'white' : savingsAmountsHidden ? 'inherit' : balanceColor(previousMonthBalance)}>{previousMonthBalanceText}</Text>
            </Text>
          </UnstyledButton>
          <Box component="input" ref={backgroundInputRef} display="none" type="file" accept="image/*" onChange={handleBackgroundFile} />
          {pendingBackground && <ImageCropModal
            key={pendingBackground.source}
            source={pendingBackground.source}
            aspectRatio={pendingBackground.aspectRatio}
            onClose={() => setPendingBackground(null)}
            onSave={async (value) => {
              await onBalanceCardBackgroundChange(value)
              showMessage('背景已更新')
            }}
          />}
          <SimpleGrid cols={{ base: 2, xs: 4 }} mt="auto" spacing="xs" pt="sm" style={{ borderTop: `1px solid ${balanceCardBackground ? 'rgba(255,255,255,.3)' : 'var(--book-border)'}` }}>
            <UnstyledButton className="ledger-metric-link" aria-label={`查看本月收入 ${formatMoney(summary.income)}`} onClick={() => onOpenMonth(month, 'income', 'all')}>
              <Text size="xs" c={balanceCardBackground ? 'rgba(255,255,255,.84)' : 'dimmed'}>收入 <Text component="span" c={balanceCardBackground ? 'white' : 'teal.7'} fw={650}>{formatMoney(summary.income)}</Text></Text>
            </UnstyledButton>
            <UnstyledButton className="ledger-metric-link" aria-label={`查看本月日常消费 ${formatMoney(dailyExpense)}`} onClick={() => onOpenMonth(month, 'expense', 'daily')}>
              <Text size="xs" c={balanceCardBackground ? 'rgba(255,255,255,.84)' : 'dimmed'}>日常消费 <Text component="span" c={balanceCardBackground ? 'white' : 'inherit'} fw={650}>{formatMoney(dailyExpense)}</Text></Text>
            </UnstyledButton>
            <UnstyledButton className="ledger-metric-link" aria-label={`查看本月总支出 ${formatMoney(summary.expense)}`} onClick={() => onOpenMonth(month, 'expense', 'all')}>
              <Text size="xs" c={balanceCardBackground ? 'rgba(255,255,255,.84)' : 'dimmed'}>总支出 <Text component="span" c={balanceCardBackground ? 'white' : 'inherit'} fw={650}>{formatMoney(summary.expense)}</Text></Text>
            </UnstyledButton>
            <UnstyledButton className="ledger-metric-link" c="inherit" onClick={onOpenSavings}>
              <Text size="xs" c={balanceCardBackground ? 'rgba(255,255,255,.84)' : 'dimmed'}>储蓄 <Text component="span" c={balanceCardBackground ? 'white' : 'inherit'} fw={650}>{formatPrivateMoney(totalSavings, savingsAmountsHidden)}</Text></Text>
            </UnstyledButton>
          </SimpleGrid>
        </Paper>
        <Box component="button" type="button" className="ledger-panel" p="md" w="100%" ta="left" c="inherit" onClick={onOpenBudget}>
          <Stack gap="xs">
          <Group justify="space-between" gap="xs" wrap="nowrap">
            <Box>
              <Text size="sm" fw={700} lh={1.25}>本月预算</Text>
              <Text size="xs" c="dimmed">{budgetProgress && budget ? `总预算已用 ${formatMoney(budgetProgress.spent)} / ${formatMoney(budget.amount)}` : categoryBudgetCount > 0 ? `已设置 ${categoryBudgetCount} 项分类预算` : '还没设置预算'}</Text>
            </Box>
            <Group gap={3} wrap="nowrap" c={budgetExceeded ? 'red.6' : 'teal.7'}><Text size="sm" fw={650}>{budgetProgress ? `${budgetProgress.percentage.toFixed(0)}%` : categoryBudgetCount > 0 ? '查看' : '去设置'}</Text><ArrowRight size={15} /></Group>
          </Group>
          {budgetProgress && (
            <>
              <Progress value={budgetBarPercentage} color={budgetExceeded ? 'red' : 'teal'} size={4} />
              <Group justify="space-between">
                <Text size="xs" c="dimmed">{budgetProgress.remaining >= 0 ? '剩余' : '超出'} <Text component="span" fw={700} c={budgetExceeded ? 'red.6' : 'dark'}>{formatMoney(Math.abs(budgetProgress.remaining))}</Text></Text>
                <Text size="xs" c="dimmed">{month.replace('-', '年')}月</Text>
              </Group>
            </>
          )}
          </Stack>
        </Box>
        <Button variant="light" color={dueBillCount ? 'orange' : 'gray'} size="compact-md" leftSection={<Repeat2 size={16} aria-hidden />} onClick={onOpenTemplates}>
          账单模板{dueBillCount > 0 && ` · ${dueBillCount} 项待确认`}
        </Button>
      </>}>
        <CollapsibleTransactionSearch value={searchQuery} onChange={setSearchQuery}>
          <Group gap="xs" align="baseline" px='xs' wrap="nowrap">
            <Title order={3} size="h5">{`${Number(month.slice(5))}月流水`}</Title>
            <Text size="xs" c="dimmed">{hasSearchQuery ? `${groups.reduce((count, group) => count + group.transactions.length, 0)} 条结果` : `${transactionCount} 笔`}</Text>
            <Button ml="auto" variant="subtle" color="gray" size="compact-xs" aria-label="筛选全部账单" onClick={onOpenSearch}>筛选</Button>
          </Group>
        </CollapsibleTransactionSearch>
        {groups.length === 0 ? (
          hasSearchQuery ? (
            <EmptyState>没有找到匹配的账单</EmptyState>
          ) : (
            <Group py="lg" px='xs' justify="space-between" gap="md" wrap="nowrap">
              <Box>
                <Text size="sm" fw={650}>本月暂无流水</Text>
                <Text mt={2} size="xs" c="dimmed">记下的收支会出现在这里</Text>
              </Box>
              <Button flex="0 0 auto" px={0} size="compact-sm" variant="transparent" rightSection={<ArrowRight size={14} />} onClick={onCreate}>记一笔</Button>
            </Group>
          )
        ) : (
          <TransactionGroups groups={groups} onOpen={onOpen} />
        )}
    </PageLayout>
  )
  
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('读取图片失败'))
    reader.readAsDataURL(file)
  })
}
