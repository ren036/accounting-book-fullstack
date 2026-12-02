import { createContext, useContext, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Alert, Button, Center, Group, Paper, PasswordInput, Stack, TextInput, Title } from '@mantine/core'
import { isNewAccountPassword, isRegistrationCode, minimumPasswordLength, normalizeRegistrationEmail, registrationCodeLength } from '../domain/account'
import { useAsyncAction } from '../hooks/useAsyncAction'
import { ApiError, type Account, requestApi, sendApi, sessionExpiredEvent } from '../lib/api'
import { showMessage } from '../ui/feedback'

type CloudSessionValue = { account: Account; logout: () => Promise<void>; deleteAccount: (password: string) => Promise<void> }
const CloudSessionContext = createContext<CloudSessionValue | null>(null)
type AuthMode = 'login' | 'register'

export const useCloudSession = () => useContext(CloudSessionContext)

export function CloudSession({ children }: { children: ReactNode }) {
  const [account, setAccount] = useState<Account | null | undefined>(undefined)
  const [startupError, setStartupError] = useState('')
  const [mode, setMode] = useState<AuthMode>('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [sentTo, setSentTo] = useState('')
  const [resendUntil, setResendUntil] = useState(0)
  const [secondsLeft, setSecondsLeft] = useState(0)
  const [authError, setAuthError] = useState('')
  const { busy, run } = useAsyncAction()
  const { busy: sending, run: runSend } = useAsyncAction()
  const registering = mode === 'register'
  const codeSent = sentTo !== '' && normalizeRegistrationEmail(email) === sentTo

  async function checkSession() {
    setStartupError('')
    try {
      setAccount(await requestApi<Account>('/auth/me'))
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) setAccount(null)
      else setStartupError(error instanceof Error ? error.message : '无法确认登录状态')
    }
  }

  useEffect(() => {
    const expire = () => {
      setAccount(null)
      setMode('login')
      setAuthError('登录已过期，请重新登录。')
    }
    window.addEventListener(sessionExpiredEvent, expire)
    void checkSession()
    return () => window.removeEventListener(sessionExpiredEvent, expire)
  }, [])

  useEffect(() => {
    if (!resendUntil) return
    const timer = window.setInterval(() => {
      const left = Math.max(0, Math.ceil((resendUntil - Date.now()) / 1000))
      setSecondsLeft(left)
      if (!left) window.clearInterval(timer)
    }, 1000)
    return () => window.clearInterval(timer)
  }, [resendUntil])

  function changeMode(nextMode: AuthMode) {
    setMode(nextMode)
    setPassword('')
    setConfirmation('')
    setEmail('')
    setCode('')
    setSentTo('')
    setResendUntil(0)
    setSecondsLeft(0)
    setAuthError('')
  }

  async function requestRegistrationCode() {
    await runSend(async () => {
      setAuthError('')
      const address = normalizeRegistrationEmail(email)
      if (!address) {
        setAuthError('请输入有效的邮箱地址。')
        return
      }
      try {
        const { retryAfter } = await sendApi<{ retryAfter: number }>('/auth/register/code', 'POST', { email: address })
        setSentTo(address)
        setResendUntil(Date.now() + retryAfter * 1000)
        setSecondsLeft(retryAfter)
      } catch (error) {
        setAuthError(error instanceof Error ? error.message : '无法发送验证码。')
      }
    })
  }

  async function submitCredentials(event: FormEvent) {
    event.preventDefault()
    await run(async () => {
      setAuthError('')
      if (registering && !isNewAccountPassword(password)) {
        setAuthError(`密码至少需要 ${minimumPasswordLength} 个字符。`)
        return
      }
      if (registering && password !== confirmation) {
        setAuthError('两次输入的密码不一致。')
        return
      }
      if (registering && !isRegistrationCode(code)) {
        setAuthError(`请输入 ${registrationCodeLength} 位邮箱验证码。`)
        return
      }
      try {
        const credentials = { username, password, ...(registering ? { email, code } : {}) }
        setAccount(await sendApi<Account>(`/auth/${mode}`, 'POST', credentials))
        changeMode('login')
      } catch (error) {
        setAuthError(error instanceof Error ? error.message : registering ? '注册失败' : '登录失败')
      }
    })
  }

  async function logout() {
    await sendApi<void>('/auth/logout', 'POST')
    setAccount(null)
    changeMode('login')
  }

  async function deleteAccount(password: string) {
    await sendApi<void>('/auth/account', 'DELETE', { password })
    setAccount(null)
    setUsername('')
    changeMode('login')
    showMessage('账号已注销。')
  }

  if (account) return <CloudSessionContext.Provider value={{ account, logout, deleteAccount }}>{children}</CloudSessionContext.Provider>

  return <Center mih="100dvh" p="md">
    <Paper p="xl" w="100%" maw={380}>
      <Stack component="form" onSubmit={(event) => void submitCredentials(event)}>
        <Title order={1} size="h3">{registering ? '注册记账本' : '登录记账本'}</Title>
        {startupError ? <>
          <Alert color="red">{startupError}</Alert>
          <Button loading={busy} onClick={() => void run(checkSession)}>重试连接</Button>
        </> : account === undefined ? <span role="status">正在连接服务器…</span> : <>
          <TextInput label="用户名" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required maxLength={80} disabled={busy}
            description={registering ? '3–80 个字符，可用英文字母、数字、下划线、点或连字符。' : undefined}
            value={username} onChange={(event) => setUsername(event.currentTarget.value)} />
          {registering && <>
            <TextInput label="邮箱" name="email" type="email" autoComplete="email" autoCapitalize="none" spellCheck={false} required maxLength={254}
              disabled={busy || sending} value={email} onChange={(event) => { setEmail(event.currentTarget.value); setCode(''); setAuthError('') }} />
            <Group align="flex-end" gap="xs" wrap="nowrap">
              <TextInput label="邮箱验证码" name="email-code" inputMode="numeric" autoComplete="one-time-code" required maxLength={registrationCodeLength} flex={1}
                disabled={busy} value={code} onChange={(event) => setCode(event.currentTarget.value.replace(/\D/g, ''))} />
              <Button type="button" variant="light" loading={sending} disabled={busy || (codeSent && secondsLeft > 0)} onClick={() => void requestRegistrationCode()}>
                {codeSent && secondsLeft > 0 ? `${secondsLeft} 秒后重发` : '发送验证码'}
              </Button>
            </Group>
            {codeSent && <Alert color="blue" role="status">如果该邮箱可以注册，验证码将发到你的邮箱。验证码 10 分钟内有效。</Alert>}
          </>}
          <PasswordInput label="密码" name="password" autoComplete={registering ? 'new-password' : 'current-password'} required disabled={busy}
            description={registering ? `至少 ${minimumPasswordLength} 个字符，可自由组合。` : undefined}
            value={password} onChange={(event) => setPassword(event.currentTarget.value)} />
          {registering && <PasswordInput label="确认密码" name="password-confirmation" autoComplete="new-password" required disabled={busy}
            value={confirmation} onChange={(event) => setConfirmation(event.currentTarget.value)} />}
          {authError && <Alert color="red" role="alert">{authError}</Alert>}
          <Button type="submit" loading={busy} disabled={sending}>{registering ? '注册并登录' : '登录'}</Button>
          <Button type="button" variant="subtle" disabled={busy || sending} onClick={() => changeMode(registering ? 'login' : 'register')}>
            {registering ? '返回登录' : '注册账号'}
          </Button>
        </>}
      </Stack>
    </Paper>
  </Center>
}
