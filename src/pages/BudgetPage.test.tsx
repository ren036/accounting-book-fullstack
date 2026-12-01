// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MantineProvider } from '@mantine/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BudgetPage } from './BudgetPage'
import { PageStateProvider, usePageState } from '../context/PageStateContext'
import { inheritPreviousBudget } from '../lib/db'
import type { MonthlyBudget } from '../domain/budget'

vi.mock('../lib/db', () => ({ inheritPreviousBudget: vi.fn().mockResolvedValue(undefined), saveBudget: vi.fn(), deleteBudget: vi.fn() }))
vi.mock('../ui/feedback', () => ({ showMessage: vi.fn(), confirmAction: vi.fn() }))
let root: Root
let container: HTMLDivElement
const mutateLedger = vi.fn(async (write: () => Promise<void>, onCommitted?: () => void) => {
  await write()
  onCommitted?.()
})
beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 20, 12))
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: vi.fn(() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) })
  container = document.createElement('div'); document.body.append(container); root = createRoot(container)
})
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.useRealTimers() })

async function render(budgets: MonthlyBudget[]) {
  await act(async () => { root.render(<MantineProvider env="test"><PageStateProvider><BudgetHarness budgets={budgets} /></PageStateProvider></MantineProvider>) })
}

function BudgetHarness({ budgets }: { budgets: MonthlyBudget[] }) {
  const [month, setMonth] = usePageState('budget-month', '2026-11')
  return <BudgetPage transactions={[]} budgets={budgets} categoryBudgets={[]} month={month} onMonthChange={setMonth} mutateLedger={mutateLedger} onOpenMonth={() => {}} onOpenCategory={() => {}} />
}
function inheritButton() { return [...container.querySelectorAll<HTMLButtonElement>('button')].find((button) => button.textContent === '沿用上月总预算') }

describe('budget inheritance UI', () => {
  it('inherits only on a click, refreshes the budget, and shows the current daily allowance', async () => {
    await render([{ month: '2026-10', amount: 300 }])
    expect(inheritPreviousBudget).not.toHaveBeenCalled()
    await act(async () => { inheritButton()!.click() })
    expect(inheritPreviousBudget).toHaveBeenCalledWith('2026-11')
    expect(mutateLedger).toHaveBeenCalledTimes(1)
    await render([{ month: '2026-10', amount: 300 }, { month: '2026-11', amount: 300 }])
    expect(inheritButton()).toBeUndefined()
    expect(container.textContent).toContain('剩余天数11 天')
    expect(container.textContent).toContain('每日可用27.27')
    expect(container.textContent).toContain('包含今天')
  })

  it('does not offer inheritance when an existing budget is already set', async () => {
    await render([{ month: '2026-10', amount: 300 }, { month: '2026-11', amount: 200 }])
    expect(inheritButton()).toBeUndefined()
    expect(container.querySelector<HTMLInputElement>('input[inputmode="decimal"]')!.value).toBe('200')
  })

  it('clears the budget editor when switching between two months with no budget', async () => {
    await render([])
    const amount = container.querySelector<HTMLInputElement>('input[inputmode="decimal"]')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(amount, '500')
      amount.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(amount.value).toBe('500')
    const month = container.querySelector<HTMLInputElement>('input[type="month"]')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(month, '2026-12')
      month.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(amount.value).toBe('')
    expect(inheritButton()).toBeUndefined()
    expect(container.textContent).toContain('上月未设置总预算')
  })
})
