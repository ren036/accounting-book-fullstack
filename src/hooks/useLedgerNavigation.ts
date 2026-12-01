import { useLocation, useNavigate } from 'react-router-dom'
import type { PageKey } from '../components/BottomNav'
import type { TransactionSearchFilters } from '../domain/transactionSearch'

type SearchPreset = {
  searchFilters?: Partial<TransactionSearchFilters>
  searchQueryKey?: string
}

export function useLedgerNavigation() {
  const location = useLocation()
  const navigate = useNavigate()
  const state = location.state as (SearchPreset & { ledgerSection?: PageKey }) | null
  const section = getSection(location.pathname, state?.ledgerSection)
  const canGoBack = Boolean(state?.ledgerSection && window.history.state?.idx > 0)

  function open(path: string, preset?: SearchPreset) {
    navigate(path, { state: { ledgerSection: section, ...preset } })
  }

  function back(fallback: string) {
    if (canGoBack) {
      navigate(-1)
    } else {
      navigate(fallback, { replace: true })
    }
  }

  return { section, state, open, back, canGoBack }
}

function getSection(pathname: string, previous?: PageKey): PageKey {
  if (pathname === '/entry') return 'entry'
  if (pathname === '/stats/search' || pathname.startsWith('/stats/month/') || pathname.startsWith('/transactions/')) {
    return previous ?? (pathname.startsWith('/stats/') ? 'stats' : 'dashboard')
  }
  if (pathname === '/funds') return 'budget'
  if (pathname === '/stats') return 'stats'
  if (pathname === '/settings') return 'settings'
  return 'dashboard'
}
