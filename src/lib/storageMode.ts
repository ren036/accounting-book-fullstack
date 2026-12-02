export const cloudMode = import.meta.env.MODE === 'cloud'

type StorageMode = {
  kind: 'local-only' | 'cloud'
  label: string
  description: string
}

export function getStorageMode(): StorageMode {
  if (cloudMode) return {
    kind: 'cloud',
    label: '云端模式',
    description: '账本保存在服务器，登录同一账号即可在其他设备查看。记账需要联网。'
  }
  return {
    kind: 'local-only',
    label: '纯本地模式',
    description: '数据只保存在当前设备，请定期导出备份。'
  }
}
