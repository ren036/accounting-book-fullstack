// @vitest-environment jsdom
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MantineProvider } from '@mantine/core'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TransactionSearchPage } from './TransactionSearchPage'
import { PageStateProvider, usePageState } from '../context/PageStateContext'
import { defaultSearchFilters } from '../domain/transactionSearch'
import type { Transaction } from '../domain/transaction'

const transactions: Transaction[] = [
  { id: 'old', type: 'expense', amount: 20, category: '餐饮', note: '早餐', occurredAt: '2025-12-31', includeInBudget: true },
  { id: 'new', type: 'expense', amount: 30, category: '旧分类', note: '午餐', occurredAt: '2026-01-01', includeInBudget: true },
  { id: 'salary', type: 'income', amount: 1000, category: '工资', note: '', occurredAt: '2026-01-03', includeInBudget: false },
]
let root: Root
let container: HTMLDivElement
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: vi.fn(() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) })
  container = document.createElement('div'); document.body.append(container); root = createRoot(container)
})
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals() })

function Harness() {
  const [query, setQuery] = usePageState('query', '')
  const [filters, setFilters] = usePageState('filters', defaultSearchFilters)
  const [detail, setDetail] = useState(false)
  return detail ? <button onClick={() => setDetail(false)}>返回列表</button> : <TransactionSearchPage transactions={transactions} query={query} filters={filters} onQueryChange={setQuery} onFiltersChange={setFilters} onOpen={() => setDetail(true)} onBack={() => {}} />
}
async function render() {
  await act(async () => { root.render(<MantineProvider env="test"><MemoryRouter><PageStateProvider><Harness /></PageStateProvider></MemoryRouter></MantineProvider>) })
}
function button(text: string) { return [...document.querySelectorAll<HTMLButtonElement>('button')].find((button) => button.textContent === text)! }
function field(label: string) {
  const node = [...document.querySelectorAll('label')].find((node) => node.textContent === label)!
  return document.getElementById(node.htmlFor)! as HTMLInputElement | HTMLSelectElement
}
async function change(node: HTMLInputElement | HTMLSelectElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(node instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype, 'value')!.set!.call(node, value)
    node.dispatchEvent(new Event(node instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }))
  })
}

describe('search filter panel', () => {
  it('shows all years, combined totals and year-qualified daily groups', async () => {
    await render()
    expect(container.textContent).toContain('找到 3 笔')
    expect(container.textContent).toContain('2025年12月31日')
    expect(container.querySelector('[aria-label="筛选结果合计"]')!.textContent).toContain('收入合计1000.00支出合计50.00收支结余950.00')
  })

  it('applies a historical category, keeps it after opening a detail, and can clear filters', async () => {
    await render()
    await act(async () => { button('筛选').click() })
    await change(field('分类'), '旧分类')
    await act(async () => { button('应用筛选').click() })
    expect(container.textContent).toContain('找到 1 笔')
    expect(container.textContent).toContain('支出合计30.00')
    await act(async () => { container.querySelector<HTMLButtonElement>('.transaction-row')!.click() })
    await act(async () => { button('返回列表').click() })
    expect(container.textContent).toContain('找到 1 笔')
    expect(container.textContent).toContain('旧分类')
    await act(async () => { button('清除筛选').click() })
    expect(container.textContent).toContain('找到 3 笔')
  })

  it('rejects reversed amounts and leaves the applied results unchanged until confirmed', async () => {
    await render()
    await act(async () => { button('筛选').click() })
    await change(field('最低金额'), '50')
    await change(field('最高金额'), '20')
    expect(button('应用筛选').disabled).toBe(true)
    expect(document.body.textContent).toContain('最低金额不能大于最高金额')
    expect(container.textContent).toContain('找到 3 笔')
    await act(async () => { button('重置筛选').click() })
    expect(button('应用筛选').disabled).toBe(false)
  })
})
