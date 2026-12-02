export type Account = { id: string; username: string }
export const sessionExpiredEvent = 'accounting-session-expired'
const signInPaths = new Set(['/auth/me', '/auth/login', '/auth/register', '/auth/register/code'])

export class ApiError extends Error {
  constructor(public readonly status: number, message: string) { super(message) }
}

export async function requestApi<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api/v1${path}`, {
      ...init,
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...init.headers },
      signal: init.signal ?? AbortSignal.timeout(30_000),
    })
  } catch {
    throw new ApiError(0, '暂时无法连接服务器，请检查网络后重试。')
  }
  if (response.status === 204) return undefined as T
  const data = await response.json().catch(() => null)
  if (!response.ok || data === null) {
    if (response.status === 401 && !signInPaths.has(path)) window.dispatchEvent(new Event(sessionExpiredEvent))
    throw new ApiError(response.status, typeof data?.message === 'string' ? data.message : '服务器暂时无法处理请求，请重试。')
  }
  return data as T
}

export function sendApi<T>(path: string, method: 'POST' | 'PATCH' | 'PUT' | 'DELETE', body?: unknown) {
  return requestApi<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) })
}
