import { BadRequestException, Body, ConflictException, Controller, Delete, Get, Header, HttpCode, Injectable, Module, NotFoundException, Param, Patch, Post, Query, UseGuards } from '@nestjs/common'
import { ApiBody, ApiCookieAuth, ApiCreatedResponse, ApiOkResponse, ApiProperty, ApiQuery, ApiTags } from '@nestjs/swagger'
import { Prisma, type Transaction as TransactionRow } from '@prisma/client'
import type { Transaction } from '../../../src/domain/transaction'
import { validateTransaction } from '../../../src/lib/dataValidation'
import { getMonthEndDate, isSupportedOccurredAt } from '../../../src/lib/dates'
import { fromCents, toCents } from '../../../src/lib/money'
import { type Account, AuthModule, CurrentAccount, SessionGuard } from '../auth/auth.module'
import { DatabaseService, lockUser } from '../database.service'
import { object, stringField, validate } from '../input'

export class TransactionDto {
  @ApiProperty({ example: '40148e71-a0c9-41a3-be37-4cbb1b64cb40' }) id!: string
  @ApiProperty({ enum: ['income', 'expense'] }) type!: Transaction['type']
  @ApiProperty({ type: 'integer', minimum: 1, example: 2505, description: '金额（分）' }) amountCents!: number
  @ApiProperty({ example: '餐饮' }) category!: string
  @ApiProperty({ example: '午饭' }) note!: string
  @ApiProperty({ example: '2026-12-01 12:30:00', description: 'YYYY-MM-DD 或 YYYY-MM-DD HH:mm:ss' }) occurredAt!: string
  @ApiProperty({ example: true }) includeInBudget!: boolean
}

class TransactionListDto {
  @ApiProperty({ type: [TransactionDto] }) items!: TransactionDto[]
  @ApiProperty() total!: number
  @ApiProperty() page!: number
  @ApiProperty() pageSize!: number
}

export function asTransaction(row: TransactionRow): Transaction {
  const { id, type, amountCents, category, note, occurredAt, includeInBudget } = row
  return { id, type, amount: fromCents(Number(amountCents)), category, note, occurredAt, includeInBudget }
}

function asDto(row: TransactionRow): TransactionDto {
  const { id, type, amountCents, category, note, occurredAt, includeInBudget } = row
  return { id, type, amountCents: Number(amountCents), category, note, occurredAt, includeInBudget }
}

export function transactionFields(value: unknown) {
  const tx = validate(() => validateTransaction(value))
  return {
    id: stringField(tx.id, '账单 ID', 200), type: tx.type, amountCents: BigInt(toCents(tx.amount)),
    category: stringField(tx.category, '分类', 200), note: stringField(tx.note, '备注', 4000, true),
    occurredAt: tx.occurredAt, includeInBudget: tx.includeInBudget,
  }
}

function fromDto(body: Record<string, unknown>) {
  const { amountCents } = body
  if (typeof amountCents !== 'number' || !Number.isSafeInteger(amountCents) || amountCents <= 0) throw new BadRequestException('金额必须是大于 0 的整数分')
  return { ...transactionFields({ ...body, amount: fromCents(amountCents) }), amountCents: BigInt(amountCents) }
}

function positiveInt(value: unknown, fallback: number, max: number) {
  if (value === undefined) return fallback
  if (typeof value !== 'string' || !/^\d+$/.test(value) || Number(value) < 1 || Number(value) > max) throw new BadRequestException('分页参数无效')
  return Number(value)
}

@Injectable()
class TransactionsService {
  constructor(private readonly db: DatabaseService) {}

  async list(userId: string, query: Record<string, unknown>): Promise<TransactionListDto> {
    const { month, type, category, scope } = query
    const page = positiveInt(query.page, 1, 1_000_000)
    const pageSize = positiveInt(query.pageSize, 50, 200)
    const where: Prisma.TransactionWhereInput = { userId }
    if (month !== undefined) {
      if (typeof month !== 'string' || !isSupportedOccurredAt(`${month}-01`)) throw new BadRequestException('月份无效')
      where.occurredAt = { gte: `${month}-01`, lte: `${getMonthEndDate(month)} 23:59:59` }
    }
    if (type !== undefined) {
      if (type !== 'income' && type !== 'expense') throw new BadRequestException('账单收支类型无效')
      where.type = type
    }
    if (category !== undefined) where.category = stringField(category, '分类', 200)
    if (scope === 'daily') where.OR = [{ type: 'income' }, { includeInBudget: true }]
    else if (scope !== undefined && scope !== 'all') throw new BadRequestException('消费范围无效')
    const [rows, total] = await this.db.$transaction([
      this.db.transaction.findMany({ where, orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * pageSize, take: pageSize }),
      this.db.transaction.count({ where }),
    ], { isolationLevel: 'RepeatableRead' })
    return { items: rows.map(asDto), total, page, pageSize }
  }

  async get(userId: string, id: string) {
    const row = await this.db.transaction.findUnique({ where: { userId_id: { userId, id } } })
    if (!row) throw new NotFoundException('账单不存在')
    return asDto(row)
  }

  async create(userId: string, body: unknown) {
    const data = fromDto(object(body))
    return this.db.$transaction(async (db) => {
      await lockUser(db, userId)
      const existing = await db.transaction.findUnique({ where: { userId_id: { userId, id: data.id } } })
      if (existing) {
        const same = Object.entries(data).every(([key, value]) => existing[key as keyof typeof data] === value)
        if (!same) throw new ConflictException('该账单 ID 已存在')
        return asDto(existing)
      }
      await db.user.update({ where: { id: userId }, data: { revision: { increment: 1 } } })
      return asDto(await db.transaction.create({ data: { ...data, userId } }))
    })
  }

  async update(userId: string, id: string, body: unknown) {
    const patch = object(body)
    return this.db.$transaction(async (db) => {
      await lockUser(db, userId)
      const where = { userId_id: { userId, id } }
      const row = await db.transaction.findUnique({ where })
      if (!row) throw new NotFoundException('账单不存在')
      const data = fromDto({ ...asDto(row), ...patch, id })
      await db.user.update({ where: { id: userId }, data: { revision: { increment: 1 } } })
      return asDto(await db.transaction.update({ where, data }))
    })
  }

  async delete(userId: string, id: string) {
    await this.db.$transaction(async (db) => {
      await lockUser(db, userId)
      const { count } = await db.transaction.deleteMany({ where: { userId, id } })
      if (!count) throw new NotFoundException('账单不存在')
      await db.user.update({ where: { id: userId }, data: { revision: { increment: 1 } } })
    })
  }
}

@ApiTags('Transactions')
@ApiCookieAuth()
@UseGuards(SessionGuard)
@Controller('transactions')
class TransactionsController {
  constructor(private readonly transactions: TransactionsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiQuery({ name: 'month', required: false, example: '2026-12' })
  @ApiQuery({ name: 'type', required: false, enum: ['income', 'expense'] })
  @ApiQuery({ name: 'scope', required: false, enum: ['all', 'daily'] })
  @ApiQuery({ name: 'category', required: false })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'pageSize', required: false, type: Number })
  @ApiOkResponse({ type: TransactionListDto })
  list(@CurrentAccount() account: Account, @Query() query: Record<string, unknown>) {
    return this.transactions.list(account.id, query)
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: TransactionDto })
  get(@CurrentAccount() account: Account, @Param('id') id: string) {
    return this.transactions.get(account.id, id)
  }

  @Post()
  @ApiBody({ type: TransactionDto })
  @ApiCreatedResponse({ type: TransactionDto })
  create(@CurrentAccount() account: Account, @Body() body: unknown) {
    return this.transactions.create(account.id, body)
  }

  @Patch(':id')
  @ApiBody({ schema: { type: 'object', example: { amountCents: 2850, note: '午饭和饮料' } } })
  @ApiOkResponse({ type: TransactionDto })
  update(@CurrentAccount() account: Account, @Param('id') id: string, @Body() body: unknown) {
    return this.transactions.update(account.id, id, body)
  }

  @Delete(':id')
  @HttpCode(204)
  delete(@CurrentAccount() account: Account, @Param('id') id: string) {
    return this.transactions.delete(account.id, id)
  }
}

@Module({ imports: [AuthModule], controllers: [TransactionsController], providers: [TransactionsService] })
export class TransactionsModule {}
