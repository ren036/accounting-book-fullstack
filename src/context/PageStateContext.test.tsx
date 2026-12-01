// @vitest-environment jsdom
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MantineProvider } from '@mantine/core'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { PageStateProvider, usePageState } from './PageStateContext'
import { PageLayout } from '../ui/layout'

let root: Root
let container: HTMLDivElement
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: vi.fn(() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) })
  container = document.createElement('div'); document.body.append(container); root = createRoot(container)
})
afterEach(async () => { await act(async () => root.unmount()); container.remove() })

function SearchView() {
  const [query, setQuery] = usePageState('query', '')
  return <PageLayout header="搜索"><button id="filter" onClick={() => setQuery('餐饮')}>{query || '全部'}</button></PageLayout>
}
function Harness() {
  const [detail, setDetail] = useState(false)
  return <><button id="navigate" onClick={() => setDetail(!detail)}>导航</button>{detail ? <span>详情</span> : <SearchView />}</>
}

it('restores the filter and list scroll after opening a detail and returning', async () => {
  await act(async () => { root.render(<MantineProvider><MemoryRouter><PageStateProvider><Harness /></PageStateProvider></MemoryRouter></MantineProvider>) })
  await act(async () => { container.querySelector<HTMLButtonElement>('#filter')!.click() })
  const content = container.querySelector<HTMLDivElement>('.page-layout__content')!
  content.scrollTop = 420
  await act(async () => { content.dispatchEvent(new Event('scroll', { bubbles: true })) })
  await act(async () => { container.querySelector<HTMLButtonElement>('#navigate')!.click() })
  await act(async () => { container.querySelector<HTMLButtonElement>('#navigate')!.click() })
  expect(container.querySelector('#filter')!.textContent).toBe('餐饮')
  expect(container.querySelector<HTMLDivElement>('.page-layout__content')!.scrollTop).toBe(420)
})
