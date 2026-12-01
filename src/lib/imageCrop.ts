export type CropPosition = { x: number; y: number }

export function getImageCrop(
  imageWidth: number,
  imageHeight: number,
  aspectRatio: number,
  zoom: number,
  position: CropPosition,
) {
  const width = Math.min(imageWidth, imageHeight * aspectRatio) / zoom
  const height = width / aspectRatio
  return {
    x: (imageWidth - width) * Math.min(1, Math.max(0, position.x)),
    y: (imageHeight - height) * Math.min(1, Math.max(0, position.y)),
    width,
    height,
  }
}

export function exportImageCrop(image: HTMLImageElement, crop: ReturnType<typeof getImageCrop>) {
  const canvas = document.createElement('canvas')
  // Keep small photos at their original resolution and cap large covers for local storage.
  const scale = Math.min(1, 1600 / crop.width, 1600 / crop.height)
  canvas.width = Math.max(1, Math.round(crop.width * scale))
  canvas.height = Math.max(1, Math.round(crop.height * scale))
  const context = canvas.getContext('2d')
  if (!context) throw new Error('无法裁剪图片')
  context.drawImage(image, crop.x, crop.y, crop.width, crop.height, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/png')
}
