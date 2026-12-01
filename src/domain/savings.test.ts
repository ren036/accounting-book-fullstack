import { describe, expect, it } from 'vitest'
import { createGeneralSavingsBucket, getSuggestedMonthlyDeposit, summarizeRecentSavingsMonths, type SavingsBucket, type SavingsMovement } from './savings'
import { validateSavingsLedger } from '../lib/dataValidation'

const movements: SavingsMovement[] = [
  { id: 'd', bucketId: 'general-savings', type: 'deposit', amount: 1000, occurredAt: '2025-12-01', note: '' },
  { id: 'w', bucketId: 'general-savings', type: 'withdrawal', amount: 800, occurredAt: '2026-01-01', note: '' },
]

describe('savings invariants', () => {
  it('suggests exactly one cent when one cent remains in the current month', () => {
    const goal: SavingsBucket = { ...createGeneralSavingsBucket(), id: 'goal', kind: 'goal', targetAmount: 0.30, targetDate: '2026-11-30' }
    expect(getSuggestedMonthlyDeposit(goal, 0.29, new Date(2026, 10, 20))).toBe(0.01)
  })

  it('includes the previous year in the last six months', () => {
    const result = summarizeRecentSavingsMonths(movements, '2026-02')
    expect(result.map(({ month }) => month)).toEqual(['2025-09', '2025-10', '2025-11', '2025-12', '2026-01', '2026-02'])
    expect(result[3].deposits).toBe(1000)
    expect(result[4].withdrawals).toBe(800)
  })

  it('prevents deleting or reducing deposits needed by withdrawals', () => {
    const buckets = [createGeneralSavingsBucket()]
    expect(() => validateSavingsLedger(buckets, movements)).not.toThrow()
    expect(() => validateSavingsLedger(buckets, movements.slice(1))).toThrow('余额不足')
    expect(() => validateSavingsLedger(buckets, [{ ...movements[0], amount: 500 }, movements[1]])).toThrow('余额不足')
  })

  it('rejects backdated withdrawals even when the current total is positive', () => {
    expect(() => validateSavingsLedger([createGeneralSavingsBucket()], [{ ...movements[1], occurredAt: '2025-11-01' }, movements[0]])).toThrow('余额不足')
  })

  it('supports old date-only backups without guessing order within the same day', () => {
    expect(() => validateSavingsLedger([createGeneralSavingsBucket()], [{ ...movements[1], occurredAt: '2025-12-01' }, movements[0]])).not.toThrow()
  })
})
