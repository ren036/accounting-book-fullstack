import { useState } from 'react'
import { Button, Drawer, NativeSelect, SegmentedControl, Stack, Switch, TextInput } from '@mantine/core'
import type { LedgerMutation } from '../context/AppDataContext'
import { expenseCategories, incomeCategories } from '../domain/categories'
import { reminderFrequencyLabels, type BillTemplate, type ReminderFrequency } from '../domain/templates'
import type { TransactionType } from '../domain/transaction'
import { useAsyncAction } from '../hooks/useAsyncAction'
import { todayInputValue } from '../lib/dates'
import { saveBillTemplate } from '../lib/ledgerStore'
import { showMessage } from '../ui/feedback'

type BillTemplateEditorProps = {
  template: BillTemplate | null
  mutateLedger: LedgerMutation
  onClose: () => void
}

const frequencies = [
  { value: '', label: '仅作模板' },
  ...Object.entries(reminderFrequencyLabels).map(([value, label]) => ({ value, label })),
]

export function BillTemplateEditor({ template, mutateLedger, onClose }: BillTemplateEditorProps) {
  const [id] = useState(() => template?.id ?? crypto.randomUUID())
  const [name, setName] = useState(template?.name ?? '')
  const [type, setType] = useState<TransactionType>(template?.type ?? 'expense')
  const [amount, setAmount] = useState(String(template?.amount ?? ''))
  const [category, setCategory] = useState(template?.category ?? expenseCategories[0])
  const [note, setNote] = useState(template?.note ?? '')
  const [includeInBudget, setIncludeInBudget] = useState(template?.type !== 'expense' || template.includeInBudget !== false)
  const [frequency, setFrequency] = useState<ReminderFrequency | ''>(template?.reminder?.frequency ?? '')
  const [startDate, setStartDate] = useState(template?.reminder?.startDate ?? todayInputValue())
  const { busy, run } = useAsyncAction()
  const standardCategories = type === 'income' ? incomeCategories : expenseCategories
  const categories = standardCategories.includes(category) ? standardCategories : [category, ...standardCategories]

  function changeType(next: TransactionType) {
    setType(next)
    setCategory(next === template?.type ? template.category : (next === 'income' ? incomeCategories : expenseCategories)[0])
  }

  async function saveTemplate() {
    const reminder = frequency ? { frequency, startDate, paused: template?.reminder?.paused ?? false } : null
    await mutateLedger(() => saveBillTemplate({
      id, name, type, amount: Number(amount), category, note: note.trim(), includeInBudget, reminder,
    }, template ? 'edit' : 'create'), () => showMessage('模板已保存'))
    onClose()
  }

  return <Drawer opened onClose={() => { if (!busy) onClose() }} closeOnEscape={!busy} closeOnClickOutside={!busy} title={template ? '编辑账单模板' : '新建账单模板'}>
    <Stack component="form" gap="sm" pb="env(safe-area-inset-bottom)" onSubmit={(event) => { event.preventDefault(); void run(saveTemplate) }}>
      <TextInput label="模板名称" placeholder="例如：房租" required maxLength={40} value={name} disabled={busy} onChange={(event) => setName(event.target.value)} />
      <SegmentedControl fullWidth disabled={busy} aria-label="收支类型" data={[{ value: 'expense', label: '支出' }, { value: 'income', label: '收入' }]} value={type} onChange={(value) => changeType(value as TransactionType)} />
      <TextInput label="金额" required type="number" inputMode="decimal" min="0.01" step="0.01" value={amount} disabled={busy} onChange={(event) => setAmount(event.target.value)} />
      <NativeSelect label="分类" data={categories} value={category} disabled={busy} onChange={(event) => setCategory(event.target.value)} />
      <TextInput label="备注（选填）" value={note} maxLength={100} disabled={busy} onChange={(event) => setNote(event.target.value)} />
      {type === 'expense' && <Switch label="计入日常消费" checked={includeInBudget} disabled={busy} onChange={(event) => setIncludeInBudget(event.currentTarget.checked)} />}
      <NativeSelect label="提醒频率" data={frequencies} value={frequency} disabled={busy} onChange={(event) => setFrequency(event.target.value as ReminderFrequency | '')} />
      {frequency && <TextInput label="首次提醒日期" type="date" required value={startDate} disabled={busy} onChange={(event) => setStartDate(event.target.value)} />}
      <Button type="submit" loading={busy}>保存模板</Button>
    </Stack>
  </Drawer>
}
