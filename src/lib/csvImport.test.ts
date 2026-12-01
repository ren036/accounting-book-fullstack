import { describe, expect, it } from 'vitest'
import { csvTemplate, parseCsvTransactions, readCsvTransactions } from './csvImport'

describe('CSV ledger import', () => {
  it('reads the template headers and preserves quoted notes, classifications and daily spending', async () => {
    const rows = await parseCsvTransactions(csvTemplate + [
      '2026/11/2 8:30,支出,"1,200.50",住房,"押金,备注""确认""\r\n第二行",否',
      '',
      '2026-11-03,支出,2.10,新分类',
      '2026-11-04,收入,300,兼职,,是',
    ].join('\r\n'))
    expect(rows).toEqual([
      expect.objectContaining({ occurredAt: '2026-11-02 08:30:00', type: 'expense', amount: 1200.5, category: '住房', note: '押金,备注"确认"\n第二行', includeInBudget: false }),
      expect.objectContaining({ occurredAt: '2026-11-03', type: 'expense', amount: 2.1, category: '新分类', note: '', includeInBudget: true }),
      expect.objectContaining({ occurredAt: '2026-11-04', type: 'income', amount: 300, category: '兼职', includeInBudget: false }),
    ])
  })

  it('decodes files saved by Chinese spreadsheet apps using GB18030', async () => {
    const bytes = Uint8Array.of(...new TextEncoder().encode('type,date,amount,category\r\nexpense,2026-11-05,12.50,'), 0xb2, 0xcd, 0xd2, 0xfb)
    const file = new File([bytes], '账单.csv')
    expect(await readCsvTransactions(file)).toEqual([expect.objectContaining({ category: '餐饮', amount: 12.5 })])
  })

  it('keeps stable IDs across reordered batches without losing identical rows', async () => {
    const expense = '2026-11-07,支出,15,餐饮'
    const income = '2026-11-08,收入,50,红包'
    const first = await parseCsvTransactions(`${csvTemplate}${expense}\n${income}\n${expense}`)
    const reordered = await parseCsvTransactions('category,amount,occurredAt,type,includeInBudget\n餐饮,15.00,2026/11/7,expense,true\n餐饮,15.0,2026/11/7,expense,1\n红包,50,2026/11/8,income,0\n')
    expect(new Set(first.map(({ id }) => id)).size).toBe(3)
    expect(reordered).toEqual([first[0], first[2], first[1]])
  })

  it('reports real line numbers after multiline notes and validates every row', async () => {
    await expect(parseCsvTransactions(`${csvTemplate}2026-11-08,支出,10,餐饮,"abc\ndef",是\n2026-02-30,收入,22,工资`)).rejects.toThrow(/第 4 行.*日期无效/)
    await expect(parseCsvTransactions(`${csvTemplate}2026-11-08,支出,10,餐饮,"未闭合`)).rejects.toThrow(/第 2 行.*引号未闭合/)
    await expect(parseCsvTransactions(`${csvTemplate}2026-11-08,支出,1.001,餐饮`)).rejects.toThrow(/第 2 行.*金额/)
    await expect(parseCsvTransactions(`${csvTemplate}2026-11-08,支出,10,餐饮,,未知`)).rejects.toThrow(/第 2 行.*是或否/)
    await expect(parseCsvTransactions(`date,type,amount,日期,category\n2026-11-08,expense,10,2026-11-08,餐饮`)).rejects.toThrow(/表头重复.*日期/)
    await expect(parseCsvTransactions(`date,type,amount\n2026-11-08,expense,10`)).rejects.toThrow(/表头缺少.*分类/)
  })
})
