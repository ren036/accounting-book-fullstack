import { describe, expect, it } from 'vitest'
import { dueReminderDate, nextReminderDate, type BillTemplate, type ReminderFrequency } from './templates'

function schedule(frequency: ReminderFrequency, startDate: string, lastHandledDate: string | null): BillTemplate {
  return {
    id: 'test', name: '房租', type: 'expense', amount: 1200, category: '住房', note: '', includeInBudget: false,
    reminder: { frequency, startDate, paused: false }, lastHandledDate,
  }
}

describe('billing periods', () => {
  it('clamps short months and returns to the original day in longer months', () => {
    expect(nextReminderDate(schedule('monthly', '2026-01-31', '2026-01-31'))).toBe('2026-02-28')
    expect(nextReminderDate(schedule('monthly', '2026-01-31', '2026-02-28'))).toBe('2026-03-31')
  })

  it('anchors annual reminders to their original leap day and weekly reminders to their weekday', () => {
    expect(nextReminderDate(schedule('yearly', '2024-02-29', '2024-02-29'))).toBe('2025-02-28')
    expect(nextReminderDate(schedule('yearly', '2024-02-29', '2027-02-28'))).toBe('2028-02-29')
    expect(nextReminderDate(schedule('weekly', '2026-12-26', '2026-12-26'))).toBe('2027-01-02')
  })

  it('only lists the earliest unhandled occurrence for an active reminder that has arrived', () => {
    const template = schedule('weekly', '2026-11-07', '2026-11-07')
    expect(dueReminderDate(template, '2026-11-13')).toBeNull()
    expect(dueReminderDate(template, '2026-11-30')).toBe('2026-11-14')
    expect(dueReminderDate({ ...template, reminder: { ...template.reminder!, paused: true } }, '2026-11-30')).toBeNull()
    expect(dueReminderDate({ ...template, reminder: null }, '2026-11-30')).toBeNull()
  })
})
