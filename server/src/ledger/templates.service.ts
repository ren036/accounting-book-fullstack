import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common'
import { dueReminderDate } from '../../../src/domain/templates'
import { todayInputValue } from '../../../src/lib/dates'
import { validateBillTemplate } from '../../../src/lib/fullLedgerBackup'
import { object, validate } from '../input'
import { transactionFields } from '../transactions/transactions.module'
import { readTemplate, rowId, templateFields } from './ledger-mappers'
import { LedgerService } from './ledger.service'

@Injectable()
export class TemplatesService {
  constructor(private readonly ledger: LedgerService) {}

  save(userId: string, value: unknown, mode: unknown) {
    if (mode !== 'create' && mode !== 'edit') throw new BadRequestException('模板保存方式无效')
    const template = validate(() => validateBillTemplate({ ...object(value), lastHandledDate: null }))
    return this.ledger.write(userId, async (tx) => {
      const where = { userId_id: { userId, id: rowId(template.id) } }
      const previous = await tx.billTemplate.findUnique({ where })
      if (mode === 'edit' && !previous) throw new NotFoundException('该模板已删除')
      if (mode === 'create' && previous) throw new ConflictException('该模板已存在')
      const data = templateFields({ ...template, lastHandledDate: previous?.lastHandledDate ?? null })
      if (data.frequency && previous?.frequency) data.paused = previous.paused
      await tx.billTemplate.upsert({ where, create: { userId, ...data }, update: data })
    })
  }

  pause(userId: string, value: unknown, paused: unknown) {
    const id = rowId(value)
    if (typeof paused !== 'boolean') throw new BadRequestException('暂停状态无效')
    return this.ledger.write(userId, async (tx) => {
      const { count } = await tx.billTemplate.updateMany({ where: { userId, id, frequency: { not: null } }, data: { paused } })
      if (!count) throw new NotFoundException('该模板没有周期提醒')
    })
  }

  delete(userId: string, value: unknown) {
    const id = rowId(value)
    return this.ledger.write(userId, async (tx) => { await tx.billTemplate.deleteMany({ where: { userId, id } }) })
  }

  handleReminder(userId: string, value: unknown, date: unknown, bill?: unknown) {
    const id = rowId(value)
    const fields = bill === undefined ? null : transactionFields(bill)
    const today = todayInputValue()
    if (fields && fields.occurredAt.slice(0, 10) > today) throw new BadRequestException('请选择今天或更早的入账日期')
    return this.ledger.write(userId, async (tx) => {
      const where = { userId_id: { userId, id } }
      const template = await tx.billTemplate.findUnique({ where })
      if (typeof date !== 'string' || !template || dueReminderDate(readTemplate(template), today) !== date) {
        throw new ConflictException('这期提醒已处理、暂停或变更，请返回模板列表')
      }
      if (fields) {
        const existing = await tx.transaction.findUnique({ where: { userId_id: { userId, id: fields.id } } })
        if (existing) throw new ConflictException('该账单 ID 已存在')
        await tx.transaction.create({ data: { userId, ...fields } })
        await this.ledger.bumpRevision(tx, userId)
      }
      await tx.billTemplate.update({ where, data: { lastHandledDate: date } })
    })
  }
}
