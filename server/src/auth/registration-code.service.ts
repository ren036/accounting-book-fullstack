import { Injectable } from '@nestjs/common'
import type { Prisma } from '@prisma/client'
import { createHmac, randomInt, randomUUID, timingSafeEqual } from 'node:crypto'
import { registrationCodeLength } from '../../../src/domain/account'
import { DatabaseService } from '../database.service'
import { registrationEmailConfig, sendRegistrationEmail } from './registration-email'

const validMinutes = 10
const resendSeconds = 60
const maxAttempts = 5

function hashCode(apiKey: string, email: string, challengeId: string, code: string) {
  return createHmac('sha256', apiKey).update(`accounting-book:registration:${challengeId}:${email}:${code}`).digest('hex')
}

@Injectable()
export class RegistrationCodeService {
  private nextCleanup = 0

  constructor(private readonly db: DatabaseService) {}

  async send(email: string) {
    const config = registrationEmailConfig()
    const now = Date.now()
    if (now >= this.nextCleanup) {
      this.nextCleanup = now + validMinutes * 60_000
      await this.db.registrationCode.deleteMany({ where: { expiresAt: { lte: new Date(now) } } })
    }
    const registered = await this.db.user.findUnique({ where: { email }, select: { id: true } })
    if (registered) return { retryAfter: resendSeconds }

    const challengeId = randomUUID()
    const code = String(randomInt(10 ** registrationCodeLength)).padStart(registrationCodeLength, '0')
    const codeHash = hashCode(config.apiKey, email, challengeId, code)
    const sentAt = new Date(now)
    const expiresAt = new Date(now + validMinutes * 60_000)
    const canResendAt = new Date(now - resendSeconds * 1000)
    const reserved = await this.db.$queryRaw<{ challengeId: string }[]>`
      INSERT INTO "RegistrationCode" ("email", "challengeId", "codeHash", "sentAt", "expiresAt", "attempts")
      VALUES (${email}, ${challengeId}::uuid, ${codeHash}, ${sentAt}, ${expiresAt}, 0)
      ON CONFLICT ("email") DO UPDATE SET
        "challengeId" = EXCLUDED."challengeId", "codeHash" = EXCLUDED."codeHash",
        "sentAt" = EXCLUDED."sentAt", "expiresAt" = EXCLUDED."expiresAt", "attempts" = 0
      WHERE "RegistrationCode"."sentAt" <= ${canResendAt}
      RETURNING "challengeId"
    `
    if (!reserved.length) return { retryAfter: resendSeconds }

    try {
      await sendRegistrationEmail(config, email, code, challengeId, validMinutes)
    } catch (error) {
      await this.db.registrationCode.deleteMany({ where: { email, challengeId } })
      throw error
    }
    return { retryAfter: resendSeconds }
  }

  async consume(db: Prisma.TransactionClient, email: string, code: string) {
    const config = registrationEmailConfig()
    const [challenge] = await db.$queryRaw<{ challengeId: string; codeHash: string; expiresAt: Date; attempts: number }[]>`
      SELECT "challengeId", "codeHash", "expiresAt", "attempts" FROM "RegistrationCode" WHERE "email" = ${email} FOR UPDATE
    `
    if (!challenge || challenge.expiresAt.getTime() <= Date.now() || challenge.attempts >= maxAttempts) return false
    const candidate = hashCode(config.apiKey, email, challenge.challengeId, code)
    if (!timingSafeEqual(Buffer.from(candidate, 'hex'), Buffer.from(challenge.codeHash, 'hex'))) {
      await db.registrationCode.update({ where: { email }, data: { attempts: { increment: 1 } } })
      return false
    }
    // The account insertion shares this transaction, so a conflict leaves the code usable.
    await db.registrationCode.delete({ where: { email } })
    return true
  }
}
