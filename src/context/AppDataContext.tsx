import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { setPreference, type LedgerSnapshot } from '../lib/db'
import { calibrateDisposableBalance, ensureGeneralSavingsBucket, loadLedgerSnapshot } from '../lib/ledgerStore'
import { cloudMode } from '../lib/storageMode'

export type LedgerMutation = (write: () => Promise<void>, onCommitted?: () => void) => Promise<void>

type AppDataContextValue = LedgerSnapshot & {
  initialLoading: boolean
  startupError: string | null
  refreshError: string | null
  retryStartup: () => Promise<void>
  refreshLedger: () => Promise<void>
  mutateLedger: LedgerMutation
  toggleSavingsAmountsHidden: () => Promise<void>
  calibrateBalance: (value: number) => Promise<void>
  handleBalanceCardBackgroundChange: (value: string | null) => Promise<void>
}

const AppDataContext = createContext<AppDataContextValue | null>(null)

const emptyLedger: LedgerSnapshot = {
  transactions: [], budgets: [], categoryBudgets: [], billTemplates: [], savingsBuckets: [], savingsMovements: [],
  openingDisposableBalance: 0, savingsAmountsHidden: false, balanceCardBackground: null,
}

export function AppDataProvider({ children }: { children: ReactNode }) {
  const [ledger, setLedger] = useState(emptyLedger)
  const [initialLoading, setInitialLoading] = useState(true)
  const [startupError, setStartupError] = useState<string | null>(null)
  const [refreshError, setRefreshError] = useState<string | null>(null)
  const starting = useRef(false)
  const readVersion = useRef(0)

  const readLedger = useCallback(async (startup: boolean) => {
    const version = ++readVersion.current
    try {
      const next = await loadLedgerSnapshot()
      if (version === readVersion.current) {
        setLedger(next)
        setRefreshError(null)
      }
    } catch (error) {
      if (version !== readVersion.current) return
      const message = error instanceof Error ? error.message : cloudMode ? '无法读取云端数据' : '无法读取本机数据'
      if (startup) setStartupError(message)
      else setRefreshError(message)
    }
  }, [])

  const retryStartup = useCallback(async () => {
    if (starting.current) return
    starting.current = true
    setInitialLoading(true)
    setStartupError(null)
    try {
      await ensureGeneralSavingsBucket()
      await readLedger(true)
    } catch (error) {
      setStartupError(error instanceof Error ? error.message : cloudMode ? '无法读取云端数据' : '无法读取本机数据')
    } finally {
      starting.current = false
      setInitialLoading(false)
    }
  }, [readLedger])

  async function refreshLedger() {
    await readLedger(false)
  }

  const mutateLedger: LedgerMutation = async (write, onCommitted) => {
    await write()
    onCommitted?.()
    await refreshLedger()
  }

  async function toggleSavingsAmountsHidden() {
    const hidden = !ledger.savingsAmountsHidden
    await mutateLedger(() => setPreference('savings-amounts-hidden', String(hidden)), () => {
      setLedger((previous) => ({ ...previous, savingsAmountsHidden: hidden }))
    })
  }

  async function calibrateBalance(value: number) {
    await mutateLedger(() => calibrateDisposableBalance(value))
  }

  async function handleBalanceCardBackgroundChange(value: string | null) {
    await mutateLedger(() => setPreference('balance-card-background', value), () => {
      setLedger((previous) => ({ ...previous, balanceCardBackground: value }))
    })
  }

  useEffect(() => {
    void retryStartup()
  }, [retryStartup])

  return <AppDataContext.Provider value={{
    ...ledger, initialLoading, startupError, refreshError, retryStartup, refreshLedger, mutateLedger,
    toggleSavingsAmountsHidden, calibrateBalance, handleBalanceCardBackgroundChange,
  }}>{children}</AppDataContext.Provider>
}

export function useAppData() {
  const value = useContext(AppDataContext)
  if (!value) throw new Error('useAppData must be used inside AppDataProvider')
  return value
}
