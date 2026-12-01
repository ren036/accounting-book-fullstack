export function todayInputValue(date = new Date()): string {
  return formatLocalDate(date)
}

export function combineDateWithTime(date: string, existingOccurredAt?: string, now = new Date()): string {
  if (existingOccurredAt?.length === 10) return date
  const existingTime = existingOccurredAt?.match(/ (\d{2}:\d{2}:\d{2})$/)?.[1]
  return `${date} ${existingTime ?? formatLocalTime(now)}`
}

export function formatLocalDateTime(date = new Date()): string {
  return `${formatLocalDate(date)} ${formatLocalTime(date)}`
}

export function isSupportedOccurredAt(value: string): boolean {
  if (typeof value !== 'string') return false
  const match = /^(\d{4})-(\d{2})-(\d{2})(?: (\d{2}):(\d{2}):(\d{2}))?$/.exec(value)
  if (!match) return false
  const [, y, m, d, h = '0', min = '0', s = '0'] = match
  const year = Number(y), month = Number(m), day = Number(d)
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
  return year >= 1 && month >= 1 && month <= 12 && day >= 1 && day <= days[month - 1]
    && Number(h) < 24 && Number(min) < 60 && Number(s) < 60
}

export function currentMonth(date = new Date()): string {
  return formatLocalDate(date).slice(0, 7)
}

export function currentYear(date = new Date()): string {
  return String(date.getFullYear()).padStart(4, '0')
}

export function getMonthEndDate(month: string): string {
  if (!isSupportedOccurredAt(`${month}-01`)) throw new Error('月份无效')
  const [year, monthNumber] = month.split('-').map(Number)
  // setFullYear also supports years below 100.
  const end = new Date(0)
  end.setFullYear(year, monthNumber, 0)
  return `${month}-${end.getDate()}`
}

export function shiftMonth(month: string, offset: number): string {
  const match = /^(\d{4})-(\d{2})$/.exec(month)
  const monthNumber = Number(match?.[2])
  if (!match || monthNumber < 1 || monthNumber > 12) return month

  const absoluteMonth = Number(match[1]) * 12 + monthNumber - 1 + offset
  const year = Math.floor(absoluteMonth / 12)
  const shiftedMonth = absoluteMonth - year * 12 + 1
  return `${String(year).padStart(4, '0')}-${String(shiftedMonth).padStart(2, '0')}`
}

function formatLocalDate(date: Date): string {
  const year = currentYear(date)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function formatLocalTime(date: Date): string {
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  const seconds = String(date.getSeconds()).padStart(2, '0')
  return `${hours}:${minutes}:${seconds}`
}
