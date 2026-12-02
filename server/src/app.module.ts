import { Controller, Get, Module, ServiceUnavailableException } from '@nestjs/common'
import { ApiOkResponse, ApiTags } from '@nestjs/swagger'
import { AuthModule } from './auth/auth.module'
import { DatabaseModule, DatabaseService } from './database.service'
import { LedgerModule } from './ledger/ledger.module'
import { TransactionsModule } from './transactions/transactions.module'

@ApiTags('Health')
@Controller('health')
class HealthController {
  constructor(private readonly db: DatabaseService) {}

  @Get()
  @ApiOkResponse({ schema: { example: { status: 'ok' } } })
  async check() {
    try {
      await this.db.$queryRaw`SELECT 1`
      return { status: 'ok' }
    } catch {
      throw new ServiceUnavailableException('Database is unavailable')
    }
  }
}

@Module({ imports: [DatabaseModule, AuthModule, TransactionsModule, LedgerModule], controllers: [HealthController] })
export class AppModule {}
