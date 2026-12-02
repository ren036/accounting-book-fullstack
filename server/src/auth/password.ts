import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

const deriveKey = promisify(scrypt)
const keyLength = 64

export function normalizeUsername(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const username = value.trim().toLowerCase()
  return /^[a-z0-9][a-z0-9_.-]{2,79}$/.test(username) ? username : null
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex')
  const key = await deriveKey(password, salt, keyLength) as Buffer
  return `${salt}:${key.toString('hex')}`
}

export async function passwordMatches(password: string, hash?: string) {
  const [salt, expected] = (hash ?? `${'0'.repeat(32)}:${'0'.repeat(keyLength * 2)}`).split(':')
  const key = await deriveKey(password, salt, keyLength) as Buffer
  return timingSafeEqual(key, Buffer.from(expected, 'hex')) && hash !== undefined
}
