import { Capacitor, registerPlugin } from '@capacitor/core'
import { downloadBlob } from './download'

interface BackupFilesPlugin {
  save(options: { fileName: string; mimeType: string; base64: string }): Promise<{ saved: boolean }>
}

const BackupFiles = registerPlugin<BackupFilesPlugin>('BackupFiles')

export const usesAndroidBackupPicker = Capacitor.getPlatform() === 'android'

export async function saveBackupFile(blob: Blob, fileName: string): Promise<boolean> {
  if (!usesAndroidBackupPicker) {
    downloadBlob(blob, fileName)
    return true
  }

  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const dataUrl = String(reader.result)
      resolve(dataUrl.slice(dataUrl.indexOf(',') + 1))
    }
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })

  const { saved } = await BackupFiles.save({ fileName, mimeType: blob.type, base64 })
  return saved
}
