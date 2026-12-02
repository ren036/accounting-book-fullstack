import { ConflictException, Injectable } from '@nestjs/common'
import type { Prisma } from '@prisma/client'
import { randomUUID } from 'node:crypto'
import { GENERAL_SAVINGS_BUCKET_ID, getBucketBalance, type SavingsBucket } from '../../../src/domain/savings'
import { validateBucket, validateMovement, validateSavingsLedger } from '../../../src/lib/dataValidation'
import { formatLocalDateTime } from '../../../src/lib/dates'
import { validate } from '../input'
import { bucketFields, movementFields, readBucket, readMovement, rowId } from './ledger-mappers'
import { LedgerService } from './ledger.service'

@Injectable()
export class SavingsService {
  constructor(private readonly ledger: LedgerService) {}

  saveBucket(userId: string, value: unknown) {
    const bucket = validate(() => validateBucket(value))
    const fields = bucketFields(bucket)
    return this.ledger.write(userId, async (tx) => {
      const where = { userId_id: { userId, id: fields.id } }
      const previous = await tx.savingsBucket.findUnique({ where })
      if (previous && previous.kind !== bucket.kind) throw new ConflictException('不能修改储蓄类型')
      if (previous && previous.status !== 'active' && previous.status !== bucket.status) throw new ConflictException('已结束的专项不能修改状态')
      if (!previous && bucket.status !== 'active') throw new ConflictException('新建专项必须为存钱中')
      if (previous?.status === 'active' && bucket.status === 'cancelled') {
        const movements = (await tx.savingsMovement.findMany({ where: { userId, bucketId: bucket.id } })).map(readMovement)
        const amount = getBucketBalance(movements, bucket.id)
        const occurredAt = movements.reduce((latest, movement) => movement.occurredAt > latest ? movement.occurredAt : latest, formatLocalDateTime())
        if (amount > 0) await tx.savingsMovement.create({ data: { userId, ...movementFields({
          id: randomUUID(), bucketId: bucket.id, type: 'withdrawal', amount, occurredAt, note: '取消专项自动退回',
        }) } })
      }
      await tx.savingsBucket.upsert({ where, create: { userId, ...fields }, update: fields })
      await this.ledger.bumpRevision(tx, userId)
    })
  }

  saveMovement(userId: string, value: unknown) {
    const movement = validate(() => validateMovement(value))
    const fields = movementFields(movement)
    return this.ledger.write(userId, async (tx) => {
      const bucket = movement.bucketId === GENERAL_SAVINGS_BUCKET_ID
        ? await this.ledger.ensureGeneral(tx, userId)
        : await tx.savingsBucket.findUnique({ where: { userId_id: { userId, id: movement.bucketId } } })
      if (!bucket || bucket.status !== 'active') throw new ConflictException('已结束或不存在的专项不能存取')
      const where = { userId_id: { userId, id: fields.id } }
      const previous = await tx.savingsMovement.findUnique({ where })
      if (previous && previous.bucketId !== bucket.id) throw new ConflictException('不能修改流水所属储蓄')
      await this.changeMovements(tx, userId, readBucket(bucket), () => tx.savingsMovement.upsert({ where, create: { userId, ...fields }, update: fields }))
    })
  }

  deleteMovement(userId: string, value: unknown) {
    const id = rowId(value)
    return this.ledger.write(userId, async (tx) => {
      const where = { userId_id: { userId, id } }
      const movement = await tx.savingsMovement.findUnique({ where, include: { bucket: true } })
      if (!movement) return
      if (movement.bucket.status !== 'active') throw new ConflictException('已结束的专项不能删除流水')
      await this.changeMovements(tx, userId, readBucket(movement.bucket), () => tx.savingsMovement.delete({ where }))
    })
  }

  private async changeMovements(tx: Prisma.TransactionClient, userId: string, bucket: SavingsBucket, change: () => Promise<unknown>) {
    const read = async () => (await tx.savingsMovement.findMany({ where: { userId, bucketId: bucket.id } })).map(readMovement)
    const previousBalance = bucket.targetAmount ? getBucketBalance(await read(), bucket.id) : 0
    await change()
    const movements = await read()
    validate(() => validateSavingsLedger([bucket], movements))
    const balance = getBucketBalance(movements, bucket.id)
    if (bucket.targetAmount && balance > bucket.targetAmount && balance > previousBalance) throw new ConflictException('变更后将超过专项目标金额')
    await this.ledger.bumpRevision(tx, userId)
  }
}
