import type { Transaction } from './transaction'
import { sumTransactionAmounts } from './summary'
import { formatLocalDateTime, shiftMonth } from '../lib/dates'
import { fromCents, toCents } from '../lib/money'

type SavingsBucketKind = 'general' | 'goal'
export type SavingsBucketStatus = 'active' | 'used' | 'cancelled'

export type SavingsBucket = {
  id: string
  kind: SavingsBucketKind
  name: string
  targetAmount: number | null
  targetDate: string | null
  createdAt: string
  status: SavingsBucketStatus
}

export type SavingsMovementType = 'deposit' | 'withdrawal'

export type SavingsMovement = {
  id: string
  bucketId: string
  type: SavingsMovementType
  amount: number
  occurredAt: string
  note: string
}

type MonthlySavingsSummary = {
  month: string
  deposits: number
  withdrawals: number
  net: number
}

type DisposableSummary = {
  openingBalance: number
  income: number
  expense: number
  deposits: number
  withdrawals: number
  balance: number
}

export const GENERAL_SAVINGS_BUCKET_ID = 'general-savings'

export function createGeneralSavingsBucket(): SavingsBucket {
  return {
    id: GENERAL_SAVINGS_BUCKET_ID,
    kind: 'general',
    name: '通用储蓄',
    targetAmount: null,
    targetDate: null,
    createdAt: formatLocalDateTime(),
    status: 'active'
  }
}

export function getBucketBalance(movements: SavingsMovement[], bucketId: string): number {
  return fromCents(movements.reduce((balance, movement) => (
    movement.bucketId === bucketId ? balance + movementCents(movement) : balance
  ), 0))
}

export function getTotalSavings(movements: SavingsMovement[], buckets?: SavingsBucket[]): number {
  const closedIds = new Set(buckets?.filter(({ status }) => status === 'used' || status === 'cancelled').map(({ id }) => id) ?? [])
  return fromCents(movements.reduce((total, movement) => (
    closedIds.has(movement.bucketId) ? total : total + movementCents(movement)
  ), 0))
}

export function normalizeSavingsBucketStatus(status: unknown): SavingsBucketStatus {
  if (status === 'used' || status === 'consumed') return 'used'
  if (status === 'cancelled') return 'cancelled'
  return 'active'
}

export function isSavingsBucketStatus(status: unknown): status is SavingsBucketStatus {
  return status === 'active' || status === 'used' || status === 'cancelled'
}

export function summarizeDisposable(
  transactions: Transaction[],
  movements: SavingsMovement[],
  openingBalance: number,
  before?: string
): DisposableSummary {
  const { incomeCents, expenseCents } = sumTransactionAmounts(transactions, (transaction) => !before || transaction.occurredAt < before)
  const movementTotals = movements.reduce((result, movement) => {
    if (before && movement.occurredAt >= before) return result
    result[movement.type === 'deposit' ? 'deposits' : 'withdrawals'] += toCents(movement.amount)
    return result
  }, { deposits: 0, withdrawals: 0 })

  const openingCents = toCents(openingBalance)

  return {
    openingBalance: fromCents(openingCents),
    income: fromCents(incomeCents),
    expense: fromCents(expenseCents),
    deposits: fromCents(movementTotals.deposits),
    withdrawals: fromCents(movementTotals.withdrawals),
    balance: fromCents(openingCents + incomeCents - expenseCents - movementTotals.deposits + movementTotals.withdrawals)
  }
}

export function calibrateOpeningDisposableBalance(
  transactions: Transaction[],
  movements: SavingsMovement[],
  desiredBalance: number
): number {
  const activityBalance = summarizeDisposable(transactions, movements, 0).balance
  return fromCents(toCents(desiredBalance) - toCents(activityBalance))
}

export function getGoalProgress(bucket: SavingsBucket, balance: number): number {
  if (!bucket.targetAmount || bucket.targetAmount <= 0) return 0
  return Math.max(0, balance / bucket.targetAmount * 100)
}

export function summarizeSavingsMonths(movements: SavingsMovement[], year: string, throughMonth: string): MonthlySavingsSummary[] {
  const upperMonth = throughMonth.startsWith(year) ? Number(throughMonth.slice(5, 7)) : 12
  const monthlyTotals = movements.reduce<Record<string, { deposits: number; withdrawals: number }>>((result, movement) => {
    const month = movement.occurredAt.slice(0, 7)
    const monthNumber = Number(month.slice(5, 7))
    if (!month.startsWith(year) || monthNumber < 1 || monthNumber > upperMonth) return result

    const totals = result[month] ??= { deposits: 0, withdrawals: 0 }
    totals[movement.type === 'deposit' ? 'deposits' : 'withdrawals'] += toCents(movement.amount)
    return result
  }, {})

  return Array.from({ length: upperMonth }, (_item, index) => index + 1).map((monthNumber) => {
    const month = `${year}-${String(monthNumber).padStart(2, '0')}`
    const totals = monthlyTotals[month] ?? { deposits: 0, withdrawals: 0 }
    return displaySavingsMonth(month, totals)
  })
}

export function summarizeRecentSavingsMonths(movements: SavingsMovement[], throughMonth: string): MonthlySavingsSummary[] {
  const months = Array.from({ length: 6 }, (_, index) => shiftMonth(throughMonth, index - 5))
  const totals = new Map(months.map((month) => [month, { deposits: 0, withdrawals: 0 }]))
  for (const movement of movements) {
    const total = totals.get(movement.occurredAt.slice(0, 7))
    if (total) total[movement.type === 'deposit' ? 'deposits' : 'withdrawals'] += toCents(movement.amount)
  }
  return months.map((month) => {
    const total = totals.get(month)!
    return displaySavingsMonth(month, total)
  })
}

export function getSuggestedMonthlyDeposit(bucket: SavingsBucket, balance: number, today = new Date()): number | null {
  if (bucket.kind !== 'goal' || bucket.status !== 'active' || !bucket.targetAmount || !bucket.targetDate) return null
  const remainingCents = Math.max(toCents(bucket.targetAmount) - toCents(balance), 0)
  if (remainingCents === 0) return 0

  const [targetYear, targetMonth] = bucket.targetDate.split('-').map(Number)
  if (!targetYear || !targetMonth) return null
  const monthsRemaining = Math.max((targetYear - today.getFullYear()) * 12 + targetMonth - today.getMonth(), 1)
  return fromCents(Math.ceil(remainingCents / monthsRemaining))
}

function movementCents(movement: SavingsMovement): number {
  return toCents(movement.amount) * (movement.type === 'deposit' ? 1 : -1)
}

function displaySavingsMonth(month: string, cents: { deposits: number; withdrawals: number }): MonthlySavingsSummary {
  return { month, deposits: fromCents(cents.deposits), withdrawals: fromCents(cents.withdrawals), net: fromCents(cents.deposits - cents.withdrawals) }
}
