import { Button, Flex, Group, Title } from '@mantine/core'
import type { EditableTransactionFields, Transaction, TransactionType } from '../domain/transaction'
import type { BillTemplate, TemplateFields } from '../domain/templates'
import { TransactionForm } from '../components/TransactionForm'
import { useState } from 'react'

type TransactionEditorPageProps = {
  title: string
  formId: string
  viewportHeight: number
  initialTransaction?: Transaction
  initialType?: TransactionType
  initialDate?: string
  initialPreset?: TemplateFields
  templates?: BillTemplate[]
  reminderLabel?: string
  onCancel: () => void
  onSubmit: (fields: EditableTransactionFields, continueEntry?: boolean) => Promise<void>
  recentTransactions?: Transaction[]
}

export function TransactionEditorPage({
  title,
  formId,
  viewportHeight,
  initialTransaction,
  initialType,
  initialDate,
  initialPreset,
  templates,
  reminderLabel,
  onCancel,
  onSubmit,
  recentTransactions,
}: TransactionEditorPageProps) {
  const [saving, setSaving] = useState(false)
  return (
    <Flex component="section" direction="column" h="100%" mih={0} style={{ overflow: 'hidden' }}>
      <Group justify="space-between" px="md" py="xs" wrap="nowrap">
        <Button disabled={saving} variant="transparent" aria-label="取消" onClick={onCancel}>取消</Button>
        <Title order={2} size="h4">{title}</Title>
        <Button loading={saving} variant="transparent" type="submit" form={formId} aria-label="保存">保存</Button>
      </Group>
      <TransactionForm
        id={formId}
        viewportHeight={viewportHeight}
        initialTransaction={initialTransaction}
        initialType={initialType}
        initialDate={initialDate}
        initialPreset={initialPreset}
        templates={templates}
        reminderLabel={reminderLabel}
        onSubmit={onSubmit}
        onSubmittingChange={setSaving}
        recentTransactions={recentTransactions}
      />
    </Flex>
  )
}
