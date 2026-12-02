import { Body, Controller, Delete, Get, HttpCode, Module, Param, Post, Put, Query, UseGuards } from '@nestjs/common'
import { ApiBody, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger'
import { type Account, AuthModule, CurrentAccount, SessionGuard } from '../auth/auth.module'
import { object } from '../input'
import { BudgetsService } from './budgets.service'
import { LedgerService } from './ledger.service'
import { SavingsService } from './savings.service'
import { TemplatesService } from './templates.service'

@ApiTags('Ledger')
@ApiCookieAuth()
@UseGuards(SessionGuard)
@Controller('ledger')
class LedgerController {
  constructor(private readonly ledger: LedgerService) {}

  @Get()
  @ApiOperation({ summary: '读取个人账本快照和备份版本' })
  snapshot(@CurrentAccount() account: Account) { return this.ledger.snapshot(account.id) }

  @Put('opening-balance')
  @HttpCode(204)
  @ApiBody({ schema: { example: { amount: 1000 } } })
  calibrate(@CurrentAccount() account: Account, @Body() body: unknown) { return this.ledger.calibrate(account.id, object(body).amount) }

  @Get('backup-status')
  backupStatus(@CurrentAccount() account: Account) { return this.ledger.backupStatus(account.id) }

  @Put('backup-status')
  @HttpCode(204)
  @ApiBody({ schema: { example: { revision: 5 } } })
  recordExport(@CurrentAccount() account: Account, @Body() body: unknown) { return this.ledger.recordExport(account.id, object(body).revision) }

  @Post('import/csv')
  @HttpCode(200)
  @ApiOperation({ summary: '批量导入已解析的 CSV 账单，跳过现有 ID' })
  @ApiBody({ schema: { example: { transactions: [{ id: 'csv-1', type: 'expense', amount: 25.5, category: '餐饮', note: '', occurredAt: '2026-12-01', includeInBudget: true }] } } })
  importCsv(@CurrentAccount() account: Account, @Body() body: unknown) { return this.ledger.importCsv(account.id, object(body).transactions) }

  @Post('import/backup')
  @HttpCode(204)
  @ApiBody({ schema: { example: { mode: 'restore', data: { transactions: [], savingsBuckets: [], savingsMovements: [], openingDisposableBalance: 1000 } } } })
  importBackup(@CurrentAccount() account: Account, @Body() body: unknown) {
    const { data, mode } = object(body)
    return this.ledger.importBackup(account.id, data, mode)
  }

  @Post('import/full')
  @HttpCode(204)
  @ApiOperation({ summary: '把完整备份迁入空云端账本' })
  @ApiBody({ schema: { example: { format: 'accounting-book-full', version: 1, transactions: [], savingsBuckets: [], savingsMovements: [], openingDisposableBalance: 1000, budgets: [], categoryBudgets: [], billTemplates: [] } } })
  importFull(@CurrentAccount() account: Account, @Body() body: unknown) { return this.ledger.importFull(account.id, body) }

  @Delete()
  @HttpCode(204)
  @ApiOperation({ summary: '清空当前账号的账本' })
  clear(@CurrentAccount() account: Account) { return this.ledger.clearAll(account.id) }
}

@ApiTags('Budgets')
@ApiCookieAuth()
@UseGuards(SessionGuard)
@Controller('budgets')
class BudgetsController {
  constructor(private readonly budgets: BudgetsService) {}

  @Put('monthly')
  @HttpCode(204)
  @ApiBody({ schema: { example: { month: '2026-12', amount: 3500 } } })
  save(@CurrentAccount() account: Account, @Body() body: unknown) { return this.budgets.save(account.id, body) }

  @Post('monthly/:month/inherit')
  @HttpCode(204)
  inherit(@CurrentAccount() account: Account, @Param('month') month: string) { return this.budgets.inherit(account.id, month) }

  @Delete('monthly/:month')
  @HttpCode(204)
  delete(@CurrentAccount() account: Account, @Param('month') month: string) { return this.budgets.delete(account.id, month) }

  @Put('categories')
  @HttpCode(204)
  @ApiBody({ schema: { example: { mode: 'create', budget: { month: '2026-12', category: '餐饮', amount: 500 } } } })
  saveCategory(@CurrentAccount() account: Account, @Body() body: unknown) {
    const { budget, mode } = object(body)
    return this.budgets.saveCategory(account.id, budget, mode)
  }

  @Delete('categories/:month')
  @HttpCode(204)
  deleteCategory(@CurrentAccount() account: Account, @Param('month') month: string, @Query('category') category: unknown) {
    return this.budgets.deleteCategory(account.id, month, category)
  }
}

@ApiTags('Savings')
@ApiCookieAuth()
@UseGuards(SessionGuard)
@Controller('savings')
class SavingsController {
  constructor(private readonly savings: SavingsService) {}

  @Put('buckets')
  @HttpCode(204)
  @ApiBody({ schema: { example: { id: 'goal-1', kind: 'goal', name: '电脑', targetAmount: 4000, targetDate: null, createdAt: '2026-12-01', status: 'active' } } })
  saveBucket(@CurrentAccount() account: Account, @Body() body: unknown) { return this.savings.saveBucket(account.id, body) }

  @Put('movements')
  @HttpCode(204)
  @ApiBody({ schema: { example: { id: 'save-1', bucketId: 'goal-1', type: 'deposit', amount: 20, occurredAt: '2026-12-01', note: '' } } })
  saveMovement(@CurrentAccount() account: Account, @Body() body: unknown) { return this.savings.saveMovement(account.id, body) }

  @Delete('movements')
  @HttpCode(204)
  deleteMovement(@CurrentAccount() account: Account, @Query('id') id: unknown) { return this.savings.deleteMovement(account.id, id) }
}

@ApiTags('Templates')
@ApiCookieAuth()
@UseGuards(SessionGuard)
@Controller('templates')
class TemplatesController {
  constructor(private readonly templates: TemplatesService) {}

  @Put()
  @HttpCode(204)
  @ApiBody({ schema: { example: { mode: 'create', template: { id: 'rent', name: '房租', type: 'expense', amount: 2000, category: '住房', note: '', includeInBudget: false, reminder: { frequency: 'monthly', startDate: '2026-12-01', paused: false } } } } })
  save(@CurrentAccount() account: Account, @Body() body: unknown) {
    const { template, mode } = object(body)
    return this.templates.save(account.id, template, mode)
  }

  @Delete()
  @HttpCode(204)
  delete(@CurrentAccount() account: Account, @Query('id') id: unknown) { return this.templates.delete(account.id, id) }

  @Put('reminder/pause')
  @HttpCode(204)
  @ApiBody({ schema: { example: { id: 'rent', paused: true } } })
  pause(@CurrentAccount() account: Account, @Body() body: unknown) {
    const { id, paused } = object(body)
    return this.templates.pause(account.id, id, paused)
  }

  @Post('reminder/skip')
  @HttpCode(204)
  @ApiBody({ schema: { example: { id: 'rent', date: '2026-12-01' } } })
  skip(@CurrentAccount() account: Account, @Body() body: unknown) {
    const { id, date } = object(body)
    return this.templates.handleReminder(account.id, id, date)
  }

  @Post('reminder/confirm')
  @HttpCode(204)
  @ApiBody({ schema: { example: { id: 'rent', date: '2026-12-01', transaction: { id: 'bill-1', type: 'expense', amount: 2000, category: '住房', note: '', occurredAt: '2026-12-01', includeInBudget: false } } } })
  confirm(@CurrentAccount() account: Account, @Body() body: unknown) {
    const { id, date, transaction } = object(body)
    return this.templates.handleReminder(account.id, id, date, object(transaction))
  }
}

@Module({
  imports: [AuthModule],
  controllers: [LedgerController, BudgetsController, SavingsController, TemplatesController],
  providers: [LedgerService, BudgetsService, SavingsService, TemplatesService],
})
export class LedgerModule {}
