import { useEffect, useMemo, useRef, useState } from 'react'
import { expenseCategories, incomeCategories } from '../domain/categories'
import type { BillTemplate, TemplateFields } from '../domain/templates'
import type { EditableTransactionFields, Transaction, TransactionType } from '../domain/transaction'
import { combineDateWithTime, isSupportedOccurredAt, todayInputValue } from '../lib/dates'
import { formatMoney, fromCents, parseAmountExpression, toCents } from '../lib/money'
import { AmountInput, AmountKeyboard } from './AmountInput'
import { CategoryPicker } from './CategoryPicker'
import { Alert, Box, Button, Divider, Flex, Group, Paper, SegmentedControl, Select, Stack, Switch, Text, Textarea, TextInput } from '@mantine/core'
import { showMessage } from '../ui/feedback'
import { useAsyncAction } from '../hooks/useAsyncAction'

type TransactionFormProps = {
  id?: string
  viewportHeight?: number
  initialTransaction?: Transaction
  initialType?: TransactionType
  initialDate?: string
  initialPreset?: TemplateFields
  templates?: BillTemplate[]
  reminderLabel?: string
  onSubmit: (fields: EditableTransactionFields, continueEntry?: boolean) => Promise<void>
  recentTransactions?: Transaction[]
  onSubmittingChange?: (busy: boolean) => void
}

export function TransactionForm({ id = 'transaction-form', viewportHeight = 0, initialTransaction, initialType = 'expense', initialDate, initialPreset, templates = [], reminderLabel, onSubmit, recentTransactions = [], onSubmittingChange }: TransactionFormProps) {
  const initialFields = initialTransaction ?? initialPreset
  const [type, setType] = useState<TransactionType>(initialFields?.type ?? initialType)
  const [amount, setAmount] = useState(initialFields ? String(initialFields.amount) : '')
  const [selectedCategories, setSelectedCategories] = useState<Record<TransactionType, string>>(() => {
    const defaults = {
      expense: recentTransactions.find((item) => item.type === 'expense')?.category ?? expenseCategories[0],
      income: recentTransactions.find((item) => item.type === 'income')?.category ?? incomeCategories[0],
    }
    if (initialFields) defaults[initialFields.type] = initialFields.category
    return defaults
  })
  const category = selectedCategories[type]
  const [note, setNote] = useState(initialFields?.note ?? '')
  const [occurredAt, setOccurredAt] = useState(initialTransaction?.occurredAt.slice(0, 10) ?? initialDate ?? todayInputValue())
  const [includeInBudget, setIncludeInBudget] = useState(initialFields?.type !== 'expense' || initialFields.includeInBudget !== false)
  const [showAmountKeyboard, setShowAmountKeyboard] = useState(true)
  const [continueEntry, setContinueEntry] = useState(false)
  const { busy, run } = useAsyncAction()
  useEffect(() => { onSubmittingChange?.(busy) }, [busy, onSubmittingChange])
  const commonNotes = useMemo(() => {
    const counts = new Map<string, number>()
    for (const transaction of recentTransactions) {
      const note = transaction.note.trim()
      if (transaction.type === type && transaction.category === category && note) counts.set(note, (counts.get(note) ?? 0) + 1)
    }
    return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([note]) => note)
  }, [recentTransactions, type, category])
  const scrollContainerRef = useRef<HTMLDivElement | null>(null)
  const focusedFieldRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null)

  const defaultCategories = type === 'income' ? incomeCategories : expenseCategories
  const categories = defaultCategories.includes(category) ? defaultCategories : [category, ...defaultCategories]
  const today = todayInputValue()
  const originalDate = initialTransaction?.occurredAt.slice(0, 10) ?? ''
  const maxDate = originalDate > today ? originalDate : today

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (busy) return

    const cents = toCents(parseAmountExpression(amount))
    if (!Number.isSafeInteger(cents) || cents <= 0) {
      showMessage('请输入大于 0 的金额')
      return
    }

    if (!isSupportedOccurredAt(occurredAt) || occurredAt > maxDate) return showMessage('请选择有效日期')
    const fields = {
      type,
      amount: fromCents(cents),
      category,
      note: note.trim(),
      occurredAt: combineDateWithTime(occurredAt, initialTransaction?.occurredAt),
      includeInBudget: type === 'expense' && includeInBudget
    }

    const saved = await run(() => onSubmit(fields, !initialTransaction && !reminderLabel && continueEntry))
    if (saved && !initialTransaction) {
      setAmount('')
      setNote('')
      setShowAmountKeyboard(true)
    }
  }

  function applyTemplate(id: string | null) {
    const selected = templates.find((template) => template.id === id)
    if (!selected) return
    setType(selected.type)
    setAmount(String(selected.amount))
    setSelectedCategories((previous) => ({ ...previous, [selected.type]: selected.category }))
    setNote(selected.note)
    setIncludeInBudget(selected.type !== 'expense' || selected.includeInBudget)
  }

  function showKeyboard() {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    setShowAmountKeyboard(true)
  }

  function handleNativeFieldFocus(event: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) {
    focusedFieldRef.current = event.currentTarget
    setShowAmountKeyboard(false)
  }

  function handleNativeFieldBlur() {
    focusedFieldRef.current = null
  }

  useEffect(() => {
    const container = scrollContainerRef.current
    const field = focusedFieldRef.current
    if (!container || !field || showAmountKeyboard) return

    const animationFrame = requestAnimationFrame(() => {
      const card = field.closest('label') ?? field
      const containerRect = container.getBoundingClientRect()
      const cardRect = card.getBoundingClientRect()
      const edgeSpacing = 12

      if (cardRect.bottom > containerRect.bottom - edgeSpacing) {
        container.scrollTop += cardRect.bottom - containerRect.bottom + edgeSpacing
      } else if (cardRect.top < containerRect.top + edgeSpacing) {
        container.scrollTop -= containerRect.top - cardRect.top + edgeSpacing
      }
    })

    return () => cancelAnimationFrame(animationFrame)
  }, [showAmountKeyboard, viewportHeight])

  return (
    <Flex component="form" id={id} direction="column" h="100%" mih={0} style={{ overflow: 'hidden' }} onSubmit={handleSubmit}>
      <SegmentedControl
        disabled={busy}
        w={176}
        mx="auto"
        mb="xs"
        value={type}
        data={[{ label: '支出', value: 'expense' }, { label: '收入', value: 'income' }]}
        onChange={(value) => setType(value as TransactionType)}
      />

      <Stack ref={scrollContainerRef} flex={1} mih={0} gap="xs" px="md" pb="md" style={{ overflowX: 'hidden', overflowY: 'auto', overscrollBehavior: 'contain' }}>
        {reminderLabel && <Alert color="orange" variant="light" p="xs">{reminderLabel}</Alert>}
        {!initialTransaction && !reminderLabel && templates.length > 0 && <Select
          size="sm"
          aria-label="套用账单模板"
          placeholder="套用账单模板"
          value={null}
          data={templates.map((template) => ({ value: template.id, label: `${template.name} · ${template.type === 'income' ? '收入' : '支出'} ${formatMoney(template.amount)}` }))}
          disabled={busy}
          onChange={applyTemplate}
        />}
        <AmountInput value={amount} onActivateKeyboard={showKeyboard} />

        <CategoryPicker disabled={busy} categories={categories} value={category} onChange={(value) => setSelectedCategories({ ...selectedCategories, [type]: value })} />

        <Paper p="md" style={{ scrollMarginBottom: 16 }}>
          <Stack gap="md">
            <TextInput
              disabled={busy}
              label="日期"
              type="date"
              value={occurredAt}
              max={maxDate}
              onFocus={handleNativeFieldFocus}
              onBlur={handleNativeFieldBlur}
              onChange={(event) => setOccurredAt(event.target.value)}
            />
            {type === 'expense' && (
              <>
                <Divider />
            <Switch
              disabled={busy}
              checked={includeInBudget}
              onChange={(event) => setIncludeInBudget(event.currentTarget.checked)}
              aria-label="计入日常消费"
              label="计入日常消费"
              description="关闭后仍会记账并减少可支配金额，但不进入日常消费和预算"
              labelPosition="left"
              w="100%"
            />
              </>
            )}
            <Divider />
            <Textarea disabled={busy} label="备注" value={note} autosize minRows={2} maxRows={3} onFocus={handleNativeFieldFocus} onBlur={handleNativeFieldBlur} onChange={(event) => setNote(event.target.value)} />
            {!initialTransaction && commonNotes.length > 0 && <Box><Text size="xs" c="dimmed" mb={4}>常用备注</Text><Group gap="xs">{commonNotes.map((item) => <Button key={item} disabled={busy} type="button" size="compact-xs" variant="light" onClick={() => setNote(item)} style={{ maxWidth: '100%' }}><Text size="xs" truncate>{item}</Text></Button>)}</Group></Box>}
            {!initialTransaction && !reminderLabel && <Switch disabled={busy} label="保存后继续记账" checked={continueEntry} onChange={(event) => setContinueEntry(event.currentTarget.checked)} />}
          </Stack>
        </Paper>
      </Stack>

      {showAmountKeyboard && (
        <Box bg="var(--book-surface)" pb="env(safe-area-inset-bottom)" style={{ flexShrink: 0 }}>
          <AmountKeyboard
            disabled={busy}
            value={amount}
            onChange={setAmount}
            onDismiss={() => setShowAmountKeyboard(false)}
            onSubmit={() => document.getElementById(id)?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))}
          />
        </Box>
      )}
    </Flex>
  )
}
