import { BadRequestException } from '@nestjs/common'

export function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new BadRequestException('请求内容必须是对象')
  return value as Record<string, unknown>
}

export function stringField(value: unknown, label: string, max: number, allowEmpty = false): string {
  if (typeof value !== 'string' || value.length > max || value.includes('\0') || (!allowEmpty && !value.trim())) {
    throw new BadRequestException(`${label}无效，最多 ${max} 个字符`)
  }
  return value
}

export function validate<T>(rule: () => T): T {
  try {
    return rule()
  } catch (error) {
    if (error instanceof BadRequestException) throw error
    throw new BadRequestException(error instanceof Error ? error.message : '数据格式不正确')
  }
}
