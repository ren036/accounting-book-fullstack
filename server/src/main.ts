import 'dotenv/config'
import 'reflect-metadata'
import { NestFactory } from '@nestjs/core'
import type { NestExpressApplication } from '@nestjs/platform-express'
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger'
import type { NextFunction, Request, Response } from 'express'
import { AppModule } from './app.module'

export async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false })
  app.use('/api/v1', (_request: Request, response: Response, next: NextFunction) => {
    response.setHeader('Cache-Control', 'no-store')
    next()
  })
  app.useBodyParser('json', { limit: '12mb' })
  if (process.env.NODE_ENV === 'production') {
    const origin = new URL(process.env.PUBLIC_ORIGIN ?? '')
    if (origin.origin !== process.env.PUBLIC_ORIGIN || origin.protocol !== 'https:') throw new Error('PUBLIC_ORIGIN must be an HTTPS origin')
    app.set('trust proxy', 1)
  }
  app.setGlobalPrefix('api/v1')
  app.enableShutdownHooks()
  if (process.env.NODE_ENV !== 'production') {
    const config = new DocumentBuilder().setTitle('记账本 API').setVersion('1.0').addCookieAuth('accounting_session').build()
    SwaggerModule.setup('api/docs', app, () => SwaggerModule.createDocument(app, config))
  }
  await app.listen(Number(process.env.PORT ?? 3000), process.env.HOST ?? '127.0.0.1')
  return app
}

if (require.main === module) void bootstrap()
