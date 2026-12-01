import type { Transaction } from '../domain/transaction'
import { validateTransaction } from './dataValidation'

const columns = [
  { label: '日期', field: 'occurredAt', aliases: ['记账日期', 'date', 'occurredat'], required: true },
  { label: '类型', field: 'type', aliases: ['收支类型', 'type'], required: true },
  { label: '金额', field: 'amount', aliases: ['amount'], required: true },
  { label: '分类', field: 'category', aliases: ['category'], required: true },
  { label: '备注', field: 'note', aliases: ['note'], required: false },
  { label: '计入日常支出', field: 'includeInBudget', aliases: ['计入日常消费', 'includeinbudget'], required: false },
] as const

export const csvTemplate = `\uFEFF${columns.map(({ label }) => label).join(',')}\r\n`

type CsvRow = { line: number; cells: string[] }

function parseRows(source: string): CsvRow[] {
  const rows: CsvRow[] = []
  let line = 1
  let rowLine = 1
  let cells: string[] = []
  let field = ''
  let state: 'start' | 'unquoted' | 'quoted' | 'closed' = 'start'

  function finishRow() {
    cells.push(field)
    if (cells.some((cell) => cell.trim())) rows.push({ line: rowLine, cells })
    cells = []
    field = ''
  }

  for (const character of source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')) {
    if (state === 'quoted') {
      if (character === '"') state = 'closed'
      else field += character
      if (character === '\n') line++
      continue
    }
    if (character === ',') {
      cells.push(field)
      field = ''
      state = 'start'
    } else if (character === '\n') {
      finishRow()
      rowLine = ++line
      state = 'start'
    } else if (character === '"' && (state === 'start' || state === 'closed')) {
      if (state === 'closed') field += character
      state = 'quoted'
    } else {
      if (state === 'closed' || character === '"') throw new Error(`CSV 第 ${rowLine} 行的引号格式不正确`)
      field += character
      state = 'unquoted'
    }
  }

  if (state === 'quoted') throw new Error(`CSV 第 ${rowLine} 行的引号未闭合`)
  finishRow()
  return rows
}

function normalizeDate(value: string): string {
  const date = /^(\d{4})([-/])(\d{1,2})\2(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(value)
  if (!date) return value
  const [, year, , month, day, hour, minute, second = '00'] = date
  const formatted = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`
  return hour === undefined ? formatted : `${formatted} ${hour.padStart(2, '0')}:${minute}:${second}`
}

function parseDailyFlag(value: string): boolean {
  if (['', 'true', '1', '是'].includes(value)) return true
  if (['false', '0', '否'].includes(value)) return false
  throw new Error('计入日常支出请填写是或否')
}

export async function parseCsvTransactions(source: string): Promise<Transaction[]> {
  const [header, ...rows] = parseRows(source)
  if (!header) throw new Error('CSV 文件没有内容')
  const indexes = new Map<string, number>()
  const headers = header.cells.map((value) => value.trim().toLowerCase())
  for (const { label, field, aliases, required } of columns) {
    const names: readonly string[] = [label, ...aliases]
    const index = headers.findIndex((name) => names.includes(name))
    if (index < 0 && required) throw new Error(`CSV 表头缺少「${label}」列`)
    if (index >= 0 && headers.slice(index + 1).some((name) => names.includes(name))) throw new Error(`CSV 表头重复了「${label}」列`)
    indexes.set(field, index)
  }
  if (rows.length === 0) throw new Error('CSV 文件只有表头，请添加账单')

  const transactions = rows.map(({ line, cells }) => {
    const get = (field: string) => cells[indexes.get(field) ?? -1] ?? ''
    try {
      if (cells.length > headers.length) throw new Error('列数超过表头，包含逗号的字段请用双引号包住')
      const type = get('type').trim().toLowerCase()
      const amount = get('amount').trim()
      if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(amount)) throw new Error('金额须为大于 0 的数字，最多两位小数')
      return validateTransaction({
        id: 'csv', type: type === '收入' ? 'income' : type === '支出' ? 'expense' : type,
        amount: Number(amount.replace(/,/g, '')), category: get('category').trim(), note: get('note'),
        occurredAt: normalizeDate(get('occurredAt').trim()), includeInBudget: parseDailyFlag(get('includeInBudget').trim().toLowerCase()),
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : '账单格式不正确'
      throw new Error(`CSV 第 ${line} 行：${message}`)
    }
  })

  // The same batch gets the same IDs, including separate IDs for repeated rows in the file.
  const rowKeys = transactions.map(({ occurredAt, type, amount, category, note, includeInBudget }) =>
    JSON.stringify([occurredAt, type, amount, category, note, includeInBudget]))
  const sortedKeys = [...rowKeys].sort()
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(sortedKeys)))
  const batch = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
  const nextIndex = new Map<string, number>()
  sortedKeys.forEach((key, index) => { if (!nextIndex.has(key)) nextIndex.set(key, index) })
  return transactions.map((transaction, index) => {
    const key = rowKeys[index]
    const position = nextIndex.get(key)!
    nextIndex.set(key, position + 1)
    return { ...transaction, id: `csv-${batch}-${position}` }
  })
}

export async function readCsvTransactions(file: File): Promise<Transaction[]> {
  const bytes = await file.arrayBuffer()
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    try { text = new TextDecoder('gb18030', { fatal: true }).decode(bytes) }
    catch { throw new Error('无法读取 CSV 编码，请另存为 UTF-8 CSV 后重试') }
  }
  return parseCsvTransactions(text)
}
