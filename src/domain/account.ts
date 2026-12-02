export const minimumPasswordLength = 6
export const registrationCodeLength = 6

export function normalizeRegistrationEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const email = value.trim().toLowerCase()
  if (email.length > 254) return null
  const format = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/
  if (!format.test(email)) return null
  const [localPart] = email.split('@')
  if (localPart.startsWith('.') || localPart.endsWith('.') || localPart.includes('..')) return null
  return email
}

export function isRegistrationCode(value: unknown): value is string {
  return typeof value === 'string' && value.length === registrationCodeLength && /^\d+$/.test(value)
}

export function isNewAccountPassword(value: unknown): value is string {
  if (typeof value !== 'string') return false
  let length = 0
  for (const character of value) {
    length++
    if (length >= minimumPasswordLength) return true
  }
  return false
}
