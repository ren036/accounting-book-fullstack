import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Box, Button, Center, Group, Loader, Modal, Slider, Stack, Text } from '@mantine/core'
import { exportImageCrop, getImageCrop, type CropPosition } from '../lib/imageCrop'
import { showMessage } from '../ui/feedback'

type ImageCropModalProps = {
  source: string
  aspectRatio: number
  onClose: () => void
  onSave: (value: string) => Promise<void>
}

export function ImageCropModal({ source, aspectRatio, onClose, onSave }: ImageCropModalProps) {
  const [image, setImage] = useState<HTMLImageElement | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [position, setPosition] = useState<CropPosition>({ x: 0.5, y: 0.5 })
  const [saving, setSaving] = useState(false)
  const drag = useRef<{ id: number; x: number; y: number; position: CropPosition } | null>(null)
  const crop = image ? getImageCrop(image.naturalWidth, image.naturalHeight, aspectRatio, zoom, position) : null

  useEffect(() => {
    const photo = new Image()
    photo.onload = () => setImage(photo)
    photo.onerror = () => setLoadFailed(true)
    photo.src = source
    return () => { photo.onload = null; photo.onerror = null }
  }, [source])

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!image || saving || drag.current || event.button !== 0) return
    event.currentTarget.focus()
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, position }
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current
    if (!start || start.id !== event.pointerId || !image || !crop) return
    const bounds = event.currentTarget.getBoundingClientRect()
    const overflowX = image.naturalWidth - crop.width
    const overflowY = image.naturalHeight - crop.height
    setPosition({
      x: overflowX > 0 ? Math.min(1, Math.max(0, start.position.x - (event.clientX - start.x) / bounds.width * crop.width / overflowX)) : 0.5,
      y: overflowY > 0 ? Math.min(1, Math.max(0, start.position.y - (event.clientY - start.y) / bounds.height * crop.height / overflowY)) : 0.5,
    })
  }

  function endDrag(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id === event.pointerId) drag.current = null
  }

  async function handleSave() {
    if (!image || !crop || saving) return
    setSaving(true)
    try {
      await onSave(exportImageCrop(image, crop))
      onClose()
    } catch {
      showMessage('保存背景失败，请重试')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal opened onClose={onClose} title="裁剪封面" centered size="lg" closeOnClickOutside={!saving} closeOnEscape={!saving} withCloseButton={!saving}>
      <Stack gap="md">
        <Text size="sm" c="dimmed">拖动照片选择区域，滑动下方滑块缩放。</Text>
        <Box
          role="group"
          aria-label="照片裁剪区域，可拖动或使用方向键调整位置"
          tabIndex={0}
          pos="relative"
          w="100%"
          style={{ aspectRatio, overflow: 'hidden', background: 'var(--book-surface-muted)', borderRadius: 8, touchAction: 'none', cursor: 'grab', userSelect: 'none' }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onLostPointerCapture={endDrag}
          onKeyDown={(event) => {
            if (saving || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return
            event.preventDefault()
            const dx = event.key === 'ArrowLeft' ? 0.05 : event.key === 'ArrowRight' ? -0.05 : 0
            const dy = event.key === 'ArrowUp' ? 0.05 : event.key === 'ArrowDown' ? -0.05 : 0
            setPosition((current) => ({ x: Math.min(1, Math.max(0, current.x + dx)), y: Math.min(1, Math.max(0, current.y + dy)) }))
          }}
        >
          {image && crop ? <>
            <Box component="img" src={source} alt="待裁剪的封面" draggable={false} pos="absolute" style={{
              pointerEvents: 'none', maxWidth: 'none',
              width: `${image.naturalWidth / crop.width * 100}%`,
              height: `${image.naturalHeight / crop.height * 100}%`,
              left: `${-crop.x / crop.width * 100}%`,
              top: `${-crop.y / crop.height * 100}%`,
            }} />
            <Box pos="absolute" inset={0} style={{ pointerEvents: 'none', border: '1px solid rgb(255 255 255 / 70%)', backgroundImage: 'linear-gradient(to right, transparent calc(100% - 1px), rgb(255 255 255 / 40%) 0), linear-gradient(to bottom, transparent calc(100% - 1px), rgb(255 255 255 / 40%) 0)', backgroundSize: '33.333333% 33.333333%' }} />
          </> : <Center h="100%">{loadFailed ? <Text size="sm" c="red">无法读取这张照片，请选择其他图片</Text> : <Loader size="sm" />}</Center>}
        </Box>
        <Stack gap={6}>
          <Group justify="space-between"><Text size="sm">缩放</Text><Text size="sm" c="dimmed">{zoom.toFixed(1)}×</Text></Group>
          <Slider aria-label="照片缩放" min={1} max={5} step={0.05} value={zoom} onChange={setZoom} disabled={!image || saving} label={(value) => `${value.toFixed(1)}×`} />
        </Stack>
        <Group justify="space-between" mt="xs">
          <Button variant="subtle" disabled={!image || saving} onClick={() => { setZoom(1); setPosition({ x: 0.5, y: 0.5 }) }}>重置</Button>
          <Group gap="xs">
            <Button variant="default" onClick={onClose} disabled={saving}>取消</Button>
            <Button onClick={() => void handleSave()} disabled={!image} loading={saving}>使用此区域</Button>
          </Group>
        </Group>
      </Stack>
    </Modal>
  )
}
