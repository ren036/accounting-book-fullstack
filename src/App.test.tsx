// @vitest-environment jsdom
import { createHash } from 'node:crypto'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MantineProvider } from '@mantine/core'
import { ModalsProvider } from '@mantine/modals'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from './App'
import type { CategoryBudget, MonthlyBudget } from './domain/budget'
import type { Transaction } from './domain/transaction'
import type { BillTemplate } from './domain/templates'
import { createGeneralSavingsBucket, type SavingsBucket } from './domain/savings'
import { serializeBackup } from './lib/backup'
import { confirmBillReminder, deleteCategoryBudget, getBackupStatus, importBackupData, importNewTransactions, saveBillTemplate, saveCategoryBudget, saveSavingsBucket, saveSavingsMovement, saveTransaction } from './lib/db'

const initialTransactions: Transaction[] = [
  { id: 'meal', type: 'expense', amount: 25, category: '餐饮', note: '日常午餐', occurredAt: '2026-11-10', includeInBudget: true },
  { id: 'trip', type: 'expense', amount: 200, category: '旅行', note: '本月酒店', occurredAt: '2026-11-11', includeInBudget: false },
  { id: ' 旧账单/..%2F? ', type: 'expense', amount: 300, category: '旅行', note: '上月酒店', occurredAt: '2026-10-11', includeInBudget: false },
  { id: 'salary', type: 'income', amount: 1000, category: '工资', note: '本月薪资', occurredAt: '2026-11-12', includeInBudget: false },
]
let transactions: Transaction[]
const refreshLedger = vi.fn(async () => {})
const mutateLedger = vi.fn(async (write: () => Promise<void>, onCommitted?: () => void) => {
  await write()
  onCommitted?.()
  await refreshLedger()
})
const budgets: MonthlyBudget[] = []
const categoryBudgets: CategoryBudget[] = []
const billTemplates: BillTemplate[] = []
const savingsBuckets: SavingsBucket[] = []
const calibrateBalance = vi.fn(async (_value: number) => {})
let refreshError: string | null = null

vi.mock('./context/AppDataContext', () => ({
  AppDataProvider: ({ children }: { children: React.ReactNode }) => children,
  useAppData: () => ({ transactions, budgets, categoryBudgets, billTemplates, savingsBuckets, savingsMovements: [], openingDisposableBalance: 0, mutateLedger, refreshLedger, refreshError, calibrateBalance }),
}))
vi.mock('./components/PwaUpdatePrompt', () => ({ PwaUpdatePrompt: () => null }))
vi.mock('./lib/db', async (importOriginal) => ({
  ...await importOriginal<typeof import('./lib/db')>(),
  saveTransaction: vi.fn().mockResolvedValue(undefined),
  saveBillTemplate: vi.fn(async () => {}),
  saveCategoryBudget: vi.fn(async () => {}),
  deleteCategoryBudget: vi.fn(async () => {}),
  confirmBillReminder: vi.fn(async () => {}),
  saveSavingsBucket: vi.fn(async () => {}),
  saveSavingsMovement: vi.fn(async () => {}),
  importBackupData: vi.fn().mockResolvedValue(undefined),
  importNewTransactions: vi.fn(),
  getBackupStatus: vi.fn(),
}))

let root: Root
let container: HTMLDivElement

beforeEach(async () => {
  transactions = [...initialTransactions]
  budgets.length = 0
  categoryBudgets.length = 0
  billTemplates.length = 0
  savingsBuckets.length = 0
  refreshError = null
  vi.clearAllMocks()
  vi.mocked(getBackupStatus).mockResolvedValue({ lastExportAt: null, changes: 0 })
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 20, 12))
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  Object.defineProperty(document, 'fonts', { configurable: true, value: new EventTarget() })
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 320, 192))
  window.history.replaceState(null, '', '/')
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  await Promise.all([import('./pages/StatsPage'), import('./pages/MonthTransactionsPage'), import('./pages/TransactionSearchPage'), import('./pages/SettingsPage'), import('./pages/BillTemplatesPage')])
  await act(async () => root.render(<MantineProvider env="test"><ModalsProvider><App /></ModalsProvider></MantineProvider>))
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function openButton(text: string) {
  const label = [...container.querySelectorAll('button p')].find((item) => item.textContent === text)!
  const button = label.closest('button')!
  await act(async () => button.click())
}

async function selectOption(text: string) {
  const label = [...container.querySelectorAll('label')].find((item) => item.textContent === text)!
  await act(async () => label.click())
}

function action(label: string) {
  const button = [...document.body.querySelectorAll('button')].find((item) => (item.getAttribute('aria-label') ?? item.textContent) === label)
  expect(button, `找不到按钮「${label}」`).toBeDefined()
  return button!
}

async function clickAction(label: string) {
  await act(async () => action(label).click())
}

async function popAfterClick(label: string) {
  await act(async () => {
    const popped = new Promise<void>((resolve) => window.addEventListener('popstate', () => resolve(), { once: true }))
    action(label).click()
    await popped
  })
}

async function setInput(selector: string, value: string, scope: ParentNode = container) {
  const input = scope.querySelector<HTMLInputElement>(selector)!
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

async function chooseImportFile(file: File) {
  const input = container.querySelector<HTMLInputElement>('input[type="file"]')!
  await act(async () => {
    Object.defineProperty(input, 'files', { configurable: true, value: [file] })
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

describe('bill templates and reminder confirmation', () => {
  it('creates a recurring template and opens the prefilled bill for explicit confirmation', async () => {
    vi.mocked(saveBillTemplate).mockImplementationOnce(async (template) => {
      billTemplates.push({ ...template, lastHandledDate: null })
    })
    vi.mocked(confirmBillReminder).mockImplementationOnce(async (_id, date) => {
      billTemplates[0] = { ...billTemplates[0], lastHandledDate: date }
    })
    await clickAction('账单模板')
    await clickAction('新建')
    const drawer = document.querySelector('[role="dialog"]')!
    await setInput('input[placeholder="例如：房租"]', '房租', drawer)
    await setInput('input[type="number"]', '1200', drawer)
    await act(async () => {
      const frequency = [...drawer.querySelectorAll('select')].find((select) => [...select.options].some(({ value }) => value === 'monthly'))!
      frequency.value = 'monthly'
      frequency.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await clickAction('保存模板')
    expect(saveBillTemplate).toHaveBeenCalledWith(expect.objectContaining({ name: '房租', reminder: { frequency: 'monthly', startDate: '2026-11-20', paused: false } }), 'create')
    expect(saveTransaction).not.toHaveBeenCalled()

    await clickAction('确认记账')
    expect(container.textContent).toContain('房租 · 2026-11-20 这期')
    expect(container.querySelector('output')?.textContent).toBe('1200')
    expect(container.querySelector('input[type="date"]')).toHaveProperty('value', '2026-11-20')
    expect(confirmBillReminder).not.toHaveBeenCalled()
    await popAfterClick('保存')
    expect(confirmBillReminder).toHaveBeenCalledWith(billTemplates[0].id, '2026-11-20', expect.objectContaining({ amount: 1200 }))
    expect(container.textContent).toContain('下次提醒 2026-12-20')
  })

  it('uses a regular template while keeping the selected date and saving a regular bill', async () => {
    billTemplates.push({ id: 'salary-template', name: '工资', type: 'income', amount: 1200.5, category: '工资', note: '每月薪资', includeInBudget: false, reminder: null, lastHandledDate: null })
    await openButton('记账')
    await setInput('input[type="date"]', '2026-11-18')
    const chooser = container.querySelector<HTMLInputElement>('[aria-label="套用账单模板"]')!
    await act(async () => chooser.click())
    const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((item) => item.textContent === '工资 · 收入 1200.50')!
    await act(async () => option.click())
    expect(container.querySelector('output')?.textContent).toBe('1200.5')
    expect(container.querySelector('textarea')).toHaveProperty('value', '每月薪资')
    expect(container.querySelector('input[type="date"]')).toHaveProperty('value', '2026-11-18')
    await popAfterClick('保存')
    expect(saveTransaction).toHaveBeenCalledWith(expect.objectContaining({ type: 'income', amount: 1200.5, category: '工资', note: '每月薪资' }))
    expect(confirmBillReminder).not.toHaveBeenCalled()
  })

  it('shows a newly due reminder when the homepage regains focus', async () => {
    billTemplates.push({ id: 'later', name: '订阅', type: 'expense', amount: 15, category: '通讯', note: '', includeInBudget: true, reminder: { frequency: 'monthly', startDate: '2026-11-21', paused: false }, lastHandledDate: null })
    expect(action('账单模板')).toBeDefined()
    await act(async () => {
      vi.setSystemTime(new Date(2026, 10, 21, 12))
      window.dispatchEvent(new Event('focus'))
    })
    expect(action('账单模板 · 1 项待确认')).toBeDefined()
  })
})

describe('ledger updates', () => {
  it('offers a read-only retry if refreshing the saved ledger failed', async () => {
    refreshError = '读取失败'
    await act(async () => root.render(<MantineProvider env="test"><App /></MantineProvider>))
    expect(container.textContent).toContain('更改已保存，账本刷新失败')
    await clickAction('重试刷新')
    expect(refreshLedger).toHaveBeenCalledTimes(1)
    expect(mutateLedger).not.toHaveBeenCalled()
    expect(saveTransaction).not.toHaveBeenCalled()
  })

  it('opens and saves each savings form independently', async () => {
    const general = createGeneralSavingsBucket()
    savingsBuckets.push(general)
    await openButton('资金')

    await clickAction('创建专项资金')
    const goalForm = document.querySelector('[role="dialog"]')!
    await setInput('input[placeholder="例如：买电脑"]', '旅行', goalForm)
    await setInput('input[type="number"]', '50.25', goalForm)
    await clickAction('创建')
    expect(saveSavingsBucket).toHaveBeenCalledWith(expect.objectContaining({ name: '旅行', targetAmount: 50.25, status: 'active' }))
    expect(document.querySelector('[role="dialog"]')).toBeNull()

    await clickAction('存入')
    const movementForm = document.querySelector('[role="dialog"]')!
    await setInput('input[type="number"]', '4.25', movementForm)
    await clickAction('保存')
    expect(saveSavingsMovement).toHaveBeenCalledWith(expect.objectContaining({ bucketId: general.id, type: 'deposit', amount: 4.25 }))

    await openButton('当前可支配')
    const balanceForm = document.querySelector('[role="dialog"]')!
    await setInput('input[type="number"]', '450.27', balanceForm)
    await clickAction('确认校准')
    expect(calibrateBalance).toHaveBeenCalledWith(450.27)
  })
})

describe('daily expense scope', () => {
  it('shows both amounts on the dashboard without changing the actual balance or hiding transactions', () => {
    const cover = container.querySelector('.ledger-surface')!
    expect(cover.textContent).toContain('日常消费 25.00')
    expect(cover.textContent).toContain('总支出 225.00')
    expect(cover.textContent).toContain('475.00')
    expect(container.querySelector('.page-layout__content')!.textContent).toContain('本月酒店')
  })

  it('carries the scope between statistics and month details and keeps income available', async () => {
    await openButton('统计')
    expect(container.textContent).toContain('总收入1000.00日常消费25.00')
    expect(action('10月实际结余 -300.00')).toBeDefined()
    await openButton('11月')
    expect(container.textContent).toContain('收入1000.00日常消费25.00')
    expect(container.textContent).toContain('日常消费分类')
    expect(container.textContent).toContain('日常午餐')
    expect(container.textContent).not.toContain('旅行')
    expect(container.textContent).not.toContain('本月酒店')

    await selectOption('收入')
    expect(container.textContent).toContain('本月薪资')
    await selectOption('支出')
    await selectOption('全部支出')
    expect(container.textContent).toContain('收入1000.00总支出225.00实际结余775.00')
    expect(container.textContent).toContain('旅行')
    expect(container.textContent).toContain('本月酒店')

    await openButton('统计')
    expect(container.textContent).toContain('总收入1000.00总支出525.00')
  })
})

describe('monthly surplus', () => {
  it('opens last month from the homepage with its full expenses, including non-daily transactions', async () => {
    await clickAction('查看上月结余 -300.00')
    expect(window.location.pathname).toBe('/stats/month/2026-10')
    expect(container.textContent).toContain('收入0.00总支出300.00实际结余-300.00')
    expect(container.textContent).toContain('上月酒店')

    await selectOption('日常消费')
    expect(container.textContent).toContain('日常消费0.00日常结余0.00实际结余-300.00')
    expect(container.textContent).not.toContain('上月酒店')
  })

  it('lists actual surplus for all elapsed months, including months without bills', async () => {
    await openButton('统计')
    expect(action('11月全部支出 225.00')).toBeDefined()
    expect(action('11月实际结余 775.00')).toBeDefined()
    expect(action('9月实际结余 0.00')).toBeDefined()
    expect(action('1月实际结余 0.00')).toBeDefined()
    expect(container.querySelector('article[aria-label="2026年12月概览"]')).toBeNull()

    await selectOption('全部支出')
    expect(action('11月全部支出 225.00')).toBeDefined()
    expect(action('11月实际结余 775.00')).toBeDefined()
  })

  it('uses December of the previous year when opened in January', async () => {
    vi.setSystemTime(new Date(2027, 0, 10, 12))
    await act(async () => root.render(<MantineProvider env="test"><App /></MantineProvider>))
    await clickAction('查看上月结余 0.00')
    expect(window.location.pathname).toBe('/stats/month/2026-12')
    expect(container.textContent).toContain('收入0.00总支出0.00实际结余0.00')
  })
})

describe('monthly overview', () => {
  it('shows the overview first with budget status calculated only from daily expenses', async () => {
    budgets.push({ month: '2026-11', amount: 30 }, { month: '2026-12', amount: 200 })
    await openButton('统计')
    const overview = container.querySelector('article[aria-label="2026年11月概览"]')!
    const charts = container.querySelector<HTMLElement>('section[aria-label="年度图表"]')!
    expect(overview.compareDocumentPosition(charts) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(action('11月收入 1000.00')).toBeDefined()
    expect(action('11月全部支出 225.00')).toBeDefined()
    expect(action('11月实际结余 775.00')).toBeDefined()
    expect(action('11月预算剩余 5.00')).toBeDefined()
    expect(action('10月预算剩余 未设置')).toBeDefined()
    expect(action('12月预算剩余 200.00')).toBeDefined()

    const scrollIntoView = vi.fn()
    Object.defineProperty(charts, 'scrollIntoView', { value: scrollIntoView })
    await clickAction('年度图表')
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start' })
    expect(document.activeElement).toBe(charts)
  })

  it('opens the corresponding income, full expenses and budget from each overview amount', async () => {
    budgets.push({ month: '2026-11', amount: 20 })
    await openButton('统计')

    await clickAction('11月收入 1000.00')
    expect(container.textContent).toContain('本月薪资')
    await popAfterClick('返回')
    await clickAction('11月全部支出 225.00')
    expect(container.textContent).toContain('本月酒店')
    await popAfterClick('返回')
    await clickAction('11月实际结余 775.00')
    expect(container.textContent).toContain('总支出225.00实际结余775.00')
    await popAfterClick('返回')
    await clickAction('11月预算超出 5.00')
    expect(container.querySelector('input[type="month"]')).toHaveProperty('value', '2026-11')
    expect(container.textContent).toContain('已超出5.00')
  })

  it('links to a month with a category budget and no bills or total budget', async () => {
    categoryBudgets.push(
      { month: '2026-11', category: '餐饮', amount: 80 },
      { month: '2026-12', category: '交通', amount: 120 },
      { month: '2027-02', category: '历史分类', amount: 100 },
    )
    await openButton('统计')
    await openButton('首页')
    expect(container.textContent).toContain('已设置 1 项分类预算')
    await openButton('统计')
    await clickAction('12月分类预算 1 项')
    expect(container.querySelector('input[type="month"]')).toHaveProperty('value', '2026-12')
    expect(container.textContent).toContain('尚未设置总预算')
    expect(container.querySelector('[aria-label="交通分类预算"]')?.textContent).toContain('已用0.00额度120.00剩余120.00')
    await setInput('input[type="month"]', '2027-02')
    await clickAction('查看历史分类日常支出')
    expect(container.textContent).toContain('2027-02-01 至 2027-02-28')
    await clickAction('筛选 (5)')
    const selects = document.querySelector('[role="dialog"]')!.querySelectorAll('select')
    expect(selects[0].value).toBe('2027')
    expect(selects[2].value).toBe('历史分类')
  })
})

describe('category budgets', () => {
  it('creates, edits, opens matching bills and clears a category budget', async () => {
    vi.mocked(saveCategoryBudget).mockImplementationOnce(async (budget) => { categoryBudgets.push(budget) })
    vi.mocked(saveCategoryBudget).mockImplementationOnce(async (budget) => { categoryBudgets[0] = budget })
    vi.mocked(deleteCategoryBudget).mockImplementationOnce(async () => { categoryBudgets.length = 0 })
    await openButton('资金')
    await selectOption('预算')
    await clickAction('新增分类预算')
    await setInput('input[inputmode="decimal"]', '30', document.querySelector('[role="dialog"]')!)
    await clickAction('保存分类预算')
    expect(saveCategoryBudget).toHaveBeenLastCalledWith({ month: '2026-11', category: '餐饮', amount: 30 }, 'create')
    expect(container.querySelector('[aria-label="餐饮分类预算"]')?.textContent).toContain('已用25.00额度30.00剩余5.00')

    await clickAction('编辑餐饮预算')
    await setInput('input[inputmode="decimal"]', '20', document.querySelector('[role="dialog"]')!)
    await clickAction('保存分类预算')
    expect(saveCategoryBudget).toHaveBeenLastCalledWith({ month: '2026-11', category: '餐饮', amount: 20 }, 'edit')
    expect(container.querySelector('[aria-label="餐饮分类预算"]')?.textContent).toContain('已用25.00额度20.00已超出5.00')

    await clickAction('查看餐饮日常支出')
    expect(container.textContent).toContain('2026年 · 支出 · 支出仅含日常消费 · 餐饮 · 2026-11-01 至 2026-11-30')
    expect(container.textContent).toContain('找到 1 笔')
    expect(container.textContent).toContain('日常午餐')
    await popAfterClick('返回')
    expect(container.querySelector('input[type="month"]')).toHaveProperty('value', '2026-11')
    await clickAction('清除餐饮预算')
    await clickAction('清除预算')
    expect(deleteCategoryBudget).toHaveBeenCalledWith('2026-11', '餐饮')
    expect(container.querySelector('[aria-label="餐饮分类预算"]')).toBeNull()
  })
})

describe('linked ledger workflows', () => {
  it('opens and edits an imported ID containing characters reserved in URLs without changing its identity', async () => {
    await clickAction('查看上月结余 -300.00')
    await act(async () => container.querySelector<HTMLButtonElement>('.transaction-row')!.click())
    expect(container.textContent).toContain('上月酒店')
    await clickAction('编辑')
    await popAfterClick('保存')
    expect(saveTransaction).toHaveBeenCalledWith(expect.objectContaining({ id: ' 旧账单/..%2F? ' }))
    expect(container.textContent).toContain('账单详情')
  })

  it('opens each dashboard spending total with its own scope and transfers the month search', async () => {
    await clickAction('查看本月总支出 225.00')
    expect(container.textContent).toContain('本月酒店')
    await popAfterClick('返回')
    await clickAction('查看本月日常消费 25.00')
    expect(container.textContent).not.toContain('本月酒店')
    await clickAction('搜索')
    await setInput('input[type="search"]', '午餐')
    await clickAction('筛选本月')
    expect(container.querySelector('input[type="search"]')).toHaveProperty('value', '午餐')
    expect(container.textContent).toContain('2026-11-01 至 2026-11-30')
    expect(container.textContent).toContain('找到 1 笔')
    await popAfterClick('返回')
    expect(container.querySelector('input[type="search"]')).toHaveProperty('value', '午餐')
  })

  it('opens chart categories as searches and returns through the edited detail with filters intact', async () => {
    await openButton('统计')
    await clickAction('查看餐饮账单')
    expect(container.textContent).toContain('2026年 · 支出 · 支出仅含日常消费 · 餐饮')
    await setInput('input[type="search"]', '午餐')
    await act(async () => container.querySelector<HTMLButtonElement>('.transaction-row')!.click())
    expect(container.querySelector('[aria-current="page"]')?.textContent).toBe('统计')
    await clickAction('编辑')
    await popAfterClick('保存')
    expect(saveTransaction).toHaveBeenCalledWith(expect.objectContaining({ id: 'meal', note: '日常午餐' }))
    expect(refreshLedger).toHaveBeenCalledTimes(1)
    expect(container.textContent).toContain('账单详情')
    await popAfterClick('返回')
    expect(container.querySelector('input[type="search"]')).toHaveProperty('value', '午餐')
    expect(container.textContent).toContain('找到 1 笔')
    await popAfterClick('返回')
    expect(container.textContent).toContain('统计分析')
  })

  it('keeps the budget month and tab on return and always opens the daily spending view from budget', async () => {
    await openButton('统计')
    await selectOption('全部支出')
    await openButton('资金')
    await selectOption('预算')
    await setInput('input[type="month"]', '2026-10')
    await clickAction('查看 2026年10月日常支出')
    expect(container.textContent).toContain('这个月还没有日常消费')
    await clickAction('设置预算')
    expect(container.querySelector('input[type="month"]')).toHaveProperty('value', '2026-10')
    await popAfterClick('返回')
    await popAfterClick('返回')
    expect(container.querySelector('input[type="month"]')).toHaveProperty('value', '2026-10')
    await openButton('首页')
    await openButton('资金')
    expect(container.querySelector('input[type="month"]')).toHaveProperty('value', '2026-10')
  })

  it('starts an income entry in the selected historical month and returns to that month', async () => {
    await openButton('统计')
    await openButton('10月')
    await selectOption('收入')
    await clickAction('记一笔')
    expect(container.querySelector('input[type="date"]')).toHaveProperty('value', '2026-10-31')
    expect(container.querySelector('input[type="radio"]:checked')).toHaveProperty('value', 'income')
    await popAfterClick('取消')
    expect(window.location.pathname).toBe('/stats/month/2026-10')
    expect(container.textContent).toContain('收入分类')
  })

  it('links the imported data to an unfiltered ledger and savings and keeps the result on return', async () => {
    await openButton('设置')
    const backup = { transactions, savingsBuckets: [createGeneralSavingsBucket()], savingsMovements: [], openingDisposableBalance: 0 }
    const file = new File([], 'backup.json', { type: 'application/json' })
    Object.defineProperty(file, 'text', { value: async () => serializeBackup(backup) })
    await chooseImportFile(file)
    await clickAction('预览导入')
    await clickAction('确认合并')
    expect(importBackupData).toHaveBeenCalledWith(backup, 'merge')
    expect(refreshLedger).toHaveBeenCalledTimes(1)
    await clickAction('查看账单')
    expect(container.textContent).toContain('找到 4 笔')
    await popAfterClick('返回')
    await clickAction('查看储蓄')
    expect(container.textContent).toContain('储蓄总额')
    await popAfterClick('返回')
    expect(container.textContent).toContain('已合并账单与储蓄')
  })
})

describe('CSV bill import', () => {
  function csvFile(contents: string) {
    const file = new File([], '账单.CSV', { type: 'text/csv' })
    Object.defineProperty(file, 'arrayBuffer', { value: async () => new TextEncoder().encode(contents).buffer })
    return file
  }

  it('validates and previews the batch before writing and skips it on reimport', async () => {
    vi.stubGlobal('crypto', {
      subtle: { digest: async (_algorithm: string, bytes: Uint8Array) => createHash('sha256').update(bytes).digest() },
    })
    vi.mocked(importNewTransactions).mockImplementationOnce(async (rows) => {
      transactions = [...transactions, ...rows]
      return { added: rows.length, skipped: 0 }
    })
    await openButton('设置')
    const header = '日期,类型,金额,分类,备注,计入日常支出\n'
    await chooseImportFile(csvFile(`${header}2026-11-31,支出,15,餐饮,午饭,是`))
    await clickAction('预览导入')
    expect(container.textContent).toContain('CSV 第 2 行：日期无效')
    expect(importNewTransactions).not.toHaveBeenCalled()

    const file = csvFile(`${header}2026-11-17,支出,15,交通,长途车票,否\n2026-11-18,收入,250,兼职,活动工资,`)
    await chooseImportFile(file)
    await clickAction('预览导入')
    const dialog = document.querySelector('[role="dialog"]')!
    expect(dialog.textContent).toContain('待新增 2 笔')
    expect(dialog.textContent).toContain('收入合计250.00支出合计15.00')
    expect(dialog.textContent).toContain('非日常支出')
    expect(importNewTransactions).not.toHaveBeenCalled()
    await clickAction('确认导入 CSV')
    expect(importNewTransactions).toHaveBeenCalledWith([
      expect.objectContaining({ category: '交通', amount: 15, includeInBudget: false }),
      expect.objectContaining({ category: '兼职', amount: 250, type: 'income' }),
    ])
    expect(container.textContent).toContain('CSV 导入完成，新增 2 笔')
    await clickAction('查看账单')
    expect(container.textContent).toContain('长途车票')
    expect(container.textContent).toContain('活动工资')
    await popAfterClick('返回')
    await chooseImportFile(file)
    await clickAction('预览导入')
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('待新增 0 笔 · 已导入 2 笔')
    expect(action('确认导入 CSV').disabled).toBe(true)
    expect(importNewTransactions).toHaveBeenCalledTimes(1)
    expect(importBackupData).not.toHaveBeenCalled()
  })
})
