export type TransactionType = 'income' | 'expense'
export type TransactionScope = 'all' | 'daily'

export type Transaction = {
  id: string
  type: TransactionType
  amount: number
  category: string
  note: string
  occurredAt: string
  includeInBudget: boolean
}

export type EditableTransactionFields = Pick<Transaction, 'type' | 'amount' | 'category' | 'note' | 'occurredAt' | 'includeInBudget'>

export function updateTransaction(
  transaction: Transaction,
  fields: EditableTransactionFields
): Transaction {
  return {
    ...transaction,
    ...fields
  }
}

export function getTransactionNoteDisplay(note: string): string | null {
  const trimmed = note.trim()
  return trimmed.length > 0 ? trimmed : null
}

export function filterTransactionsByScope(transactions: Transaction[], scope: TransactionScope): Transaction[] {
  return scope === 'daily'
    ? transactions.filter((transaction) => transaction.type === 'income' || isDailyExpense(transaction))
    : transactions
}

export function isDailyExpense(transaction: Transaction): boolean {
  return transaction.type === 'expense' && transaction.includeInBudget !== false
}

export function filterTransactionsByYear(transactions: Transaction[], year: string): Transaction[] {
  return transactions.filter((transaction) => transaction.occurredAt.startsWith(year))
}

export function searchTransactions(transactions: Transaction[], query: string): Transaction[] {
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean)

  if (terms.length === 0) return transactions

  return transactions.filter((transaction) => {
    const typeLabel = transaction.type === 'income' ? '收入 income' : transaction.includeInBudget === false ? '支出 expense 非日常支出' : '支出 expense 日常消费'
    const searchableText = [
      transaction.category,
      transaction.note,
      String(transaction.amount),
      transaction.amount.toFixed(2),
      typeLabel
    ].join(' ').toLocaleLowerCase()

    return terms.every((term) => searchableText.includes(term))
  })
}
