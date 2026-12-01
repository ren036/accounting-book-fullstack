import { useEffect, useState } from 'react'
import { todayInputValue } from '../lib/dates'

export function useToday() {
  const [today, setToday] = useState(() => todayInputValue())

  useEffect(() => {
    const update = () => setToday(todayInputValue())
    const timer = window.setInterval(update, 60_000)
    window.addEventListener('focus', update)
    document.addEventListener('visibilitychange', update)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', update)
      document.removeEventListener('visibilitychange', update)
    }
  }, [])

  return today
}
