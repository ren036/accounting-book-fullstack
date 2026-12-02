import { useState, type FormEvent } from 'react'
import { Alert, Button, Group, Modal, PasswordInput, Stack } from '@mantine/core'
import { isNewAccountPassword, minimumPasswordLength } from '../../domain/account'
import { useAsyncAction } from '../../hooks/useAsyncAction'
import { sendApi } from '../../lib/api'
import { showMessage } from '../../ui/feedback'

export function ChangePasswordButton({ disabled }: { disabled: boolean }) {
  const [opened, setOpened] = useState(false)
  const [error, setError] = useState('')
  const { busy, run } = useAsyncAction()

  function close() {
    setError('')
    setOpened(false)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const currentPassword = fields.get('current-password')
    const newPassword = fields.get('new-password')
    await run(async () => {
      setError('')
      if (!isNewAccountPassword(newPassword)) {
        setError(`新密码至少需要 ${minimumPasswordLength} 个字符。`)
        return
      }
      if (newPassword !== fields.get('confirm-password')) {
        setError('两次输入的新密码不一致。')
        return
      }
      try {
        await sendApi<void>('/auth/password', 'PUT', { currentPassword, newPassword })
        close()
        showMessage('密码已修改，其他设备需要重新登录。')
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : '暂时无法修改密码，请重试。')
      }
    })
  }

  return <>
    <Button type="button" variant="light" size="compact-sm" disabled={disabled} onClick={() => setOpened(true)}>修改密码</Button>
    <Modal opened={opened} onClose={() => { if (!busy) close() }} title="修改密码" centered closeOnEscape={!busy} closeOnClickOutside={!busy} closeButtonProps={{ disabled: busy }}>
      <form onSubmit={(event) => void submit(event)}>
        <Stack>
          <PasswordInput label="当前密码" name="current-password" autoComplete="current-password" disabled={busy} required />
          <PasswordInput label="新密码" name="new-password" autoComplete="new-password" disabled={busy} required
            description={`至少 ${minimumPasswordLength} 个字符，可自由组合。`} />
          <PasswordInput label="确认新密码" name="confirm-password" autoComplete="new-password" disabled={busy} required />
          {error && <Alert color="red" role="alert">{error}</Alert>}
          <Group justify="flex-end" gap="xs">
            <Button type="button" variant="default" disabled={busy} onClick={close}>取消</Button>
            <Button type="submit" loading={busy}>保存新密码</Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  </>
}
