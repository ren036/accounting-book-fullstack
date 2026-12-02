import { useState } from 'react'
import { ActionIcon, Badge, Box, Button, Group, Paper, Stack, Text, Title } from '@mantine/core'
import { ArrowLeft, Pencil, Plus, Trash2 } from 'lucide-react'
import { BillTemplateEditor } from '../components/BillTemplateEditor'
import type { LedgerMutation } from '../context/AppDataContext'
import { dueReminderDate, nextReminderDate, reminderFrequencyLabels, type BillTemplate } from '../domain/templates'
import { useAsyncAction } from '../hooks/useAsyncAction'
import { useToday } from '../hooks/useToday'
import { deleteBillTemplate, setBillReminderPaused, skipBillReminder } from '../lib/ledgerStore'
import { formatMoney } from '../lib/money'
import { EmptyState } from '../ui/display'
import { confirmAction, showMessage } from '../ui/feedback'
import { PageLayout } from '../ui/layout'

type BillTemplatesPageProps = {
  templates: BillTemplate[]
  mutateLedger: LedgerMutation
  onBack: () => void
  onUse: (id: string, date?: string) => void
}

export function BillTemplatesPage({ templates, mutateLedger, onBack, onUse }: BillTemplatesPageProps) {
  const [editor, setEditor] = useState<{ template: BillTemplate | null } | null>(null)
  const { busy, run } = useAsyncAction()
  const today = useToday()
  const rows = templates.map((template) => ({ template, due: dueReminderDate(template, today) }))
    .sort((a, b) => (a.due ?? '9999-99-99').localeCompare(b.due ?? '9999-99-99') || a.template.name.localeCompare(b.template.name, 'zh-CN'))

  async function removeTemplate(template: BillTemplate) {
    const confirmed = await confirmAction({ message: `删除「${template.name}」及其周期提醒？`, confirmLabel: '删除模板', destructive: true })
    if (confirmed) await mutateLedger(() => deleteBillTemplate(template.id), () => showMessage('模板已删除'))
  }

  async function skipReminder(template: BillTemplate, date: string) {
    const confirmed = await confirmAction({ message: `跳过「${template.name}」在 ${date} 的这期提醒？`, confirmLabel: '确认跳过' })
    if (confirmed) await mutateLedger(() => skipBillReminder(template.id, date), () => showMessage('已跳过本期'))
  }

  return <>
    <PageLayout header={
      <Group justify="space-between" gap="xs" wrap="nowrap">
        <ActionIcon size="lg" color="dark" variant="subtle" aria-label="返回" onClick={onBack}><ArrowLeft size={22} /></ActionIcon>
        <Title order={2} size="h4">账单模板</Title>
        <Button variant="light" size="compact-sm" leftSection={<Plus size={16} aria-hidden />} disabled={busy} onClick={() => setEditor({ template: null })}>新建</Button>
      </Group>
    }>
      {rows.length === 0 ? <EmptyState>还没有模板。可将房租、工资或订阅设为周期账单。</EmptyState> : rows.map(({ template, due }) => {
        const reminder = template.reminder
        const next = reminder && !reminder.paused ? nextReminderDate(template) : null
        return <Paper component="article" key={template.id} p="md" withBorder>
          <Stack gap="sm">
            <Group justify="space-between" gap="sm" wrap="nowrap">
              <Box miw={0}>
                <Group gap={6}>
                  <Text fw={700} style={{ overflowWrap: 'anywhere' }}>{template.name}</Text>
                  {due && <Badge color="orange" variant="light">待确认</Badge>}
                  {reminder?.paused && <Badge color="gray" variant="light">已暂停</Badge>}
                </Group>
                <Text size="xs" c="dimmed">{template.type === 'income' ? '收入' : '支出'} · {template.category}{reminder ? ` · ${reminderFrequencyLabels[reminder.frequency]}` : ''}</Text>
              </Box>
              <Text fw={700} style={{ flexShrink: 0 }} c={template.type === 'income' ? 'teal.7' : undefined}>{formatMoney(template.amount)}</Text>
            </Group>
            {next && <Text size="xs" c={due ? 'orange.8' : 'dimmed'}>{due ? '待确认日期' : '下次提醒'} {next}</Text>}
            {reminder && !reminder.paused && !next && <Text size="xs" c="dimmed">周期已结束</Text>}
            {template.note && <Text size="xs" c="dimmed" lineClamp={2}>{template.note}</Text>}
            <Group gap={6} justify="space-between">
              <Group gap={6}>
                <Button size="compact-sm" variant={due ? 'filled' : 'light'} disabled={busy} onClick={() => onUse(template.id, due ?? undefined)}>{due ? '确认记账' : '使用模板'}</Button>
                {due && <Button size="compact-sm" variant="subtle" color="gray" disabled={busy} onClick={() => void run(() => skipReminder(template, due))}>跳过本期</Button>}
              </Group>
              <Group gap={4}>
                {reminder && <Button size="compact-xs" variant="subtle" color="gray" disabled={busy} onClick={() => void run(() => mutateLedger(() => setBillReminderPaused(template.id, !reminder.paused)))}>{reminder.paused ? '恢复提醒' : '暂停提醒'}</Button>}
                <ActionIcon color="gray" variant="subtle" disabled={busy} aria-label={`编辑${template.name}`} onClick={() => setEditor({ template })}><Pencil size={16} /></ActionIcon>
                <ActionIcon color="red" variant="subtle" disabled={busy} aria-label={`删除${template.name}`} onClick={() => void run(() => removeTemplate(template))}><Trash2 size={16} /></ActionIcon>
              </Group>
            </Group>
          </Stack>
        </Paper>
      })}
    </PageLayout>
    {editor && <BillTemplateEditor template={editor.template} mutateLedger={mutateLedger} onClose={() => setEditor(null)} />}
  </>
}
