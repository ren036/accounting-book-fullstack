import { lazy } from 'react'
import { useAppData } from '../context/AppDataContext'
import { useLedgerNavigation } from '../hooks/useLedgerNavigation'

const SettingsPage = lazy(async () => ({ default: (await import('../pages/SettingsPage')).SettingsPage }))

export function SettingsRoute() {
  const data = useAppData()
  const { open } = useLedgerNavigation()
  return <SettingsPage transactions={data.transactions} mutateLedger={data.mutateLedger} onOpenTransactions={() => open('/stats/search', { searchFilters: {} })} onOpenSavings={() => open('/funds?tab=savings')} />
}
