import { Button, Group, Paper, ScrollArea, SimpleGrid, Stack, Text } from '@mantine/core'
import { sumTransactionAmounts } from '../../domain/summary'
import type { Transaction } from '../../domain/transaction'
import { formatMoney, fromCents } from '../../lib/money'
import { SummaryMetric } from '../../ui/display'

const previewLimit = 8

type CsvImportPreviewProps = {
  rows: Transaction[]
  skipped: number
  busy: boolean
  onConfirm: () => void
}

export function CsvImportPreview({ rows, skipped, busy, onConfirm }: CsvImportPreviewProps) {
  const amounts = sumTransactionAmounts(rows)

  return <Stack gap="sm">
    <Text size="sm">待新增 {rows.length} 笔{skipped > 0 && ` · 已导入 ${skipped} 笔`}</Text>
    {rows.length > 0 && <>
      <SimpleGrid cols={2} spacing="xs">
        <SummaryMetric label="收入合计" value={formatMoney(fromCents(amounts.incomeCents))} color="teal.7" />
        <SummaryMetric label="支出合计" value={formatMoney(fromCents(amounts.expenseCents))} />
      </SimpleGrid>
      <ScrollArea.Autosize mah={250} aria-label="待新增账单样例">
        <Stack gap="xs">
          {rows.slice(0, previewLimit).map((row) => <Paper key={row.id} withBorder p="xs">
            <Group justify="space-between" gap="xs" wrap="nowrap">
              <Text size="sm" fw={650} truncate>{row.category}</Text>
              <Text size="sm" fw={650}>{row.type === 'income' ? '+' : '-'}{formatMoney(row.amount)}</Text>
            </Group>
            <Text size="xs" c="dimmed">
              {row.occurredAt} · {row.type === 'income' ? '收入' : row.includeInBudget ? '日常支出' : '非日常支出'}
            </Text>
            {row.note.trim() && <Text size="xs" mt={2} lineClamp={2} style={{ overflowWrap: 'anywhere' }}>{row.note}</Text>}
          </Paper>)}
        </Stack>
      </ScrollArea.Autosize>
      {rows.length > previewLimit && <Text size="xs" c="dimmed">显示前 {previewLimit} 笔，确认后将导入全部 {rows.length} 笔待新增账单。</Text>}
    </>}
    <Button loading={busy} disabled={rows.length === 0} onClick={onConfirm}>确认导入 CSV</Button>
  </Stack>
}
