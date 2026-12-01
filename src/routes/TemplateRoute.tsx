import { lazy } from 'react'
import { useAppData } from '../context/AppDataContext'
import { useLedgerNavigation } from '../hooks/useLedgerNavigation'

const BillTemplatesPage = lazy(async () => ({ default: (await import('../pages/BillTemplatesPage')).BillTemplatesPage }))

export function TemplateRoute() {
  const { billTemplates, mutateLedger } = useAppData()
  const { back, open } = useLedgerNavigation()

  return <BillTemplatesPage templates={billTemplates} mutateLedger={mutateLedger} onBack={() => back('/')} onUse={(id, due) => {
    const params = new URLSearchParams({ template: id })
    if (due) params.set('due', due)
    open(`/entry?${params}`)
  }} />
}
