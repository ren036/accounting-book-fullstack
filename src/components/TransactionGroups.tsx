import { Box, Button, Stack, Text } from '@mantine/core'
import type { DailyTransactionGroup } from '../domain/summary'
import { TransactionRow } from './TransactionRow'
import { usePageState } from '../context/PageStateContext'
import { useLocation } from 'react-router-dom'

export function TransactionGroups({
  groups,
  onOpen,
}: {
  groups: DailyTransactionGroup[]
  onOpen: (id: string) => void
}) {
  const { pathname } = useLocation()
  const [visibleCount, setVisibleCount] = usePageState(`list-count:${pathname}`, 100)
  const total = groups.reduce((count, group) => count + group.transactions.length, 0)
  let remaining = visibleCount
  const visibleGroups = groups.flatMap((group) => {
    const transactions = group.transactions.slice(0, Math.max(remaining, 0))
    remaining -= transactions.length
    return transactions.length ? [{ ...group, transactions }] : []
  })
  return (
    <Stack gap="xs">
      {visibleGroups.map((group) => (
        <section key={group.date}>
          <Text size="sm" c="dimmed" fw={600} px='xs'>{group.label}</Text>
          <Box className="transaction-list">
            {group.transactions.map((transaction) => (
              <TransactionRow key={transaction.id} transaction={transaction} onOpen={onOpen} />
            ))}
          </Box>
        </section>
      ))}
      {total > visibleCount && <Button variant="light" onClick={() => setVisibleCount((count) => count + 100)}>加载更多（还有 {total - visibleCount} 笔）</Button>}
    </Stack>
  )
}
