import { getMonthEndDate, isSupportedOccurredAt, shiftMonth } from '../lib/dates'
import type { EditableTransactionFields } from './transaction'

export type TemplateFields = Omit<EditableTransactionFields, 'occurredAt'>
export type ReminderFrequency = 'weekly' | 'monthly' | 'yearly'

export const reminderFrequencyLabels: Record<ReminderFrequency, string> = {
  weekly: '每周', monthly: '每月', yearly: '每年',
}

export type BillTemplateDraft = TemplateFields & {
  id: string
  name: string
  reminder: { frequency: ReminderFrequency; startDate: string; paused: boolean } | null
}

export type BillTemplate = BillTemplateDraft & { lastHandledDate: string | null }

export function nextReminderDate(template: BillTemplate): string | null {
  const { reminder, lastHandledDate } = template
  if (!reminder) return null
  const { frequency, startDate } = reminder
  if (!lastHandledDate || startDate > lastHandledDate) return startDate

  if (frequency === 'weekly') {
    const week = 7 * 24 * 60 * 60 * 1000
    const start = Date.parse(`${startDate}T00:00:00Z`)
    const after = Date.parse(`${lastHandledDate}T00:00:00Z`)
    const next = new Date(start + (Math.floor((after - start) / week) + 1) * week).toISOString().slice(0, 10)
    return isSupportedOccurredAt(next) ? next : null
  }

  const [startYear, startMonth, day] = startDate.split('-').map(Number)
  const [lastYear, lastMonth] = lastHandledDate.split('-').map(Number)
  const period = frequency === 'yearly' ? 12 : 1
  const offset = Math.floor(((lastYear - startYear) * 12 + lastMonth - startMonth) / period) * period

  function occurrence(monthOffset: number) {
    const month = shiftMonth(startDate.slice(0, 7), monthOffset)
    if (!isSupportedOccurredAt(`${month}-01`)) return null
    const lastDay = Number(getMonthEndDate(month).slice(-2))
    return `${month}-${String(Math.min(day, lastDay)).padStart(2, '0')}`
  }

  const candidate = occurrence(offset)
  return candidate && candidate > lastHandledDate ? candidate : occurrence(offset + period)
}

export function dueReminderDate(template: BillTemplate, today: string): string | null {
  if (!template.reminder || template.reminder.paused) return null
  const dueDate = nextReminderDate(template)
  return dueDate && dueDate <= today ? dueDate : null
}
