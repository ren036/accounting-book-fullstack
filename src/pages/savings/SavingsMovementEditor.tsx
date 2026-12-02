import { useState } from 'react'
import { Button, Drawer, SegmentedControl, Stack, TextInput } from '@mantine/core'
import type { LedgerMutation } from '../../context/AppDataContext'
import type { SavingsBucket, SavingsMovement, SavingsMovementType } from '../../domain/savings'
import { useAsyncAction } from '../../hooks/useAsyncAction'
import { combineDateWithTime, isSupportedOccurredAt, todayInputValue } from '../../lib/dates'
import { saveSavingsMovement } from '../../lib/ledgerStore'
import { parsePositiveMoney } from '../../lib/money'
import { showMessage } from '../../ui/feedback'

type SavingsMovementEditorProps = {
  bucket: SavingsBucket
  movement?: SavingsMovement
  initialType: SavingsMovementType
  mutateLedger: LedgerMutation
  onClose: () => void
}

export function SavingsMovementEditor({ bucket, movement, initialType, mutateLedger, onClose }: SavingsMovementEditorProps) {
  const [id] = useState(() => movement?.id ?? crypto.randomUUID())
  const [type, setType] = useState(movement?.type ?? initialType)
  const [amount, setAmount] = useState(String(movement?.amount ?? ''))
  const today = todayInputValue()
  const originalDate = movement?.occurredAt.slice(0, 10) ?? ''
  const maxDate = originalDate > today ? originalDate : today
  const [date, setDate] = useState(originalDate || today)
  const [note, setNote] = useState(movement?.note ?? '')
  const { busy, run } = useAsyncAction()

  async function saveMovement() {
    const parsedAmount = parsePositiveMoney(amount)
    if (parsedAmount === null) return showMessage('请输入大于 0 的金额')
    if (!isSupportedOccurredAt(date) || date > maxDate) return showMessage('请选择有效日期')
    await mutateLedger(() => saveSavingsMovement({
      id, bucketId: bucket.id, type, amount: parsedAmount,
      occurredAt: combineDateWithTime(date, movement?.occurredAt), note: note.trim(),
    }), () => showMessage(movement ? '储蓄记录已更新' : '储蓄记录已保存'))
    onClose()
  }

  const title = movement ? '编辑记录' : type === 'deposit' ? `存入「${bucket.name}」` : `从「${bucket.name}」取出`
  return <Drawer opened onClose={() => { if (!busy) onClose() }} closeOnEscape={!busy} closeOnClickOutside={!busy} title={title}>
    <Stack component="form" gap="md" pb="env(safe-area-inset-bottom)" onSubmit={(event) => { event.preventDefault(); void run(saveMovement) }}>
      <SegmentedControl fullWidth disabled={busy} data={[{ label: '存入', value: 'deposit' }, { label: '取出', value: 'withdrawal' }]} value={type} onChange={(value) => setType(value as SavingsMovementType)} />
      <TextInput label="金额" autoFocus disabled={busy} type="number" inputMode="decimal" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} />
      <TextInput label="日期" disabled={busy} type="date" max={maxDate} value={date} onChange={(event) => setDate(event.target.value)} />
      <TextInput label="备注（选填）" disabled={busy} value={note} maxLength={100} onChange={(event) => setNote(event.target.value)} />
      <Button type="submit" loading={busy}>保存</Button>
    </Stack>
  </Drawer>
}
