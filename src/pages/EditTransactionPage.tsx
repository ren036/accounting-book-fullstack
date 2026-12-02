import { TransactionEditorPage } from './TransactionEditorPage'
import type { EditableTransactionFields, Transaction } from '../domain/transaction'
import { updateTransaction } from '../domain/transaction'
import { editTransaction } from '../lib/ledgerStore'
import { showMessage } from '../ui/feedback'
import { useAppData } from '../context/AppDataContext'

type EditTransactionPageProps = {
  transaction: Transaction
  viewportHeight: number
  onCancel: () => void
  onSaved: () => void
}

export function EditTransactionPage({ transaction, viewportHeight, onCancel, onSaved }: EditTransactionPageProps) {
  const { mutateLedger } = useAppData()
  async function handleSubmit(fields: EditableTransactionFields) {
    await mutateLedger(() => editTransaction(updateTransaction(transaction, fields)), () => showMessage('修改成功'))
    onSaved()
  }

  return (
    <TransactionEditorPage
      title="编辑账单"
      formId="edit-transaction-form"
      viewportHeight={viewportHeight}
      initialTransaction={transaction}
      onCancel={onCancel}
      onSubmit={handleSubmit}
    />
  )
}
