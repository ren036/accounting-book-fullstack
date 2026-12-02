import { useMemo, useState } from 'react'
import { ActionIcon, Badge, Box, Button, Group, Paper, Progress, SimpleGrid, Stack, Text, ThemeIcon, Title } from '@mantine/core'
import { CheckCircle2, Landmark, Pencil, Plus, Target, Trash2 } from 'lucide-react'
import type { LedgerMutation } from '../context/AppDataContext'
import { usePageState } from '../context/PageStateContext'
import {
  getBucketBalance, getGoalProgress, getSuggestedMonthlyDeposit, getTotalSavings, summarizeDisposable, summarizeRecentSavingsMonths,
  type SavingsBucket, type SavingsMovement, type SavingsMovementType,
} from '../domain/savings'
import type { Transaction } from '../domain/transaction'
import { useAsyncAction } from '../hooks/useAsyncAction'
import { currentMonth } from '../lib/dates'
import { deleteSavingsMovement } from '../lib/ledgerStore'
import { formatMoney, formatPrivateMoney, fromCents, toCents } from '../lib/money'
import { EmptyState } from '../ui/display'
import { confirmAction, showMessage } from '../ui/feedback'
import { SavingsBalanceEditor } from './savings/SavingsBalanceEditor'
import { SavingsGoalEditor } from './savings/SavingsGoalEditor'
import { SavingsMovementEditor } from './savings/SavingsMovementEditor'

type SavingsPageProps = {
  transactions: Transaction[]
  buckets: SavingsBucket[]
  movements: SavingsMovement[]
  openingDisposableBalance: number
  amountsHidden: boolean
  mutateLedger: LedgerMutation
  onCalibrateBalance: (value: number) => Promise<void>
}

type SavingsEditor =
  | { kind: 'goal'; goal: SavingsBucket | null }
  | { kind: 'movement'; bucket: SavingsBucket; type: SavingsMovementType; movement?: SavingsMovement }
  | { kind: 'balance' }

export function SavingsPage({ transactions, buckets, movements, openingDisposableBalance, amountsHidden, mutateLedger, onCalibrateBalance }: SavingsPageProps) {
  const [editor, setEditor] = useState<SavingsEditor | null>(null)
  const { busy, run } = useAsyncAction()
  const [visibleMovementCount, setVisibleMovementCount] = usePageState('savings-list-count', 100)

  const disposable = useMemo(
    () => summarizeDisposable(transactions, movements, openingDisposableBalance),
    [transactions, movements, openingDisposableBalance]
  )
  const totalSavings = getTotalSavings(movements, buckets)
  const generalBucket = buckets.find(({ kind }) => kind === 'general')
  const goals = buckets.filter(({ kind }) => kind === 'goal')
  const bucketsById = new Map(buckets.map((bucket) => [bucket.id, bucket]))
  const sortedMovements = [...movements].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
  const monthlyTrend = summarizeRecentSavingsMonths(movements, currentMonth())

  function openMovementEditor(bucket: SavingsBucket, type: SavingsMovementType, movement?: SavingsMovement) {
    setEditor({ kind: 'movement', bucket, type, movement })
  }

  async function handleDeleteMovement(movement: SavingsMovement) {
    const confirmed = await confirmAction({ message: '确定删除这条储蓄记录吗？', confirmLabel: '删除', cancelLabel: '取消', destructive: true })
    if (!confirmed) return
    await mutateLedger(() => deleteSavingsMovement(movement.id), () => showMessage('储蓄记录已删除'))
  }

  const closeEditor = () => setEditor(null)

  return (
    <Stack gap="md" pb="md">
      <SimpleGrid cols={2} spacing="md">
        <Paper component="button" type="button" p="lg" w="100%" ta="left" c="inherit" onClick={() => setEditor({ kind: 'balance' })}>
          <Text size="sm" c="dimmed">当前可支配</Text>
          <Text mt="xs" fz="xl" fw={700} c={disposable.balance < 0 ? 'red.6' : 'teal.7'}>{formatPrivateMoney(disposable.balance, amountsHidden)}</Text>
          <Text mt="xs" size="xs" c="dimmed">包含历月结转 · 点击校准金额</Text>
        </Paper>
        <Paper p="lg">
          <Text size="sm" c="dimmed">储蓄总额</Text>
          <Text mt="xs" fz="xl" fw={700}>{formatPrivateMoney(totalSavings, amountsHidden)}</Text>
          <Text mt="xs" size="xs" c="dimmed">通用储蓄与未结束专项</Text>
        </Paper>
      </SimpleGrid>

      {generalBucket && (
        <BucketCard
          bucket={generalBucket}
          balance={getBucketBalance(movements, generalBucket.id)}
          onDeposit={() => openMovementEditor(generalBucket, 'deposit')}
          onWithdraw={() => openMovementEditor(generalBucket, 'withdrawal')}
          amountsHidden={amountsHidden}
        />
      )}

      <Group justify="space-between" px={4}>
        <Group gap="xs"><Text fw={700}>专项资金</Text><Text size="xs" c="dimmed">{goals.length} 项</Text></Group>
        <ActionIcon color="ink" variant="subtle" aria-label="创建专项资金" onClick={() => setEditor({ kind: 'goal', goal: null })}><Plus size={16} strokeWidth={3} /></ActionIcon>
      </Group>

      {goals.length === 0 ? (
        <Paper component="button" type="button" p="lg" w="100%" ta="center" c="dimmed" withBorder style={{ borderStyle: 'dashed' }} onClick={() => setEditor({ kind: 'goal', goal: null })}>
          创建一个目标，分多次慢慢存够
        </Paper>
      ) : goals.map((goal) => (
        <BucketCard
          key={goal.id}
          bucket={goal}
          balance={getBucketBalance(movements, goal.id)}
          onDeposit={() => openMovementEditor(goal, 'deposit')}
          onWithdraw={() => openMovementEditor(goal, 'withdrawal')}
          onEdit={() => setEditor({ kind: 'goal', goal })}
          amountsHidden={amountsHidden}
        />
      ))}

      <SavingsTrend movements={monthlyTrend} amountsHidden={amountsHidden} />

      <Text mt={4} px={4} fw={700}>储蓄记录</Text>
      {sortedMovements.length === 0 ? (
        <EmptyState>还没有存入或取出记录</EmptyState>
      ) : (
        <Stack gap="xs">
          {sortedMovements.slice(0, visibleMovementCount).map((movement) => {
            const bucket = bucketsById.get(movement.bucketId)
            if (!bucket) return null
            return (
              <Paper component="article" key={movement.id} p="md" radius="lg" withBorder>
                <Group justify="space-between" gap="md" wrap="nowrap">
                <Box miw={0}>
                  <Text fw={700}>{bucket.name}</Text>
                  <Text mt={4} size="xs" c="dimmed" truncate>{movement.occurredAt.slice(0, 10)}{movement.note ? ` · ${movement.note}` : ''}</Text>
                </Box>
                <Group gap={4} wrap="nowrap">
                  <Text fw={700} c={movement.type === 'deposit' ? 'teal.7' : 'red.6'}>{amountsHidden ? '******' : `${movement.type === 'deposit' ? '+' : '-'}${formatMoney(movement.amount)}`}</Text>
                  {(bucket.kind === 'general' || bucket.status === 'active') && <>
                    <ActionIcon variant="subtle" color="gray" aria-label="编辑储蓄记录" onClick={() => openMovementEditor(bucket, movement.type, movement)}><Pencil size={16} /></ActionIcon>
                    <ActionIcon disabled={busy} variant="subtle" color="red" aria-label="删除储蓄记录" onClick={() => void run(() => handleDeleteMovement(movement))}><Trash2 size={16} /></ActionIcon>
                  </>}
                </Group>
                </Group>
              </Paper>
            )
          })}
          {sortedMovements.length > visibleMovementCount && <Button variant="light" onClick={() => setVisibleMovementCount((count) => count + 100)}>加载更多储蓄记录</Button>}
        </Stack>
      )}

      {editor?.kind === 'goal' && <SavingsGoalEditor
        goal={editor.goal}
        balance={editor.goal ? getBucketBalance(movements, editor.goal.id) : 0}
        amountsHidden={amountsHidden}
        mutateLedger={mutateLedger}
        onClose={closeEditor}
      />}
      {editor?.kind === 'movement' && <SavingsMovementEditor
        bucket={editor.bucket}
        movement={editor.movement}
        initialType={editor.type}
        mutateLedger={mutateLedger}
        onClose={closeEditor}
      />}
      {editor?.kind === 'balance' && <SavingsBalanceEditor currentBalance={disposable.balance} onCalibrate={onCalibrateBalance} onClose={closeEditor} />}
    </Stack>
  )
}

function BucketCard({ bucket, balance, onDeposit, onWithdraw, onEdit, amountsHidden }: { bucket: SavingsBucket; balance: number; onDeposit: () => void; onWithdraw: () => void; onEdit?: () => void; amountsHidden: boolean }) {
  const progress = getGoalProgress(bucket, balance)
  const targetReached = bucket.targetAmount !== null && balance >= bucket.targetAmount
  const isClosed = bucket.kind === 'goal' && bucket.status !== 'active'
  const depositDisabled = isClosed || (bucket.kind === 'goal' && targetReached)
  const depositLabel = bucket.status === 'used' ? '已使用' : bucket.status === 'cancelled' ? '已取消' : targetReached ? '已存够' : '存入'
  const statusLabel = bucket.status === 'used' ? '已使用' : bucket.status === 'cancelled' ? '已取消' : targetReached ? '已存够' : '存钱中'
  const statusColor = bucket.status === 'used' ? 'yellow' : bucket.status === 'cancelled' ? 'gray' : targetReached ? 'teal' : 'blue'
  const suggestedMonthlyDeposit = getSuggestedMonthlyDeposit(bucket, balance)
  return (
    <Paper component="article" p="lg">
      <Stack gap="md">
        <Group justify="space-between" align="flex-start" gap="md" wrap="nowrap">
          <Group gap="xs" wrap="nowrap"><ThemeIcon color="ink" variant="light" radius="xl" size="lg">{bucket.kind === 'general' ? <Landmark size={20} /> : <Target size={20} />}</ThemeIcon><Box><Text fw={700}>{bucket.name}</Text>{bucket.targetDate && <Text size="xs" c="dimmed">目标日期 {bucket.targetDate}</Text>}</Box></Group>
          {bucket.kind === 'goal' && <Group gap={4} wrap="nowrap"><Badge color={statusColor} variant="light" leftSection={<CheckCircle2 size={12} />}>{statusLabel}</Badge>{onEdit && <ActionIcon variant="light" color="gray" aria-label={`编辑${bucket.name}`} onClick={onEdit}><Pencil size={15} /></ActionIcon>}</Group>}
        </Group>
        <Text fz="xl" fw={700}>{formatPrivateMoney(balance, amountsHidden)}{bucket.targetAmount && <Text component="span" size="sm" c="dimmed"> / {formatPrivateMoney(bucket.targetAmount, amountsHidden)}</Text>}</Text>
        {bucket.targetAmount && <Progress value={Math.min(progress, 100)} size="sm" />}
        {bucket.targetAmount && !targetReached && bucket.status === 'active' && <Text size="xs" c="dimmed">还需 {formatPrivateMoney(fromCents(toCents(bucket.targetAmount) - toCents(balance)), amountsHidden)} · 已完成 {progress.toFixed(0)}%</Text>}
        {bucket.status === 'used' && <Text size="xs" c="dimmed">该金额已使用，并已从储蓄总额移除</Text>}
        {bucket.status === 'cancelled' && <Text size="xs" c="dimmed">专项已取消，剩余金额已退回可支配</Text>}
        {suggestedMonthlyDeposit !== null && !targetReached && <Box p="sm" bg="var(--mantine-color-ink-light)" c="var(--mantine-color-ink-light-color)" style={{ borderRadius: 14 }}><Text size="xs">按目标日期，建议每月存 {formatPrivateMoney(suggestedMonthlyDeposit, amountsHidden)}</Text></Box>}
        <SimpleGrid cols={2} spacing="xs"><Button disabled={depositDisabled} onClick={onDeposit}>{depositLabel}</Button><Button variant="light" color="gray" disabled={isClosed || balance <= 0} onClick={onWithdraw}>取出</Button></SimpleGrid>
      </Stack>
    </Paper>
  )
}

function SavingsTrend({ movements, amountsHidden }: { movements: ReturnType<typeof summarizeRecentSavingsMonths>; amountsHidden: boolean }) {
  const visible = movements.slice(-6)
  const maximum = Math.max(...visible.map((item) => Math.max(item.deposits, item.withdrawals)), 1)
  return (
    <Paper component="section" p="lg">
      <Stack gap="md">
      <Box><Text size="xs" fw={700} tt="uppercase" c="var(--book-ink)">储蓄趋势</Text><Title order={3} size="h5" mt={4}>近 6 个月存取</Title></Box>
      <SimpleGrid cols={6} spacing="xs" h={144} style={{ alignItems: 'end' }}>
        {visible.map((item) => (
          <Stack key={item.month} h="100%" gap="xs" align="center">
            <Group flex={1} align="flex-end" gap={4} wrap="nowrap">
              <Box w={8} bg="teal.6" title={`存入 ${formatPrivateMoney(item.deposits, amountsHidden)}`} style={{ borderRadius: '4px 4px 0 0', height: `${Math.max(item.deposits / maximum * 100, item.deposits ? 5 : 0)}%` }} />
              <Box w={8} bg="red.5" title={`取出 ${formatPrivateMoney(item.withdrawals, amountsHidden)}`} style={{ borderRadius: '4px 4px 0 0', height: `${Math.max(item.withdrawals / maximum * 100, item.withdrawals ? 5 : 0)}%` }} />
            </Group>
            <Text size="xs" c="dimmed">{Number(item.month.slice(5))}月</Text>
          </Stack>
        ))}
      </SimpleGrid>
      <Group justify="center" gap="lg"><Text size="xs" c="teal.7">● 存入</Text><Text size="xs" c="red.6">● 取出</Text></Group>
      </Stack>
    </Paper>
  )
}
