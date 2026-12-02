import 'dotenv/config'
import { isNewAccountPassword, minimumPasswordLength } from '../../src/domain/account'
import { DatabaseService } from './database.service'
import { hashPassword, normalizeUsername } from './auth/password'

async function run() {
  const username = normalizeUsername(process.argv[2])
  const password = process.env.ACCOUNT_PASSWORD
  if (!username || !isNewAccountPassword(password)) {
    throw new Error(`请提供有效用户名，并将 ACCOUNT_PASSWORD 设为至少 ${minimumPasswordLength} 个字符`)
  }
  const db = new DatabaseService()
  try {
    await db.user.create({ data: { username, passwordHash: await hashPassword(password) } })
    console.log(`已创建账号 ${username}`)
  } finally {
    await db.$disconnect()
  }
}

void run().catch(() => {
  console.error('创建账号失败。请检查用户名、密码长度、数据库连接或账号是否已存在。')
  process.exitCode = 1
})
