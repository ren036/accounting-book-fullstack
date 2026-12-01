import { useRef, useState } from 'react'
import { showMessage } from '../ui/feedback'

/** The ref closes the gap before React renders the loading state. */
export function useAsyncAction() {
  const locked = useRef(false)
  const [busy, setBusy] = useState(false)
  async function run(action: () => Promise<void>) {
    if (locked.current) return false
    locked.current = true
    setBusy(true)
    try { await action(); return true }
    catch (error) { showMessage(error instanceof Error ? error.message : '操作失败，请重试'); return false }
    finally { locked.current = false; setBusy(false) }
  }
  return { busy, run }
}
