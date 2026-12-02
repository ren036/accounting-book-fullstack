import { BadRequestException, Body, CanActivate, ConflictException, Controller, createParamDecorator, Delete, ExecutionContext, ForbiddenException, Get, Header, HttpCode, HttpException, Injectable, Module, Post, Put, Req, Res, UnauthorizedException, UseGuards } from '@nestjs/common'
import { ApiAcceptedResponse, ApiBadRequestResponse, ApiBody, ApiConflictResponse, ApiCookieAuth, ApiCreatedResponse, ApiNoContentResponse, ApiTags } from '@nestjs/swagger'
import { Prisma } from '@prisma/client'
import { createHash, randomBytes } from 'node:crypto'
import type { Request, Response } from 'express'
import { isNewAccountPassword, isRegistrationCode, minimumPasswordLength, normalizeRegistrationEmail, registrationCodeLength } from '../../../src/domain/account'
import { DatabaseService, lockUser } from '../database.service'
import { object } from '../input'
import { hashPassword, normalizeUsername, passwordMatches } from './password'
import { RegistrationCodeService } from './registration-code.service'

const sessionLifetime = 7 * 24 * 60 * 60 * 1000
const sessionCookie = 'accounting_session'
type Account = { id: string; username: string }
type AccountRequest = Request & { account: Account }

function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

function newSession() {
  const token = randomBytes(32).toString('hex')
  return { token, data: { tokenHash: hashToken(token), expiresAt: new Date(Date.now() + sessionLifetime) } }
}

function readToken(request: Request) {
  const cookie = request.headers.cookie?.split(';').map((value) => value.trim()).find((value) => value.startsWith(`${sessionCookie}=`))
  const token = cookie?.slice(sessionCookie.length + 1)
  return token && /^[a-f0-9]{64}$/.test(token) ? token : null
}

function cookieOptions() {
  return { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax' as const, path: '/api' }
}

function startSession(response: Response, session: { token: string; account: Account }) {
  response.cookie(sessionCookie, session.token, { ...cookieOptions(), maxAge: sessionLifetime })
  return session.account
}

export function assertWriteOrigin(request: Request) {
  const allowed = new Set([process.env.PUBLIC_ORIGIN ?? 'http://localhost:5173'])
  if (process.env.NODE_ENV !== 'production') allowed.add(`http://localhost:${process.env.PORT ?? 3000}`)
  if (!request.headers.origin || !allowed.has(request.headers.origin)) throw new ForbiddenException('请求来源未获授权')
}

@Injectable()
class AuthService {
  private readonly attempts = new Map<string, { count: number; until: number }>()
  private nextCleanup = 0

  constructor(private readonly db: DatabaseService, private readonly registrationCodes: RegistrationCodeService) {}

  private limitAttempts(key: string, limit: number, message: string) {
    const now = Date.now()
    if (now >= this.nextCleanup) {
      for (const [expiredKey, attempt] of this.attempts) if (attempt.until <= now) this.attempts.delete(expiredKey)
      this.nextCleanup = now + 60_000
    }
    const attempt = this.attempts.get(key)
    const active = attempt && attempt.until > now ? attempt : { count: 0, until: now + 60_000 }
    if (active.count >= limit || (!attempt && this.attempts.size >= 10_000)) throw new HttpException(message, 429)
    active.count++
    this.attempts.set(key, active)
  }

  sendRegistrationCode(value: unknown, ip: string) {
    this.limitAttempts(`email-code:${ip}`, 5, '验证码请求过多，请稍后重试')
    const email = normalizeRegistrationEmail(object(value).email)
    if (!email) throw new BadRequestException('请输入有效的邮箱地址')
    return this.registrationCodes.send(email)
  }

  async register(value: unknown, ip: string) {
    this.limitAttempts(`register:${ip}`, 5, '注册尝试过多，请稍后重试')
    const { username: rawUsername, password, email: rawEmail, code } = object(value)
    const username = normalizeUsername(rawUsername)
    const email = normalizeRegistrationEmail(rawEmail)
    if (!username) throw new BadRequestException('用户名须为 3–80 个字符，仅可使用英文字母、数字、下划线、点或连字符，且须以字母或数字开头')
    if (!isNewAccountPassword(password)) throw new BadRequestException(`密码至少需要 ${minimumPasswordLength} 个字符`)
    if (!email) throw new BadRequestException('请输入有效的邮箱地址')
    if (!isRegistrationCode(code)) throw new BadRequestException(`请输入 ${registrationCodeLength} 位邮箱验证码`)

    const session = newSession()
    const passwordHash = await hashPassword(password)
    try {
      const account = await this.db.$transaction(async (db) => {
        if (!(await this.registrationCodes.consume(db, email, code))) return null
        return db.user.create({
          data: { username, email, passwordHash, sessions: { create: session.data } },
          select: { id: true, username: true },
        })
      })
      if (!account) throw new BadRequestException('验证码错误或已失效，请核对验证码或重新发送')
      return { token: session.token, account }
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('该用户名或邮箱已被使用，请更换')
      }
      throw error
    }
  }

  async login(value: unknown, ip: string) {
    this.limitAttempts(`login:${ip}`, 8, '登录尝试过多，请稍后重试')
    const { username: rawUsername, password } = object(value)
    const username = normalizeUsername(rawUsername)
    if (!username || typeof password !== 'string' || !password) throw new UnauthorizedException('账号或密码错误')
    const user = await this.db.user.findUnique({ where: { username } })
    if (!(await passwordMatches(password, user?.passwordHash)) || !user) throw new UnauthorizedException('账号或密码错误')
    const session = newSession()
    await this.db.$transaction(async (db) => {
      await lockUser(db, user.id)
      // The password may have changed while the incoming password was being verified.
      const current = await db.user.findUnique({ where: { id: user.id }, select: { passwordHash: true } })
      if (current?.passwordHash !== user.passwordHash) throw new UnauthorizedException('账号或密码错误')
      await db.session.deleteMany({ where: { userId: user.id, expiresAt: { lte: new Date() } } })
      await db.session.create({ data: { userId: user.id, ...session.data } })
    })
    return { token: session.token, account: { id: user.id, username: user.username } }
  }

  async getAccount(request: Request) {
    const token = readToken(request)
    if (!token) throw new UnauthorizedException('请先登录')
    const session = await this.db.session.findUnique({
      where: { tokenHash: hashToken(token) },
      select: { expiresAt: true, user: { select: { id: true, username: true } } },
    })
    if (!session || session.expiresAt.getTime() <= Date.now()) throw new UnauthorizedException('请重新登录')
    return session.user
  }

  private async verifyCurrentPassword(userId: string, password: unknown) {
    if (typeof password !== 'string' || !password) throw new BadRequestException('请输入当前密码')
    const user = await this.db.user.findUnique({ where: { id: userId }, select: { passwordHash: true } })
    if (!user) throw new UnauthorizedException('请重新登录')
    if (!(await passwordMatches(password, user.passwordHash))) throw new BadRequestException('当前密码不正确')
    return user.passwordHash
  }

  private async requireActiveSession(db: Prisma.TransactionClient, userId: string, tokenHash: string) {
    const session = await db.session.findUnique({ where: { tokenHash }, select: { userId: true, expiresAt: true } })
    if (session?.userId !== userId || session.expiresAt.getTime() <= Date.now()) throw new UnauthorizedException('请重新登录')
  }

  async changePassword(userId: string, request: Request, value: unknown) {
    const token = readToken(request)
    if (!token) throw new UnauthorizedException('请重新登录')
    this.limitAttempts(`password:${userId}`, 8, '修改密码尝试过多，请稍后重试')

    const { currentPassword, newPassword } = object(value)
    if (!isNewAccountPassword(newPassword)) throw new BadRequestException(`新密码至少需要 ${minimumPasswordLength} 个字符`)
    const currentHash = await this.verifyCurrentPassword(userId, currentPassword)
    const tokenHash = hashToken(token)
    const passwordHash = await hashPassword(newPassword)
    await this.db.$transaction(async (db) => {
      const updated = await db.user.updateMany({ where: { id: userId, passwordHash: currentHash }, data: { passwordHash } })
      if (!updated.count) throw new ConflictException('密码已被修改，请确认当前密码后重试')
      await this.requireActiveSession(db, userId, tokenHash)
      await db.session.deleteMany({ where: { userId, tokenHash: { not: tokenHash } } })
    })
  }

  async deleteAccount(userId: string, request: Request, value: unknown) {
    const token = readToken(request)
    if (!token) throw new UnauthorizedException('请重新登录')
    this.limitAttempts(`delete-account:${userId}`, 8, '注销尝试过多，请稍后重试')

    const passwordHash = await this.verifyCurrentPassword(userId, object(value).password)
    await this.db.$transaction(async (db) => {
      await lockUser(db, userId)
      await this.requireActiveSession(db, userId, hashToken(token))
      const deleted = await db.user.deleteMany({ where: { id: userId, passwordHash } })
      if (!deleted.count) throw new ConflictException('密码已被修改，请确认当前密码后重试')
    }, { timeout: 30_000 })
  }

  async logout(request: Request) {
    const token = readToken(request)
    if (token) await this.db.session.deleteMany({ where: { tokenHash: hashToken(token) } })
  }
}

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AccountRequest>()
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) assertWriteOrigin(request)
    request.account = await this.auth.getAccount(request)
    return true
  }
}

export const CurrentAccount = createParamDecorator((_, context: ExecutionContext) => context.switchToHttp().getRequest<AccountRequest>().account)
export type { Account }

@ApiTags('Auth')
@Controller('auth')
class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('register/code')
  @HttpCode(202)
  @ApiBody({ schema: { type: 'object', required: ['email'], properties: { email: { type: 'string', format: 'email' } } } })
  @ApiAcceptedResponse({ description: '收到验证码请求，返回同一邮箱的重发间隔（秒）' })
  sendRegistrationCode(@Req() request: Request, @Body() body: unknown) {
    assertWriteOrigin(request)
    return this.auth.sendRegistrationCode(body, request.ip ?? 'unknown')
  }

  @Post('register')
  @Header('Cache-Control', 'no-store')
  @ApiBody({ schema: {
    type: 'object', required: ['username', 'password', 'email', 'code'], properties: {
      username: { type: 'string', minLength: 3, maxLength: 80, example: 'learner' },
      password: { type: 'string', format: 'password', minLength: minimumPasswordLength },
      email: { type: 'string', format: 'email' },
      code: { type: 'string', minLength: registrationCodeLength, maxLength: registrationCodeLength, example: '012345' },
    },
  } })
  @ApiCreatedResponse({ description: '账号已创建，响应包含账号 ID、用户名和会话 Cookie' })
  @ApiBadRequestResponse({ description: '用户名或密码格式无效' })
  @ApiConflictResponse({ description: '用户名已被使用' })
  async register(@Req() request: Request, @Res({ passthrough: true }) response: Response, @Body() body: unknown) {
    assertWriteOrigin(request)
    return startSession(response, await this.auth.register(body, request.ip ?? 'unknown'))
  }

  @Post('login')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiBody({ schema: { type: 'object', required: ['username', 'password'], properties: { username: { type: 'string' }, password: { type: 'string', format: 'password' } } } })
  async login(@Req() request: Request, @Res({ passthrough: true }) response: Response, @Body() body: unknown) {
    assertWriteOrigin(request)
    return startSession(response, await this.auth.login(body, request.ip ?? 'unknown'))
  }

  @Get('me')
  @UseGuards(SessionGuard)
  @ApiCookieAuth()
  @Header('Cache-Control', 'no-store')
  me(@CurrentAccount() account: Account) {
    return account
  }

  @Put('password')
  @HttpCode(204)
  @UseGuards(SessionGuard)
  @ApiCookieAuth()
  @ApiBody({ schema: {
    type: 'object', required: ['currentPassword', 'newPassword'], properties: {
      currentPassword: { type: 'string', format: 'password' },
      newPassword: { type: 'string', format: 'password', minLength: minimumPasswordLength },
    },
  } })
  @ApiNoContentResponse({ description: '密码已更新，当前浏览器会话继续有效' })
  changePassword(@CurrentAccount() account: Account, @Req() request: Request, @Body() body: unknown) {
    return this.auth.changePassword(account.id, request, body)
  }

  @Delete('account')
  @HttpCode(204)
  @UseGuards(SessionGuard)
  @ApiCookieAuth()
  @ApiBody({ schema: { type: 'object', required: ['password'], properties: { password: { type: 'string', format: 'password' } } } })
  @ApiNoContentResponse({ description: '当前账号、云端账本及所有登录会话已删除' })
  async deleteAccount(@CurrentAccount() account: Account, @Req() request: Request, @Res({ passthrough: true }) response: Response, @Body() body: unknown) {
    await this.auth.deleteAccount(account.id, request, body)
    response.clearCookie(sessionCookie, cookieOptions())
  }

  @Post('logout')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    assertWriteOrigin(request)
    await this.auth.logout(request)
    response.clearCookie(sessionCookie, cookieOptions())
  }
}

@Module({ providers: [AuthService, SessionGuard, RegistrationCodeService], controllers: [AuthController], exports: [AuthService] })
export class AuthModule {}
