import { useCallback, useEffect, useState } from 'react'
import { Alert, Box, Button, Divider, FileInput, Group, Modal, Paper, Progress, SegmentedControl, Stack, Text, Title, useMantineColorScheme } from '@mantine/core'
import { HardDrive, Moon, Sun } from 'lucide-react'
import type { Transaction } from '../domain/transaction'
import { serializeBackup, type BackupData } from '../lib/backup'
import { createBackupFileName } from '../lib/backupFileName'
import { csvTemplate, readCsvTransactions } from '../lib/csvImport'
import { parseImportFile } from '../lib/importBackup'
import { fullLedgerFile, isFullLedgerFile, parseFullLedger, type LedgerData } from '../lib/fullLedgerBackup'
import {
  clearAllData, getBackupStatus, importBackupData, importFullLedger, importNewTransactions,
  loadBackupSnapshot, loadFullLedger, readLocalLedger, recordBackupExport,
} from '../lib/ledgerStore'
import type { ImportMode } from '../lib/db'
import { saveBackupFile, usesAndroidBackupPicker } from '../lib/saveBackupFile'
import { cloudMode, getStorageMode } from '../lib/storageMode'
import { formatStorageSize, getLocalStorageInfo, type LocalStorageInfo } from '../lib/localStorageInfo'
import { confirmAction } from '../ui/feedback'
import { useAsyncAction } from '../hooks/useAsyncAction'
import { usePageState } from '../context/PageStateContext'
import type { LedgerMutation } from '../context/AppDataContext'
import { useCloudSession } from '../context/CloudSession'
import { ChangePasswordButton } from './settings/ChangePasswordButton'
import { DeleteAccountButton } from './settings/DeleteAccountButton'
import { CsvImportPreview } from './settings/CsvImportPreview'

const versionUpdatedAt = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false
}).format(new Date(__APP_BUILD_TIME__))

type SettingsPageProps = {
  transactions: Transaction[]
  mutateLedger: LedgerMutation
  onOpenTransactions: () => void
  onOpenSavings: () => void
}

type ImportPreview = { kind: 'backup'; data: BackupData } | { kind: 'csv'; transactions: Transaction[] } | { kind: 'full'; data: LedgerData }

export function SettingsPage({ transactions, mutateLedger, onOpenTransactions, onOpenSavings }: SettingsPageProps) {
  const { colorScheme, setColorScheme } = useMantineColorScheme()
  const session = useCloudSession()
  const [message, setMessage] = usePageState('settings-message', '')
  const [selectedImportFile, setSelectedImportFile] = useState<File | null>(null)
  const { busy, run } = useAsyncAction()
  const [preview, setPreview] = useState<ImportPreview | null>(null)
  const [importLinks, setImportLinks] = usePageState<{ transactions: boolean; savings: boolean } | null>('settings-import-links', null)
  const [importMode, setImportMode] = useState<ImportMode>('merge')
  const [backupStatus, setBackupStatus] = useState<Awaited<ReturnType<typeof getBackupStatus>> | null>(null)
  const [backupStatusUnavailable, setBackupStatusUnavailable] = useState(false)
  const [localStorageInfo, setLocalStorageInfo] = useState<LocalStorageInfo | null | undefined>(undefined)
  const storageMode = getStorageMode()
  const pendingCsvRows = getPendingCsvRows(preview, transactions)
  const storageLabel = cloudMode ? '云端' : '本机'

  const refreshLocalStorageInfo = useCallback(async () => {
    if (cloudMode) return
    try {
      setLocalStorageInfo(await getLocalStorageInfo())
    } catch {
      setLocalStorageInfo(null)
    }
  }, [])

  const refreshBackupStatus = useCallback(async () => {
    try {
      setBackupStatus(await getBackupStatus())
      setBackupStatusUnavailable(false)
    } catch {
      setBackupStatus(null)
      setBackupStatusUnavailable(true)
    }
  }, [])

  useEffect(() => {
    void refreshLocalStorageInfo()
    void refreshBackupStatus()
  }, [refreshLocalStorageInfo, refreshBackupStatus])

  function handleColorSchemeChange(value: string) {
    const nextColorScheme = value === 'dark' ? 'dark' : 'light'
    setColorScheme(nextColorScheme)
    document.documentElement.style.colorScheme = nextColorScheme
    document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
      ?.setAttribute('content', nextColorScheme === 'dark' ? '#12151a' : '#f5f6f8')
  }

  async function exportBackupFile(blob: Blob, extension: 'json' | 'xlsx', revision: number) {
    const fileType = extension === 'json' ? 'JSON' : 'Excel'
    const saved = await saveBackupFile(blob, createBackupFileName(extension))
    if (!saved) {
      setMessage('已取消保存备份。')
      return
    }

    await recordBackupExport(revision)
    await refreshBackupStatus()
    setMessage(usesAndroidBackupPicker ? `${fileType} 备份已保存。` : `${fileType} 备份已开始下载。`)
  }

  async function handleJsonExport() {
    try {
      const { data, revision } = await loadBackupSnapshot()
      const blob = new Blob([serializeBackup(data)], {
        type: 'application/json'
      })

      await exportBackupFile(blob, 'json', revision)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '导出失败。')
    }
  }

  async function handleExcelExport() {
    try {
      const { serializeExcelBackup } = await import('../lib/excelBackup')
      const { data: { transactions, savingsBuckets, savingsMovements, openingDisposableBalance }, revision } = await loadBackupSnapshot()
      const blob = new Blob([serializeExcelBackup(transactions, savingsBuckets, savingsMovements, openingDisposableBalance)], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      })

      await exportBackupFile(blob, 'xlsx', revision)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '导出失败。')
    }
  }

  async function exportFullLedger() {
    const data = fullLedgerFile(await loadFullLedger())
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const saved = await saveBackupFile(blob, `完整${createBackupFileName('json')}`)
    setMessage(saved ? '完整账本备份已导出。' : '已取消保存备份。')
  }

  async function previewLocalLedger() {
    const data = parseFullLedger(fullLedgerFile(await readLocalLedger()))
    if (!data.transactions.length && !data.savingsMovements.length && !data.savingsBuckets.some(({ kind }) => kind === 'goal')
      && !data.budgets.length && !data.categoryBudgets.length && !data.billTemplates.length && !data.openingDisposableBalance) {
      setMessage('当前浏览器和网址没有找到本地账本。可以从旧网址导出完整账本，再选择文件导入。')
      return
    }
    setPreview({ kind: 'full', data })
  }

  async function handleImport() {
    if (!selectedImportFile) {
      setMessage('请先选择要导入的文件。')
      return
    }

    try {
      if (selectedImportFile.name.toLowerCase().endsWith('.csv')) {
        setPreview({ kind: 'csv', transactions: await readCsvTransactions(selectedImportFile) })
        return
      }
      if (selectedImportFile.name.toLowerCase().endsWith('.json')) {
        const raw: unknown = JSON.parse(await selectedImportFile.text())
        if (isFullLedgerFile(raw)) {
          if (!cloudMode) throw new Error('请在云端版登录后导入完整账本备份。')
          setPreview({ kind: 'full', data: parseFullLedger(raw) })
          return
        }
      }
      const importResult = await parseImportFile(selectedImportFile)
      setImportMode('merge')
      setPreview({ kind: 'backup', data: importResult.data })
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '导入失败。')
    }
  }

  async function downloadCsvTemplate() {
    const saved = await saveBackupFile(new Blob([csvTemplate], { type: 'text/csv' }), '记账本导入模板.csv')
    setMessage(saved ? usesAndroidBackupPicker ? 'CSV 模板已保存。' : 'CSV 模板已开始下载。' : '已取消保存 CSV 模板。')
    setImportLinks(null)
  }

  function completeImport(message: string, links: { transactions: boolean; savings: boolean }) {
    setPreview(null)
    setSelectedImportFile(null)
    setImportLinks(links)
    setMessage(message)
  }

  async function confirmImport() {
    if (!preview) return
    if (preview.kind === 'csv') {
      let result: Awaited<ReturnType<typeof importNewTransactions>>
      await mutateLedger(async () => { result = await importNewTransactions(preview.transactions) }, () => {
        const summary = `CSV 导入完成，新增 ${result.added} 笔${result.skipped > 0 ? `，跳过 ${result.skipped} 笔已导入账单` : ''}。`
        completeImport(summary, { transactions: result.added > 0 || result.skipped > 0, savings: false })
      })
    } else if (preview.kind === 'full') {
      const { data } = preview
      await mutateLedger(() => importFullLedger(data), () => {
        completeImport(`已迁移 ${data.transactions.length} 笔账单、${data.budgets.length + data.categoryBudgets.length} 条预算和 ${data.billTemplates.length} 个模板。`, {
          transactions: data.transactions.length > 0,
          savings: data.savingsBuckets.length > 0 || data.savingsMovements.length > 0,
        })
      })
    } else {
      const { data } = preview
      await mutateLedger(() => importBackupData(data, importMode), () => {
        completeImport(importMode === 'restore' ? `已恢复账单、储蓄与初始余额，${storageLabel}预算已保留。` : `已合并账单与储蓄，${storageLabel}初始余额和预算已保留。`, {
          transactions: data.transactions.length > 0,
          savings: data.savingsBuckets.length > 0 || data.savingsMovements.length > 0,
        })
      })
    }
    await Promise.all([refreshLocalStorageInfo(), refreshBackupStatus()])
  }

  async function handleClearAll() {
    const confirmed = await confirmAction({
      message: '确定清空全部账单、模板、周期提醒、预算、储蓄和初始余额吗？此操作不可恢复。',
      confirmLabel: '清空',
      cancelLabel: '取消',
      destructive: true,
    })

    if (!confirmed) return

    await mutateLedger(clearAllData, () => {
      setImportLinks(null)
      setMessage('已清空全部数据。')
    })
    await Promise.all([refreshLocalStorageInfo(), refreshBackupStatus()])
  }

  return (
    <Box component="section" p="md">
      <Title order={2} size="h4" ta="center" mb="sm">设置</Title>
      <Paper p="lg">
        <Stack gap="md">
        <Box>
          <Text fw={700}>外观</Text>
          <Text mt={4} mb="sm" size="sm" c="dimmed">选择记账本的显示主题</Text>
          <SegmentedControl
            fullWidth
            value={colorScheme === 'dark' ? 'dark' : 'light'}
            onChange={handleColorSchemeChange}
            aria-label="显示主题"
            data={[
              { value: 'light', label: <Group gap={6} justify="center"><Sun size={16} aria-hidden />明亮</Group> },
              { value: 'dark', label: <Group gap={6} justify="center"><Moon size={16} aria-hidden />暗色</Group> },
            ]}
          />
        </Box>

        <Divider />

        {session && <Group justify="space-between">
          <Text size="sm">已登录 {session.account.username}</Text>
          <Group gap="xs">
            <ChangePasswordButton disabled={busy} />
            <Button variant="light" size="compact-sm" disabled={busy} onClick={() => void run(session.logout)}>退出登录</Button>
          </Group>
        </Group>}

        <Box>
          <Text fw={700}>数据与存储</Text>
          <Text mt={4} mb="sm" size="sm" c="dimmed">{storageMode.description}</Text>
          {!cloudMode && <LocalStorageCard info={localStorageInfo} />}
          {backupStatusUnavailable && <Text mt="sm" size="xs" c="dimmed">暂时无法读取备份状态</Text>}
          {backupStatus && <Box mt="sm">
            <Text size="sm">{backupStatus.lastExportAt ? `${usesAndroidBackupPicker ? '上次保存备份' : '上次发起导出'}：${backupStatus.lastExportAt}` : '尚未导出备份'}</Text>
            <Text size="xs" c="dimmed">{backupStatus.lastExportAt ? `导出后有 ${backupStatus.changes} 次账单、储蓄或余额变更` : '建议先导出一份备份'}。{!usesAndroidBackupPicker && '下载后请确认文件已保存。'}</Text>
          </Box>}
        </Box>

        <Divider />

        <Button type="button" disabled={busy} onClick={() => void run(handleJsonExport)}>
          导出 JSON
        </Button>
        <Button color="blue" type="button" disabled={busy} onClick={() => void run(handleExcelExport)}>
          导出 Excel
        </Button>
        <Button variant="light" type="button" disabled={busy} onClick={() => void run(exportFullLedger)}>导出完整账本 JSON</Button>
        {cloudMode && <Button variant="light" type="button" disabled={busy} onClick={() => void run(previewLocalLedger)}>从当前浏览器迁移账本</Button>}
        <FileInput
          label="导入文件"
          description="支持 JSON / Excel 备份和 CSV 账单。CSV 首行填写列名。"
          accept=".json,.xls,.xlsx,.csv,application/json,text/csv"
          value={selectedImportFile}
          disabled={busy}
          onChange={(file) => {
            setSelectedImportFile(file)
            setImportLinks(null)
            setMessage(file ? `已选择文件：${file.name}` : '')
          }}
          clearable
        />
        <Button type="button" size="compact-sm" variant="subtle" style={{ alignSelf: 'flex-start' }} disabled={busy} onClick={() => void run(downloadCsvTemplate)}>
          下载 CSV 模板
        </Button>
        <Button type="button" onClick={() => void run(handleImport)} disabled={!selectedImportFile || busy}>
          预览导入
        </Button>

        <Button color="red" variant="light" type="button" disabled={busy} onClick={() => void run(handleClearAll)}>
          清空全部数据
        </Button>
        {session && <DeleteAccountButton disabled={busy} onDelete={session.deleteAccount} />}

        {message && <Alert color="blue">{message}</Alert>}
        {importLinks && <Group gap="xs">
          {importLinks.transactions && <Button variant="light" size="compact-sm" onClick={onOpenTransactions}>查看账单</Button>}
          {importLinks.savings && <Button variant="light" size="compact-sm" onClick={onOpenSavings}>查看储蓄</Button>}
        </Group>}

        <Text ta="center" size="xs" c="dimmed">
          版本 v{__APP_VERSION__} · 更新于 {versionUpdatedAt}
        </Text>
        </Stack>
      </Paper>
      <Modal opened={preview !== null} onClose={() => { if (!busy) setPreview(null) }} title={preview?.kind === 'csv' ? 'CSV 导入预览' : '确认导入内容'} centered closeOnClickOutside={!busy} closeOnEscape={!busy}>
        {preview?.kind === 'csv' && <CsvImportPreview rows={pendingCsvRows} skipped={preview.transactions.length - pendingCsvRows.length} busy={busy} onConfirm={() => void run(confirmImport)} />}
        {preview?.kind === 'full' && <Stack>
          <Text size="sm">账单 {preview.data.transactions.length} 笔 · 预算 {preview.data.budgets.length + preview.data.categoryBudgets.length} 条 · 模板 {preview.data.billTemplates.length} 个</Text>
          <Text size="sm">储蓄目标 {preview.data.savingsBuckets.filter(({ kind }) => kind === 'goal').length} 项 · 储蓄流水 {preview.data.savingsMovements.length} 条 · 初始余额 {preview.data.openingDisposableBalance.toFixed(2)} 元</Text>
          <Alert color="blue">完整账本会迁入当前登录账号，要求云端账本为空。</Alert>
          <Button loading={busy} onClick={() => void run(confirmImport)}>确认迁移</Button>
        </Stack>}
        {preview?.kind === 'backup' && <Stack>
          <Text size="sm">账单 {preview.data.transactions.length} 笔 · 储蓄目标 {preview.data.savingsBuckets.length} 项 · 储蓄流水 {preview.data.savingsMovements.length} 条</Text>
          <SegmentedControl disabled={busy} fullWidth value={importMode} onChange={(value) => setImportMode(value as ImportMode)} data={[{ value: 'merge', label: `合并到${storageLabel}` }, { value: 'restore', label: '恢复账单与储蓄' }]} />
          <Alert color={importMode === 'restore' ? 'orange' : 'blue'}>
            {importMode === 'restore'
              ? `将替换${storageLabel}全部账单、储蓄目标、储蓄流水和初始余额。预算与外观设置会保留。建议先导出当前数据。`
              : `保留${storageLabel}现有记录，相同 ID 使用文件中的记录覆盖。初始余额与预算会保留。恢复余额请选择“恢复账单与储蓄”。`}
          </Alert>
          <Button color={importMode === 'restore' ? 'orange' : 'ink'} loading={busy} onClick={() => void run(confirmImport)}>{importMode === 'restore' ? '确认替换并恢复' : '确认合并'}</Button>
        </Stack>}
      </Modal>
    </Box>
  )
}

function getPendingCsvRows(preview: ImportPreview | null, transactions: Transaction[]): Transaction[] {
  if (preview?.kind !== 'csv') return []
  const existingIds = new Set(transactions.map(({ id }) => id))
  return preview.transactions.filter(({ id }) => !existingIds.has(id))
}

function LocalStorageCard({ info }: { info: LocalStorageInfo | null | undefined }) {
  const description = info === undefined
    ? '正在读取存储空间...'
    : info === null
      ? '数据保存在本机，当前环境未提供空间用量信息'
      : `已用 ${formatStorageSize(info.usage)} / 可用额度 ${formatStorageSize(info.quota)}`

  return (
    <Box className="local-storage-card" role="status" aria-label={`本机存储，${description}`}>
      <Group gap="sm" wrap="nowrap">
        <Box className="local-storage-card__icon" aria-hidden="true">
          <HardDrive size={17} strokeWidth={1.8} />
        </Box>
        <Box miw={0} flex={1}>
          <Text size="sm" fw={700} lh={1.25}>本机存储</Text>
          <Text mt={2} size="xs" c="dimmed" truncate>{description}</Text>
        </Box>
      </Group>
      <Progress
        mt="sm"
        value={info?.percentage ?? 0}
        size={6}
        aria-label="本机存储使用比例"
      />
    </Box>
  )
}
