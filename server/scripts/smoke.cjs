require('dotenv/config')
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { DatabaseService } = require('../dist/server/src/database.service')
const { hashPassword } = require('../dist/server/src/auth/password')
const { bootstrap } = require('../dist/server/src/main')

const databaseHost = new URL(process.env.DATABASE_URL ?? '').hostname
if (!['127.0.0.1', 'localhost'].includes(databaseHost) || process.env.NODE_ENV === 'production') {
  throw new Error('这个测试只适用于本机开发数据库。')
}
const db = new DatabaseService()
const suffix = randomUUID().slice(0, 8)
const usernames = [`smoke-${suffix}-a`, `smoke-${suffix}-b`, `smoke-${suffix}-legacy`]
const emails = usernames.slice(0, 2).map((username) => `${username}@example.test`)
const password = `${randomUUID().slice(0, 3)}!?汉`
const otherPassword = '1'.repeat(129)
const origin = 'http://localhost:5173'
const outgoing = []
const originalFetch = globalThis.fetch
let failNextEmail = true
let app
let apiUrl

function mockResend(url, options) {
  if (url !== 'https://api.resend.com/emails') return originalFetch(url, options)
  assert.equal(options.method, 'POST')
  assert.equal(options.headers.Authorization, 'Bearer re_smoke')
  assert.match(options.headers['Idempotency-Key'], /^registration\//)
  const payload = JSON.parse(options.body)
  assert.equal(payload.from, 'sender@example.test')
  assert.ok(emails.includes(payload.to[0]))
  if (failNextEmail) {
    failNextEmail = false
    return Promise.resolve(Response.json({ message: 'Test failure' }, { status: 503 }))
  }
  outgoing.push({ email: payload.to[0], code: payload.text.match(/\b([0-9]{6})\b/)[1] })
  return Promise.resolve(Response.json({ id: randomUUID() }))
}

function call(path, { method = 'GET', cookie, body, requestOrigin = origin } = {}) {
  return fetch(`${apiUrl}/api/v1${path}`, {
    method,
    headers: { Origin: requestOrigin, ...(cookie && { Cookie: cookie }), ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body),
  })
}

async function request(path, status, options) {
  const response = await call(path, options)
  const method = options?.method ?? 'GET'
  assert.equal(response.status, status, `${method} ${path} returned ${response.status}: ${await response.clone().text()}`)
  return response
}

function sessionCookie(response) {
  const header = response.headers.get('set-cookie')
  assert.match(header, /HttpOnly/)
  return header.split(';')[0]
}

async function smoke() {
  process.env.HOST = '127.0.0.1'
  process.env.PORT = '0'
  process.env.PUBLIC_ORIGIN = origin
  process.env.RESEND_API_KEY = 're_smoke'
  process.env.RESEND_FROM_EMAIL = 'sender@example.test'
  globalThis.fetch = mockResend
  app = await bootstrap()
  apiUrl = await app.getUrl()
  await request('/health', 200)
  await request('/transactions', 401)
  const [username, otherUsername, legacyUsername] = usernames
  const [email, otherEmail] = emails
  const send = (value, expected) => request('/auth/register/code', expected, { method: 'POST', body: { email: value } })
  const register = (value, expected) => request('/auth/register', expected, { method: 'POST', body: value })
  await request('/auth/register/code', 403, { method: 'POST', body: { email }, requestOrigin: 'https://untrusted.invalid' })
  await send(email, 503)
  assert.equal(await db.registrationCode.findUnique({ where: { email } }), null)
  const accepted = await Promise.all([send(email, 202), send(` ${email.toUpperCase()} `, 202)])
  for (const response of accepted) assert.deepEqual(await response.json(), { retryAfter: 60 })
  assert.equal(outgoing.length, 1)
  const { code } = outgoing[0]
  const creds = { username: username.toUpperCase(), email, password, code }
  await register({ ...creds, password: '12345' }, 400)
  const invalidCode = code === '000000' ? '111111' : '000000'
  await register({ ...creds, code: invalidCode }, 400)
  assert.equal((await db.registrationCode.findUniqueOrThrow({ where: { email } })).attempts, 1)
  const created = await register(creds, 201)
  const cookie = sessionCookie(created)
  const user = await db.user.findUniqueOrThrow({ where: { username } })
  assert.equal(user.email, email)
  assert.equal(await db.registrationCode.findUnique({ where: { email } }), null)
  assert.match(user.passwordHash, /^[0-9a-f]{32}:[0-9a-f]{128}$/)
  assert.deepEqual(await created.json(), { id: user.id, username })
  assert.deepEqual(await (await request('/auth/me', 200, { cookie })).json(), { id: user.id, username })
  await send(email, 202)
  assert.equal(outgoing.length, 1)
  await send(otherEmail, 202)
  const otherCreds = { username: otherUsername, email: otherEmail, password: otherPassword, code: outgoing[1].code }
  await register({ ...otherCreds, username }, 409)
  const otherCookie = sessionCookie(await register(otherCreds, 201))
  await register(creds, 429)
  await db.user.create({ data: { username: legacyUsername, passwordHash: await hashPassword(password) } })
  await request('/auth/login', 200, { method: 'POST', body: { username: legacyUsername, password } })
  const emptyLedger = await (await request('/ledger', 200, { cookie })).json()
  assert.deepEqual(emptyLedger.data.transactions, [])
  await request('/auth/login', 401, { method: 'POST', body: { username, password: 'wrong password' } })
  const login = await request('/auth/login', 200, { method: 'POST', body: { username: username.toUpperCase(), password } })
  const secondSession = sessionCookie(login)
  assert.deepEqual(await (await request('/auth/me', 200, { cookie: secondSession })).json(), { id: user.id, username })
  await request('/auth/login', 200, { method: 'POST', body: { username: otherUsername, password: otherPassword } })
  const post = (path, status, body) => request(path, status, { cookie, method: 'POST', body })
  const put = (path, status, body) => request(path, status, { cookie, method: 'PUT', body })
  const bill = { id: '旧/账单', type: 'expense', amountCents: 2505, category: '餐饮', note: '午饭', occurredAt: '2026-12-01', includeInBudget: true }
  const path = `/transactions/${encodeURIComponent(bill.id)}`
  await request('/transactions', 403, { method: 'POST', cookie, body: bill, requestOrigin: 'https://untrusted.invalid' })
  await post('/transactions', 400, { ...bill, occurredAt: '2026-02-30' })
  await post('/transactions', 201, bill)
  await post('/transactions', 201, bill)
  const { items, total } = await (await request('/transactions?month=2026-12&scope=daily', 200, { cookie })).json()
  assert.deepEqual(items, [bill])
  assert.equal(total, 1)
  assert.deepEqual(await (await request(path, 200, { cookie })).json(), bill)
  await request(path, 404, { cookie: otherCookie })
  await request(path, 404, { cookie: otherCookie, method: 'PATCH', body: { amountCents: 1 } })
  await request(path, 404, { cookie: otherCookie, method: 'DELETE' })
  const changed = await request(path, 200, { method: 'PATCH', cookie, body: { amountCents: 2899 } })
  assert.equal((await changed.json()).amountCents, 2899)
  await request(path, 204, { method: 'DELETE', cookie })
  await request(path, 404, { cookie })

  await put('/budgets/monthly', 204, { month: '2026-11', amount: 350 })
  await post('/budgets/monthly/2026-12/inherit', 204)
  await put('/budgets/categories', 204, { mode: 'create', budget: { month: '2026-12', category: '餐饮', amount: 100.55 } })
  await put('/ledger/opening-balance', 204, { amount: 777.11 })
  const goal = { id: 'goal', kind: 'goal', name: '电脑', targetAmount: 100, targetDate: null, createdAt: '2020-01-01', status: 'active' }
  await put('/savings/buckets', 204, goal)
  const deposit = { id: 'd', bucketId: goal.id, type: 'deposit', amount: 100, occurredAt: '2020-01-01 10:00:00', note: '' }
  await put('/savings/movements', 204, deposit)
  await put('/savings/movements', 400, { ...deposit, id: 'w', type: 'withdrawal', amount: 101 })
  await put('/savings/buckets', 204, { ...goal, status: 'cancelled' })

  const transaction = { id: 'reminder', type: 'expense', amount: 25.05, category: '餐饮', note: '', occurredAt: '2020-01-01', includeInBudget: false }
  const { occurredAt, ...fields } = transaction
  const template = { ...fields, id: 'rent', name: '每月模板', reminder: { frequency: 'monthly', startDate: occurredAt, paused: false } }
  await put('/templates', 204, { mode: 'create', template })
  const reminder = { id: template.id, date: occurredAt, transaction }
  const confirmations = await Promise.all([1, 2].map(() => call('/templates/reminder/confirm', { method: 'POST', cookie, body: reminder })))
  const confirmationStatuses = confirmations.map(({ status }) => status)
  assert.deepEqual(confirmationStatuses.sort(), [204, 409])
  const csv = { transactions: [{ ...transaction, id: 'csv' }] }
  assert.deepEqual(await (await post('/ledger/import/csv', 200, csv)).json(), { added: 1, skipped: 0 })
  assert.deepEqual(await (await post('/ledger/import/csv', 200, csv)).json(), { added: 0, skipped: 1 })

  const source = await request('/ledger', 200, { cookie })
  assert.equal(source.headers.get('cache-control'), 'no-store')
  const { data, revision } = await source.json()
  assert.equal(data.transactions.length, 2)
  assert.equal(data.budgets[0].amount, 350)
  assert.equal(data.categoryBudgets[0].amount, 100.55)
  assert.equal(data.openingDisposableBalance, 777.11)
  assert.deepEqual(data.savingsMovements.map(({ amount, type }) => [amount, type]), [[100, 'withdrawal'], [100, 'deposit']])
  assert.equal(data.billTemplates[0].lastHandledDate, occurredAt)
  await put('/ledger/backup-status', 204, { revision })
  assert.equal((await (await request('/ledger/backup-status', 200, { cookie })).json()).changes, 0)

  const file = { format: 'accounting-book-full', version: 1, ...data }
  const importFile = (status, body) => request('/ledger/import/full', status, { cookie: otherCookie, method: 'POST', body })
  await importFile(400, { ...file, categoryBudgets: [{ ...data.categoryBudgets[0], category: 'a'.repeat(201) }] })
  assert.equal((await (await request('/ledger', 200, { cookie: otherCookie })).json()).data.transactions.length, 0)
  await importFile(204, file)
  await importFile(409, file)
  assert.deepEqual((await (await request('/ledger', 200, { cookie: otherCookie })).json()).data, data)
  await request('/ledger', 204, { cookie: otherCookie, method: 'DELETE' })
  assert.equal((await (await request('/ledger', 200, { cookie })).json()).data.transactions.length, 2)

  const newPassword = '123456'
  const change = { currentPassword: password, newPassword }
  await request('/auth/password', 401, { method: 'PUT', body: change })
  await request('/auth/password', 403, { method: 'PUT', cookie, body: change, requestOrigin: 'https://untrusted.invalid' })
  await put('/auth/password', 400, { ...change, newPassword: '😀😀😀😀😀' })
  const wrongPassword = await put('/auth/password', 400, { ...change, currentPassword: 'wrong password' })
  assert.equal((await wrongPassword.json()).message, '当前密码不正确')
  await put('/auth/password', 204, change)
  await request('/auth/me', 200, { cookie })
  await request('/auth/me', 401, { cookie: secondSession })
  await request('/auth/me', 200, { cookie: otherCookie })
  await request('/auth/login', 401, { method: 'POST', body: { username, password } })
  const loginWithNewPassword = () => request('/auth/login', 200, { method: 'POST', body: { username, password: newPassword } })
  const deleteCookie = sessionCookie(await loginWithNewPassword())
  const anotherDevice = sessionCookie(await loginWithNewPassword())
  await post('/auth/logout', 204)
  await request('/auth/me', 401, { cookie })

  const deleteBody = { password: newPassword }
  await request('/auth/account', 401, { method: 'DELETE', body: deleteBody })
  await request('/auth/account', 403, { method: 'DELETE', cookie: deleteCookie, body: deleteBody, requestOrigin: 'https://untrusted.invalid' })
  const wrongDelete = await request('/auth/account', 400, { method: 'DELETE', cookie: deleteCookie, body: { password: 'wrong password' } })
  assert.equal((await wrongDelete.json()).message, '当前密码不正确')
  assert.equal((await (await request('/ledger', 200, { cookie: deleteCookie })).json()).data.transactions.length, 2)
  const deleted = await request('/auth/account', 204, { method: 'DELETE', cookie: deleteCookie, body: deleteBody })
  assert.match(deleted.headers.get('set-cookie'), /^accounting_session=;/)
  await request('/auth/me', 401, { cookie: deleteCookie })
  await request('/auth/me', 401, { cookie: anotherDevice })
  await request('/auth/login', 401, { method: 'POST', body: { username, password: newPassword } })
  await request('/auth/me', 200, { cookie: otherCookie })
  const where = { userId: user.id }
  const records = await db.$transaction([
    db.user.count({ where: { id: user.id } }), db.session.count({ where }), db.transaction.count({ where }),
    db.budget.count({ where }), db.categoryBudget.count({ where }), db.savingsBucket.count({ where }),
    db.savingsMovement.count({ where }), db.billTemplate.count({ where }),
  ])
  assert.deepEqual(records, [0, 0, 0, 0, 0, 0, 0, 0])
  assert.equal(await db.user.findUnique({ where: { email } }), null)
  console.log('PASS: email registration, password changes, account deletion, user isolation, and existing ledger workflows')
}

smoke().finally(async () => {
  globalThis.fetch = originalFetch
  try {
    await app?.close()
    await db.registrationCode.deleteMany({ where: { email: { in: emails } } })
    await db.user.deleteMany({ where: { username: { in: usernames } } })
  } finally {
    await db.$disconnect()
  }
}).catch((error) => {
  console.error(error)
  process.exitCode = 1
})
