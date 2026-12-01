import { useState } from 'react'
import { Button, Drawer, Stack, Text, TextInput } from '@mantine/core'
import { useAsyncAction } from '../../hooks/useAsyncAction'
import { roundMoney } from '../../lib/money'
import { showMessage } from '../../ui/feedback'

type SavingsBalanceEditorProps = {
  currentBalance: number
  onCalibrate: (value: number) => Promise<void>
  onClose: () => void
}

export function SavingsBalanceEditor({ currentBalance, onCalibrate, onClose }: SavingsBalanceEditorProps) {
  const [amount, setAmount] = useState(String(currentBalance))
  const { busy, run } = useAsyncAction()

  async function calibrate() {
    const value = Number(amount)
    if (!amount.trim() || !Number.isFinite(value)) return showMessage('请输入正确的当前金额')
    await onCalibrate(roundMoney(value))
    showMessage('当前可支配金额已校准')
    onClose()
  }

  return <Drawer opened onClose={() => { if (!busy) onClose() }} closeOnEscape={!busy} closeOnClickOutside={!busy} title="校准当前可支配金额">
    <Stack component="form" gap="md" pb="env(safe-area-inset-bottom)" onSubmit={(event) => { event.preventDefault(); void run(calibrate) }}>
      <Text size="sm" c="dimmed">直接填写你现在实际可以自由支配的钱。系统会自动抵消历史账单的影响，之后继续随收支和储蓄变化。</Text>
      <TextInput label="当前实际金额" disabled={busy} type="number" inputMode="decimal" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} />
      <Button type="submit" loading={busy}>确认校准</Button>
    </Stack>
  </Drawer>
}
