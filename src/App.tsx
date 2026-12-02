import { Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { Alert, Box, Button, Center, Flex, Group, Loader, Text } from '@mantine/core'
import { BottomNav, type PageKey } from './components/BottomNav'
import { PwaUpdatePrompt } from './components/PwaUpdatePrompt'
import { AppDataProvider, useAppData } from './context/AppDataContext'
import { CloudSession } from './context/CloudSession'
import { PageStateProvider, usePageMemory } from './context/PageStateContext'
import { useAsyncAction } from './hooks/useAsyncAction'
import { useKeyboardViewportFrame } from './hooks/useKeyboardViewportFrame'
import { useLedgerNavigation } from './hooks/useLedgerNavigation'
import { currentMonth } from './lib/dates'
import { cloudMode } from './lib/storageMode'
import { DashboardRoute } from './routes/DashboardRoute'
import { FundsRoute } from './routes/FundsRoute'
import { budgetPath } from './routes/ledgerPaths'
import { SettingsRoute } from './routes/SettingsRoute'
import { MonthRoute, StatsRoute, TransactionSearchRoute } from './routes/StatsRoutes'
import { TemplateRoute } from './routes/TemplateRoute'
import { EditTransactionRoute, EntryRoute, TransactionDetailRoute } from './routes/TransactionRoutes'

export function App() {
  const viewport = useKeyboardViewportFrame()
  const ledger = <PageStateProvider>
    <AppDataProvider><AppFrame {...viewport} /></AppDataProvider>
  </PageStateProvider>
  return <>
    <PwaUpdatePrompt />
    {cloudMode ? <CloudSession>{ledger}</CloudSession> : ledger}
  </>
}

function AppFrame({ isKeyboardOpen, viewportHeight, offsetTop }: { isKeyboardOpen: boolean; viewportHeight: number; offsetTop: number }) {
  const { initialLoading, startupError, retryStartup } = useAppData()
  return <BrowserRouter>
    <Flex component="main" direction="column" h={viewportHeight > 0 ? viewportHeight : '100dvh'} mih={0} bg="var(--book-bg)" c="var(--book-text)" style={{ position: 'fixed', top: offsetTop, right: 0, left: 0, overflow: 'hidden' }}>
      {initialLoading ? <OpeningPage /> : startupError ? (
        <Center h="100%" p="lg">
          <Box ta="center" role="alert">
            <Text fw={700}>{cloudMode ? '无法读取云端账本' : '无法读取本机账本'}</Text>
            <Text my="sm" size="sm" c="dimmed">{startupError}</Text>
            <Button onClick={() => void retryStartup()}>重新读取</Button>
          </Box>
        </Center>
      ) : <>
        <LedgerRefreshNotice />
        <AppContent isKeyboardOpen={isKeyboardOpen} viewportHeight={viewportHeight} />
      </>}
    </Flex>
  </BrowserRouter>
}

function LedgerRefreshNotice() {
  const { refreshError, refreshLedger } = useAppData()
  const { busy, run } = useAsyncAction()
  if (!refreshError) return null

  return <Alert color="orange" variant="light" mx="sm" mt="xs" p="xs">
    <Group justify="space-between" gap="xs">
      <Box>
        <Text size="sm" fw={650}>更改已保存，账本刷新失败</Text>
        <Text size="xs" c="dimmed">{refreshError}</Text>
      </Box>
      <Button color="orange" variant="light" size="compact-sm" loading={busy} onClick={() => void run(refreshLedger)}>重试刷新</Button>
    </Group>
  </Alert>
}

function AppContent({ isKeyboardOpen, viewportHeight }: { isKeyboardOpen: boolean; viewportHeight: number }) {
  const location = useLocation()
  const navigate = useNavigate()
  const { section, open } = useLedgerNavigation()
  const memory = usePageMemory()
  const showBottomNav = !isKeyboardOpen && !location.pathname.endsWith('/edit') && location.pathname !== '/entry'

  function openSection(page: PageKey) {
    if (page === 'entry') {
      open('/entry')
      return
    }
    if (page === 'budget') {
      if (location.pathname === '/funds') return
      const tab = memory?.get('funds-tab') === 'budget' ? 'budget' : 'savings'
      const rememberedMonth = memory?.get('budget-month')
      const month = typeof rememberedMonth === 'string' ? rememberedMonth : currentMonth()
      navigate(tab === 'budget' ? budgetPath(month) : '/funds?tab=savings')
      return
    }
    const path = page === 'dashboard' ? '/' : `/${page}`
    if (location.pathname !== path) navigate(path)
  }

  return <>
    <Box className="book-app-enter" flex={1} mih={0} style={{ overflowX: 'hidden', overflowY: 'auto' }}>
      <Suspense fallback={<LoadingPage label="正在加载..." />}>
        <Routes>
          <Route path="/" element={<DashboardRoute />} />
          <Route path="/entry" element={<EntryRoute viewportHeight={viewportHeight} />} />
          <Route path="/templates" element={<TemplateRoute />} />
          <Route path="/funds" element={<FundsRoute />} />
          <Route path="/stats" element={<StatsRoute />} />
          <Route path="/stats/search" element={<TransactionSearchRoute />} />
          <Route path="/stats/month/:month" element={<MonthRoute />} />
          <Route path="/transactions/:id" element={<TransactionDetailRoute />} />
          <Route path="/transactions/:id/edit" element={<EditTransactionRoute viewportHeight={viewportHeight} />} />
          <Route path="/settings" element={<SettingsRoute />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </Box>
    {showBottomNav && <BottomNav currentPage={section} onChange={openSection} />}
  </>
}

function OpeningPage() { return <div className="app-boot" role="status" aria-label="记账本正在启动"><div className="app-boot__mark" aria-hidden="true">账</div><div className="app-boot__title">记账本</div></div> }
function LoadingPage({ label }: { label: string }) { return <Center h="100%"><Box ta="center"><Loader color="ink" size="sm" /><Text mt="sm" c="dimmed">{label}</Text></Box></Center> }
