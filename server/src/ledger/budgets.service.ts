import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common'
import { isSupportedOccurredAt, shiftMonth } from '../../../src/lib/dates'
import { validateBudget, validateCategoryBudget } from '../../../src/lib/fullLedgerBackup'
import { validate } from '../input'
import { rowCategory, writeMoney } from './ledger-mappers'
import { LedgerService } from './ledger.service'

function monthKey(value: unknown) {
  if (typeof value !== 'string' || !isSupportedOccurredAt(`${value}-01`)) throw new BadRequestException('预算月份无效')
  return value
}

@Injectable()
export class BudgetsService {
  constructor(private readonly ledger: LedgerService) {}

  save(userId: string, value: unknown) {
    const { month, amount } = validate(() => validateBudget(value))
    const amountCents = writeMoney(amount)
    return this.ledger.write(userId, async (tx) => {
      await tx.budget.upsert({ where: { userId_month: { userId, month } }, create: { userId, month, amountCents }, update: { amountCents } })
    })
  }

  inherit(userId: string, value: unknown) {
    const month = monthKey(value)
    return this.ledger.write(userId, async (tx) => {
      const previousMonth = shiftMonth(month, -1)
      const [existing, previous] = await Promise.all([
        tx.budget.findUnique({ where: { userId_month: { userId, month } } }),
        tx.budget.findUnique({ where: { userId_month: { userId, month: previousMonth } } }),
      ])
      if (existing) throw new ConflictException('这个月已经设置预算，请直接修改金额')
      if (!previous) throw new NotFoundException('上月尚未设置预算')
      await tx.budget.create({ data: { userId, month, amountCents: previous.amountCents } })
    })
  }

  async delete(userId: string, value: unknown) {
    const month = monthKey(value)
    await this.ledger.write(userId, async (tx) => { await tx.budget.deleteMany({ where: { userId, month } }) })
  }

  saveCategory(userId: string, value: unknown, mode: unknown) {
    if (mode !== 'create' && mode !== 'edit') throw new BadRequestException('预算保存方式无效')
    const { month, category: rawCategory, amount } = validate(() => validateCategoryBudget(value))
    const category = rowCategory(rawCategory)
    const amountCents = writeMoney(amount)
    return this.ledger.write(userId, async (tx) => {
      const where = { userId_month_category: { userId, month, category } }
      const previous = await tx.categoryBudget.findUnique({ where })
      if (mode === 'create' && previous) throw new ConflictException('本月已设置该分类的预算，请直接编辑')
      if (mode === 'edit' && !previous) throw new NotFoundException('该分类预算已删除')
      await tx.categoryBudget.upsert({ where, create: { userId, month, category, amountCents }, update: { amountCents } })
    })
  }

  async deleteCategory(userId: string, value: unknown, rawCategory: unknown) {
    const month = monthKey(value)
    const category = rowCategory(rawCategory)
    await this.ledger.write(userId, async (tx) => { await tx.categoryBudget.deleteMany({ where: { userId, month, category } }) })
  }
}
