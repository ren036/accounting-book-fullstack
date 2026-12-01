// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppDataProvider, useAppData } from './AppDataContext'
import { ensureGeneralSavingsBucket, loadLedgerSnapshot, setPreference, type LedgerSnapshot } from '../lib/db'

vi.mock('../lib/db', () => ({
  ensureGeneralSavingsBucket: vi.fn(async () => {}),
  loadLedgerSnapshot: vi.fn(), setPreference: vi.fn().mockResolvedValue(undefined),
}))

const emptySnapshot: LedgerSnapshot = {
  transactions: [], budgets: [], categoryBudgets: [], billTemplates: [], savingsBuckets: [], savingsMovements: [],
  openingDisposableBalance: 0, savingsAmountsHidden: false, balanceCardBackground: null,
}
const latestSnapshot: LedgerSnapshot = {
  ...emptySnapshot,
  transactions: [{ id: 'new', type: 'expense', amount: 1, category: '餐饮', note: '', occurredAt: '2026-11-19', includeInBudget: true }],
  budgets: [{ month: '2026-11', amount: 20 }],
}

let value: ReturnType<typeof useAppData>
let root: Root
let container: HTMLDivElement
function Capture() { value = useAppData(); return <span>{value.startupError ?? value.transactions.length}</span> }
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  vi.mocked(loadLedgerSnapshot).mockReset().mockResolvedValue(emptySnapshot)
  vi.mocked(ensureGeneralSavingsBucket).mockClear()
  container = document.createElement('div'); document.body.append(container); root = createRoot(container)
})
afterEach(async () => { await act(async () => root.unmount()); container.remove() })

describe('startup failure recovery', () => {
  it('surfaces a read failure and can retry successfully', async () => {
    vi.mocked(loadLedgerSnapshot).mockRejectedValueOnce(new Error('无法打开数据库'))
    await act(async () => { root.render(<AppDataProvider><Capture /></AppDataProvider>) })
    expect(value.initialLoading).toBe(false)
    expect(value.startupError).toBe('无法打开数据库')
    await act(async () => { await value.retryStartup() })
    expect(value.startupError).toBeNull()
    expect(value.initialLoading).toBe(false)
  })

  it('acknowledges the write before refreshing and retries a failed refresh without rewriting the ledger', async () => {
    await act(async () => { root.render(<AppDataProvider><Capture /></AppDataProvider>) })
    const write = vi.fn(async () => {})
    const committed = vi.fn()
    vi.mocked(loadLedgerSnapshot).mockImplementationOnce(async () => {
      expect(committed).toHaveBeenCalledTimes(1)
      throw new Error('预算读取失败')
    })
    await act(async () => { await value.mutateLedger(write, committed) })
    expect(value.refreshError).toBe('预算读取失败')
    expect(value.transactions).toEqual([])
    expect(value.budgets).toEqual([])

    vi.mocked(loadLedgerSnapshot).mockResolvedValueOnce(latestSnapshot)
    await act(async () => { await value.refreshLedger() })
    expect(value.refreshError).toBeNull()
    expect(value.transactions).toEqual(latestSnapshot.transactions)
    expect(value.budgets).toEqual(latestSnapshot.budgets)
    expect(write).toHaveBeenCalledTimes(1)
    expect(ensureGeneralSavingsBucket).toHaveBeenCalledTimes(1)
  })

  it('propagates a failed write without acknowledging it or starting a refresh', async () => {
    await act(async () => { root.render(<AppDataProvider><Capture /></AppDataProvider>) })
    const committed = vi.fn()
    const write = vi.fn().mockRejectedValue(new Error('磁盘写入失败'))
    await act(async () => { await expect(value.mutateLedger(write, committed)).rejects.toThrow('磁盘写入失败') })
    expect(committed).not.toHaveBeenCalled()
    expect(loadLedgerSnapshot).toHaveBeenCalledTimes(1)
    expect(value.refreshError).toBeNull()
  })

  it('does not let an earlier refresh overwrite a newer snapshot', async () => {
    await act(async () => { root.render(<AppDataProvider><Capture /></AppDataProvider>) })
    let finishEarlier!: (snapshot: LedgerSnapshot) => void
    vi.mocked(loadLedgerSnapshot)
      .mockImplementationOnce(() => new Promise((resolve) => { finishEarlier = resolve }))
      .mockResolvedValueOnce(latestSnapshot)
    await act(async () => {
      const earlier = value.refreshLedger()
      await value.refreshLedger()
      finishEarlier(emptySnapshot)
      await earlier
    })
    expect(value.transactions).toEqual(latestSnapshot.transactions)
  })

  it('toggles the hidden amount preference in both directions', async () => {
    await act(async () => { root.render(<AppDataProvider><Capture /></AppDataProvider>) })
    vi.mocked(loadLedgerSnapshot).mockResolvedValueOnce({ ...emptySnapshot, savingsAmountsHidden: true })
    await act(async () => { await value.toggleSavingsAmountsHidden() })
    expect(value.savingsAmountsHidden).toBe(true)
    expect(setPreference).toHaveBeenLastCalledWith('savings-amounts-hidden', 'true')
    await act(async () => { await value.toggleSavingsAmountsHidden() })
    expect(value.savingsAmountsHidden).toBe(false)
    expect(setPreference).toHaveBeenLastCalledWith('savings-amounts-hidden', 'false')
  })
})
