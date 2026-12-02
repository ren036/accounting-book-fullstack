import { useState, type FormEvent } from 'react'
import { Alert, Button, Group, Modal, PasswordInput, Stack } from '@mantine/core'
import { useAsyncAction } from '../../hooks/useAsyncAction'

type DeleteAccountButtonProps = {
  disabled: boolean
  onDelete: (password: string) => Promise<void>
}

export function DeleteAccountButton({ disabled, onDelete }: DeleteAccountButtonProps) {
  const [opened, setOpened] = useState(false)
  const [error, setError] = useState('')
  const { busy, run } = useAsyncAction()

  function close() {
    setError('')
    setOpened(false)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const password = new FormData(event.currentTarget).get('current-password')
    if (typeof password !== 'string' || !password) return
    await run(async () => {
      setError('')
      try {
        await onDelete(password)
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : '暂时无法注销账号，请重试。')
      }
    })
  }

  return <>
    <Button type="button" variant="outline" color="red" disabled={disabled} onClick={() => setOpened(true)}>注销账号</Button>
    <Modal opened={opened} onClose={() => { if (!busy) close() }} title="注销账号" centered closeOnEscape={!busy} closeOnClickOutside={!busy} closeButtonProps={{ disabled: busy }}>
      <form onSubmit={(event) => void submit(event)}>
        <Stack>
          <Alert color="red">注销后，账号和全部云端账本将永久删除，所有设备会退出登录。此操作无法撤销。</Alert>
          <PasswordInput label="当前密码" name="current-password" autoComplete="current-password" disabled={busy} required />
          {error && <Alert color="red" role="alert">{error}</Alert>}
          <Group justify="flex-end" gap="xs">
            <Button type="button" variant="default" data-autofocus disabled={busy} onClick={close}>取消</Button>
            <Button type="submit" color="red" loading={busy}>确认注销</Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  </>
}
