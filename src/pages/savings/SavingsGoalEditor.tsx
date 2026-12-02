import { useState } from 'react'
import { Box, Button, Drawer, SegmentedControl, Stack, Text, TextInput } from '@mantine/core'
import type { LedgerMutation } from '../../context/AppDataContext'
import type { SavingsBucket, SavingsBucketStatus } from '../../domain/savings'
import { useAsyncAction } from '../../hooks/useAsyncAction'
import { formatLocalDateTime } from '../../lib/dates'
import { saveSavingsBucket } from '../../lib/ledgerStore'
import { formatPrivateMoney, parsePositiveMoney } from '../../lib/money'
import { confirmAction, showMessage } from '../../ui/feedback'

type SavingsGoalEditorProps = {
  goal: SavingsBucket | null
  balance: number
  amountsHidden: boolean
  mutateLedger: LedgerMutation
  onClose: () => void
}

export function SavingsGoalEditor({ goal, balance, amountsHidden, mutateLedger, onClose }: SavingsGoalEditorProps) {
  const [id] = useState(() => goal?.id ?? crypto.randomUUID())
  const [name, setName] = useState(goal?.name ?? '')
  const [amount, setAmount] = useState(String(goal?.targetAmount ?? ''))
  const [date, setDate] = useState(goal?.targetDate ?? '')
  const [status, setStatus] = useState<SavingsBucketStatus>(goal?.status ?? 'active')
  const { busy, run } = useAsyncAction()

  async function saveGoal() {
    const targetAmount = parsePositiveMoney(amount)
    if (!name.trim()) return showMessage('请输入专项资金名称')
    if (targetAmount === null) return showMessage('请输入大于 0 的目标金额')
    const visibleBalance = formatPrivateMoney(balance, amountsHidden)

    if (goal?.status === 'active' && status === 'used') {
      const confirmed = await confirmAction({
        message: `标记为已使用后，${visibleBalance} 将从储蓄总额移除，不生成账单，也不会退回可支配。确定继续吗？`,
        confirmLabel: '确认使用', cancelLabel: '取消',
      })
      if (!confirmed) return
    }
    if (goal?.status === 'active' && status === 'cancelled') {
      const confirmed = await confirmAction({
        message: balance > 0 ? `取消后，剩余 ${visibleBalance} 将自动退回当前可支配。确定继续吗？` : '确定取消这个专项资金吗？',
        confirmLabel: '确认取消', cancelLabel: '返回', destructive: true,
      })
      if (!confirmed) return
    }

    await mutateLedger(() => saveSavingsBucket({
      id, kind: 'goal', name: name.trim(), targetAmount, targetDate: date || null,
      createdAt: goal?.createdAt ?? formatLocalDateTime(), status,
    }), () => showMessage(goal ? '专项资金已更新' : '专项资金已创建'))
    onClose()
  }

  return <Drawer opened onClose={() => { if (!busy) onClose() }} closeOnEscape={!busy} closeOnClickOutside={!busy} title={goal ? '编辑专项资金' : '创建专项资金'}>
    <Stack component="form" gap="md" pb="env(safe-area-inset-bottom)" onSubmit={(event) => { event.preventDefault(); void run(saveGoal) }}>
      <TextInput label="想为什么事情存钱" disabled={busy} value={name} maxLength={30} placeholder="例如：买电脑" onChange={(event) => setName(event.target.value)} />
      <TextInput label="目标金额" disabled={busy} type="number" inputMode="decimal" min="0.01" step="0.01" value={amount} placeholder="请输入目标金额" onChange={(event) => setAmount(event.target.value)} />
      <TextInput label="目标日期（选填）" disabled={busy} type="date" value={date} onChange={(event) => setDate(event.target.value)} />
      {goal?.status === 'active' && <SegmentedControl fullWidth disabled={busy} value={status} data={[{ value: 'active', label: '存钱中' }, { value: 'used', label: '已使用' }, { value: 'cancelled', label: '已取消' }]} onChange={(value) => setStatus(value as SavingsBucketStatus)} />}
      {goal && goal.status !== 'active' && <Box p="sm" bg="var(--book-surface-muted)" style={{ borderRadius: 14 }}><Text size="sm" fw={700}>状态：{goal.status === 'used' ? '已使用' : '已取消'}</Text><Text size="xs" c="dimmed">已结束的专项不能再次存取或修改状态</Text></Box>}
      <Button type="submit" loading={busy}>{goal ? '保存修改' : '创建'}</Button>
    </Stack>
  </Drawer>
}
