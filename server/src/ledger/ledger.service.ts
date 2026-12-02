import { BadRequestException, ConflictException, Injectable } from '@nestjs/common'
import { Prisma } from '@prisma/client'
import { validateBackupData, type BackupData } from '../../../src/lib/backup'
import { requireMoney, requireUniqueIds, validateSavingsLedger } from '../../../src/lib/dataValidation'
import { formatLocalDateTime } from '../../../src/lib/dates'
import { parseFullLedger, type LedgerData } from '../../../src/lib/fullLedgerBackup'
import { calibrateOpeningDisposableBalance, createGeneralSavingsBucket, GENERAL_SAVINGS_BUCKET_ID } from '../../../src/domain/savings'
import { DatabaseService, lockUser } from '../database.service'
import { validate } from '../input'
import { asTransaction, transactionFields } from '../transactions/transactions.module'
import { bucketFields, movementFields, readBucket, readBudget, readCategoryBudget, readMoney, readMovement, readTemplate, rowCategory, templateFields, writeMoney } from './ledger-mappers'

@Injectable()
export class LedgerService {
  constructor(private readonly db: DatabaseService) {}

  write<T>(userId: string, operation: (tx: Prisma.TransactionClient) => Promise<T>) {
    return this.db.$transaction(async (tx) => {
      await lockUser(tx, userId)
      return operation(tx)
    }, { timeout: 30_000 })
  }

  bumpRevision(tx: Prisma.TransactionClient, userId: string) {
    return tx.user.update({ where: { id: userId }, data: { revision: { increment: 1 } } })
  }

  async ensureGeneral(tx: Prisma.TransactionClient, userId: string) {
    const existing = await tx.savingsBucket.findUnique({ where: { userId_id: { userId, id: GENERAL_SAVINGS_BUCKET_ID } } })
    if (existing) return existing
    const account = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { createdAt: true } })
    return tx.savingsBucket.create({ data: { userId, ...bucketFields(defaultBucket(account.createdAt)) } })
  }

  snapshot(userId: string) {
    return this.db.$transaction(async (tx) => {
      const [user, transactions, budgets, categoryBudgets, billTemplates, buckets, movements] = await Promise.all([
        tx.user.findUniqueOrThrow({ where: { id: userId } }),
        tx.transaction.findMany({ where: { userId }, orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }] }),
        tx.budget.findMany({ where: { userId }, orderBy: { month: 'desc' } }),
        tx.categoryBudget.findMany({ where: { userId }, orderBy: [{ month: 'desc' }, { category: 'asc' }] }),
        tx.billTemplate.findMany({ where: { userId }, orderBy: { id: 'asc' } }),
        tx.savingsBucket.findMany({ where: { userId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }),
        tx.savingsMovement.findMany({ where: { userId }, orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }] }),
      ])
      const storedBuckets = buckets.map(readBucket)
      const general = storedBuckets.find(({ id }) => id === GENERAL_SAVINGS_BUCKET_ID) ?? defaultBucket(user.createdAt)
      const savingsBuckets = [general, ...storedBuckets.filter(({ id }) => id !== GENERAL_SAVINGS_BUCKET_ID)]
      const data: LedgerData = {
        transactions: transactions.map(asTransaction), budgets: budgets.map(readBudget), categoryBudgets: categoryBudgets.map(readCategoryBudget),
        billTemplates: billTemplates.map(readTemplate), savingsBuckets, savingsMovements: movements.map(readMovement),
        openingDisposableBalance: readMoney(user.openingCents),
      }
      return { data, revision: user.revision }
    }, { isolationLevel: 'RepeatableRead', timeout: 15_000 })
  }

  calibrate(userId: string, value: unknown) {
    const desired = validate(() => requireMoney(value, '当前实际金额', false))
    return this.write(userId, async (tx) => {
      const [bills, movements] = await Promise.all([tx.transaction.findMany({ where: { userId } }), tx.savingsMovement.findMany({ where: { userId } })])
      const calibrated = calibrateOpeningDisposableBalance(bills.map(asTransaction), movements.map(readMovement), desired)
      const openingCents = writeMoney(validate(() => requireMoney(calibrated, '初始余额', false)))
      await tx.user.update({ where: { id: userId }, data: { openingCents, revision: { increment: 1 } } })
    })
  }

  async backupStatus(userId: string) {
    const { lastExportAt, lastExportRevision, revision } = await this.db.user.findUniqueOrThrow({ where: { id: userId } })
    return { lastExportAt, changes: revision - lastExportRevision }
  }

  recordExport(userId: string, value: unknown) {
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw new BadRequestException('备份版本无效')
    return this.write(userId, async (tx) => {
      const user = await tx.user.findUniqueOrThrow({ where: { id: userId } })
      if (value > user.revision) throw new BadRequestException('备份版本无效')
      if (value < user.lastExportRevision) return
      await tx.user.update({ where: { id: userId }, data: { lastExportAt: formatLocalDateTime(), lastExportRevision: value } })
    })
  }

  importCsv(userId: string, value: unknown) {
    if (!Array.isArray(value)) throw new BadRequestException('缺少账单列表')
    const rows = value.map((bill) => ({ userId, ...transactionFields(bill) }))
    validate(() => requireUniqueIds(rows, '账单'))
    return this.write(userId, async (tx) => {
      const { count: added } = await tx.transaction.createMany({ data: rows, skipDuplicates: true })
      if (added) await this.bumpRevision(tx, userId)
      return { added, skipped: rows.length - added }
    })
  }

  importBackup(userId: string, value: unknown, mode: unknown) {
    if (mode !== 'merge' && mode !== 'restore') throw new BadRequestException('导入方式无效')
    const data = validate(() => validateBackupData(value))
    return this.write(userId, async (tx) => {
      if (mode === 'restore') await this.clearBackupTables(tx, userId)
      await this.saveBackupRows(tx, userId, data)
      await tx.user.update({ where: { id: userId }, data: {
        revision: { increment: 1 }, ...(mode === 'restore' ? { openingCents: writeMoney(data.openingDisposableBalance) } : {}),
      } })
    })
  }

  importFull(userId: string, value: unknown) {
    const data = validate(() => parseFullLedger(value))
    return this.write(userId, async (tx) => {
      const [user, bills, budgets, categoryBudgets, templates, goals, movements] = await Promise.all([
        tx.user.findUniqueOrThrow({ where: { id: userId }, select: { openingCents: true } }),
        tx.transaction.count({ where: { userId } }), tx.budget.count({ where: { userId } }), tx.categoryBudget.count({ where: { userId } }),
        tx.billTemplate.count({ where: { userId } }), tx.savingsBucket.count({ where: { userId, kind: 'goal' } }), tx.savingsMovement.count({ where: { userId } }),
      ])
      if (user.openingCents !== 0n || bills || budgets || categoryBudgets || templates || goals || movements) {
        throw new ConflictException('完整账本只能迁移到空的云端账本')
      }
      await this.saveBackupRows(tx, userId, data)
      await tx.budget.createMany({ data: data.budgets.map(({ month, amount }) => ({ userId, month, amountCents: writeMoney(amount) })) })
      await tx.categoryBudget.createMany({ data: data.categoryBudgets.map(({ month, category, amount }) => ({ userId, month, category: rowCategory(category), amountCents: writeMoney(amount) })) })
      await tx.billTemplate.createMany({ data: data.billTemplates.map((template) => ({ userId, ...templateFields(template) })) })
      await tx.user.update({ where: { id: userId }, data: { openingCents: writeMoney(data.openingDisposableBalance), revision: { increment: 1 } } })
    })
  }

  clearAll(userId: string) {
    return this.write(userId, async (tx) => {
      await this.clearBackupTables(tx, userId)
      await tx.budget.deleteMany({ where: { userId } })
      await tx.categoryBudget.deleteMany({ where: { userId } })
      await tx.billTemplate.deleteMany({ where: { userId } })
      const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { revision: true } })
      await tx.user.update({ where: { id: userId }, data: { openingCents: 0n, lastExportAt: null, lastExportRevision: user.revision + 1, revision: { increment: 1 } } })
    })
  }

  private async clearBackupTables(tx: Prisma.TransactionClient, userId: string) {
    await tx.transaction.deleteMany({ where: { userId } })
    await tx.savingsBucket.deleteMany({ where: { userId } })
  }

  private async saveBackupRows(tx: Prisma.TransactionClient, userId: string, data: BackupData) {
    const bills = data.transactions.map((bill) => ({ userId, ...transactionFields(bill) }))
    const movements = data.savingsMovements.map((movement) => ({ userId, ...movementFields(movement) }))
    if (bills.length) {
      await tx.transaction.deleteMany({ where: { userId, id: { in: bills.map(({ id }) => id) } } })
      await tx.transaction.createMany({ data: bills })
    }
    for (const bucket of data.savingsBuckets) {
      const fields = bucketFields(bucket)
      await tx.savingsBucket.upsert({ where: { userId_id: { userId, id: fields.id } }, create: { userId, ...fields }, update: fields })
    }
    await this.ensureGeneral(tx, userId)
    if (movements.length) {
      await tx.savingsMovement.deleteMany({ where: { userId, id: { in: movements.map(({ id }) => id) } } })
      await tx.savingsMovement.createMany({ data: movements })
    }
    const [storedBuckets, storedMovements] = await Promise.all([tx.savingsBucket.findMany({ where: { userId } }), tx.savingsMovement.findMany({ where: { userId } })])
    validate(() => validateSavingsLedger(storedBuckets.map(readBucket), storedMovements.map(readMovement)))
  }
}

function defaultBucket(createdAt: Date) {
  return { ...createGeneralSavingsBucket(), createdAt: formatLocalDateTime(createdAt) }
}
