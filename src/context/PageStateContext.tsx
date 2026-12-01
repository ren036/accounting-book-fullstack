import { createContext, useContext, useRef, useState, type ReactNode, type SetStateAction } from 'react'

const PageStateContext = createContext<Map<string, unknown> | null>(null)

export function usePageMemory() { return useContext(PageStateContext) }

export function PageStateProvider({ children }: { children: ReactNode }) {
  const values = useRef(new Map<string, unknown>())
  return <PageStateContext.Provider value={values.current}>{children}</PageStateContext.Provider>
}

/** Keep navigation state in memory without writing search text into persistent storage. */
export function usePageState<T>(key: string, initial: T): [T, (value: SetStateAction<T>) => void] {
  const values = useContext(PageStateContext)
  const [state, setState] = useState<T>(() => values?.has(key) ? values.get(key) as T : initial)
  const current = useRef(state)
  function update(value: SetStateAction<T>) {
    const next = typeof value === 'function' ? (value as (old: T) => T)(current.current) : value
    current.current = next
    values?.set(key, next)
    setState(next)
  }
  return [state, update]
}
