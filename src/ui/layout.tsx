import { Box, Stack, type StackProps } from '@mantine/core'
import { useLayoutEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { usePageMemory } from '../context/PageStateContext'

type PageLayoutProps = {
  header: React.ReactNode
  children: React.ReactNode
  gap?: StackProps['gap']
  headerGap?: StackProps['gap']
  contentGap?: StackProps['gap']
  paddingTop?: StackProps['pt']
  scrollId?: string
}

export function PageLayout({
  header,
  children,
  gap = 'md',
  headerGap = 'md',
  contentGap = 'md',
  paddingTop = 'md',
  scrollId,
}: PageLayoutProps) {
  const { pathname, search } = useLocation()
  const memory = usePageMemory()
  const scrollKey = `scroll:${scrollId ?? `${pathname}${search}`}`
  const content = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (content.current) content.current.scrollTop = Number(memory?.get(scrollKey) ?? 0)
  }, [memory, scrollKey])
  return (
    <Stack className="page-layout" h="100%" mih={0} gap={gap} p="sm" pt={paddingTop} pb={0}>
      <Stack className="page-layout__header" flex="0 0 auto" gap={headerGap}>{header}</Stack>
      <Box ref={content} onScroll={(event) => memory?.set(scrollKey, event.currentTarget.scrollTop)} className="page-layout__content" flex={1} mih={0} mx={-4}>
        <Stack gap={contentGap} px={4} pb="md">{children}</Stack>
      </Box>
    </Stack>
  )
}
