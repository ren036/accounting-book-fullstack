import { Logger, ServiceUnavailableException } from '@nestjs/common'

const logger = new Logger('RegistrationEmail')

export function registrationEmailConfig() {
  const apiKey = process.env.RESEND_API_KEY?.trim()
  const from = process.env.RESEND_FROM_EMAIL?.trim()
  if (!apiKey || !from) throw new ServiceUnavailableException('邮件服务尚未配置，请联系管理员')
  return { apiKey, from }
}

export async function sendRegistrationEmail(config: ReturnType<typeof registrationEmailConfig>, to: string, code: string, challengeId: string, validMinutes: number) {
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': `registration/${challengeId}`,
      },
      body: JSON.stringify({
        from: config.from,
        to: [to],
        subject: '记账本注册验证码',
        text: `你的记账本注册验证码是 ${code}，${validMinutes} 分钟内有效。请在注册页面输入。`,
      }),
      signal: AbortSignal.timeout(10_000),
    })
    await response.body?.cancel()
    if (!response.ok) {
      logger.warn(`Resend returned HTTP ${response.status}`)
      throw new ServiceUnavailableException('验证码邮件发送失败，请稍后重试')
    }
  } catch (error) {
    if (error instanceof ServiceUnavailableException) throw error
    logger.warn('Resend request failed')
    throw new ServiceUnavailableException('验证码邮件发送失败，请稍后重试')
  }
}
