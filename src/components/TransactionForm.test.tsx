// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MantineProvider } from '@mantine/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TransactionEditorPage } from '../pages/TransactionEditorPage'

vi.mock('../ui/feedback', () => ({ showMessage: vi.fn() }))

let root: Root
let container: HTMLDivElement
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  Object.defineProperty(document, 'fonts', { configurable: true, value: new EventTarget() })
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })) })
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})
afterEach(async () => { await act(async () => root.unmount()); container.remove() })

async function renderForm(onSubmit: () => Promise<void>) {
  await act(async () => { root.render(<MantineProvider><TransactionEditorPage title="记一笔" formId="test-form" viewportHeight={800} onCancel={() => {}} onSubmit={onSubmit} /></MantineProvider>) })
  await act(async () => { container.querySelector<HTMLButtonElement>('[aria-label="输入 1"]')!.click() })
}

function submit() { container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) }

describe('transaction submission', () => {
  it('blocks consecutive submits while saving and shows loading feedback', async () => {
    let finish!: () => void
    const onSubmit = vi.fn(() => new Promise<void>((resolve) => { finish = resolve }))
    await renderForm(onSubmit)
    await act(async () => { submit(); submit() })
    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(container.textContent).toContain('保存中')
    expect(container.querySelector<HTMLButtonElement>('[aria-label="保存"]')!.disabled).toBe(true)
    await act(async () => { finish() })
    expect(container.querySelector('output')!.textContent).toBe('0')
  })

  it('retains the amount and unlocks retry after a failed write', async () => {
    const onSubmit = vi.fn().mockRejectedValueOnce(new Error('磁盘已满')).mockResolvedValue(undefined)
    await renderForm(onSubmit)
    await act(async () => { submit() })
    expect(container.querySelector('output')!.textContent).toBe('1')
    await act(async () => { submit() })
    expect(onSubmit).toHaveBeenCalledTimes(2)
    expect(container.querySelector('output')!.textContent).toBe('0')
  })

  it('can save and continue with a cleared amount while keeping the selected category', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    await renderForm(onSubmit)
    const switches = container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')
    await act(async () => { switches[switches.length - 1].click() })
    await act(async () => { submit() })
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ category: '餐饮', amount: 1 }), true)
    expect(container.querySelector('output')!.textContent).toBe('0')
    expect(container.querySelector('[role="radio"][aria-checked="true"]')!.textContent).toContain('餐饮')
  })

  it.each(['2099-03-07 14:22:00', '2025-03-07'])('keeps an imported category, expense scope and date %s when switching types and saving', async (occurredAt) => {
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    const transaction = { id: 'imported', type: 'expense' as const, amount: 10, category: '旧版分类', note: '', occurredAt, includeInBudget: false }
    await act(async () => root.render(<MantineProvider><TransactionEditorPage title="编辑账单" formId="test-form" viewportHeight={800} initialTransaction={transaction} onCancel={() => {}} onSubmit={onSubmit} /></MantineProvider>))
    await act(async () => container.querySelector<HTMLInputElement>('input[value="income"]')!.click())
    await act(async () => container.querySelector<HTMLInputElement>('input[value="expense"]')!.click())
    expect(container.querySelector('[role="radio"][aria-checked="true"]')?.textContent).toBe('旧版分类')
    await act(async () => submit())
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ category: '旧版分类', occurredAt: transaction.occurredAt, includeInBudget: false }), false)
  })
})
