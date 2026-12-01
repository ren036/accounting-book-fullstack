import type { TransactionScope, TransactionType } from '../domain/transaction'

export function budgetPath(month: string): string {
  return `/funds?tab=budget&month=${month}`
}

export function monthPath(month: string, view?: { type: TransactionType; scope: TransactionScope }): string {
  const path = `/stats/month/${month}`
  return view ? `${path}?type=${view.type}&scope=${view.scope}` : path
}

export function transactionPath(id: string, edit = false) {
  const simpleId = /^[\w-]+$/.test(id)
  const path = `/transactions/${simpleId ? id : 'record'}${edit ? '/edit' : ''}`
  return simpleId ? path : `${path}?${new URLSearchParams({ id })}`
}
