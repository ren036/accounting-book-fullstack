import { Box, Stack, Text } from '@mantine/core'

export function EmptyState({ children }: { children: React.ReactNode }) {
  return <Box py={36} ta="center" c="dimmed">{children}</Box>
}

/** 结余的正负配色：非负为绿、为负为红，与收入/支出的语义保持一致 */
export function balanceColor(balance: number) {
  return balance >= 0 ? 'teal.7' : 'red.6'
}

export function SummaryMetric({
  label,
  value,
  color,
  compact = false,
}: {
  label: string
  value: string
  color?: string
  compact?: boolean
}) {
  return (
    <Stack gap={2} ta="center">
      <Text size="xs" c="dimmed">{label}</Text>
      <Text size={compact ? 'xs' : 'sm'} fw={700} c={color}>{value}</Text>
    </Stack>
  )
}
