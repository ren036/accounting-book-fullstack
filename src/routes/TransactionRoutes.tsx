import { Button, Center, Flex, Text } from '@mantine/core'
import { useParams, useSearchParams } from 'react-router-dom'
import { useAppData } from '../context/AppDataContext'
import { dueReminderDate } from '../domain/templates'
import { useLedgerNavigation } from '../hooks/useLedgerNavigation'
import { isSupportedOccurredAt, todayInputValue } from '../lib/dates'
import { deleteTransaction } from '../lib/ledgerStore'
import { EditTransactionPage } from '../pages/EditTransactionPage'
import { EntryPage } from '../pages/EntryPage'
import { TransactionDetailPage } from '../pages/TransactionDetailPage'
import { transactionPath } from './ledgerPaths'

export function EntryRoute({ viewportHeight }: { viewportHeight: number }) {
  const { back } = useLedgerNavigation()
  const [params] = useSearchParams()
  const { billTemplates } = useAppData()
  const templateId = params.get('template')
  const template = templateId ? billTemplates.find(({ id }) => id === templateId) : undefined
  const due = params.get('due')
  const today = todayInputValue()
  if ((templateId && !template) || (due !== null && (!template || dueReminderDate(template, today) !== due))) {
    return <Center h="100%"><Flex direction="column" align="center" gap="sm">
      <Text c="dimmed">{due !== null ? '这期提醒已处理、暂停或变更' : '找不到这个账单模板'}</Text>
      <Button variant="subtle" onClick={() => back('/templates')}>返回</Button>
    </Flex></Center>
  }
  const type = params.get('type') === 'income' ? 'income' : 'expense'
  const date = params.get('date') ?? ''
  const initialDate = due ?? (date.length === 10 && isSupportedOccurredAt(date) && date <= today ? date : undefined)
  const reminder = due && template ? { templateId: template.id, date: due, name: template.name } : undefined
  const exit = () => back(templateId ? '/templates' : '/')
  return <EntryPage
    key={templateId ? `${templateId}:${due ?? ''}` : 'regular'}
    viewportHeight={viewportHeight}
    initialType={type}
    initialDate={initialDate}
    initialPreset={template}
    reminder={reminder}
    onCancel={exit}
    onSaved={(continueEntry) => { if (!continueEntry) exit() }}
  />
}

export function TransactionDetailRoute() {
  const id = useTransactionId()
  const data = useAppData()
  const { open, back } = useLedgerNavigation()
  const transaction = data.transactions.find((item) => item.id === id)
  if (!transaction) return <NotFoundPage onBack={() => back('/')} />
  return <TransactionDetailPage
    transaction={transaction}
    onBack={() => back('/')}
    onDeleted={async (transactionId) => {
      await data.mutateLedger(() => deleteTransaction(transactionId))
      back('/')
    }}
    onEdit={() => open(transactionPath(id, true))}
  />
}

export function EditTransactionRoute({ viewportHeight }: { viewportHeight: number }) {
  const id = useTransactionId()
  const data = useAppData()
  const { back } = useLedgerNavigation()
  const transaction = data.transactions.find((item) => item.id === id)
  const returnToDetail = () => back(transactionPath(id))
  if (!transaction) return <NotFoundPage onBack={() => back('/')} />
  return <EditTransactionPage
    key={id}
    transaction={transaction}
    viewportHeight={viewportHeight}
    onCancel={returnToDetail}
    onSaved={returnToDetail}
  />
}

function useTransactionId() {
  const { id = '' } = useParams()
  const [params] = useSearchParams()
  return id === 'record' ? params.get('id') ?? id : id
}

function NotFoundPage({ onBack }: { onBack: () => void }) { return <Center h="100%"><Flex direction="column" align="center" gap="sm"><Text c="dimmed">找不到这笔账单</Text><Button variant="subtle" onClick={onBack}>返回</Button></Flex></Center> }
