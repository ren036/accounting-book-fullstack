import { describe, expect, it } from 'vitest'
import { getImageCrop } from './imageCrop'

describe('getImageCrop', () => {
  it('centers the visible part of a portrait photo in a wide cover', () => {
    expect(getImageCrop(1000, 2000, 2, 1, { x: 0.5, y: 0.5 }))
      .toEqual({ x: 0, y: 750, width: 1000, height: 500 })
  })

  it('crops both sides of a wide photo to match the cover', () => {
    expect(getImageCrop(3000, 1000, 2, 1, { x: 0.5, y: 0.5 }))
      .toEqual({ x: 500, y: 0, width: 2000, height: 1000 })
  })

  it('zooms into the chosen portion while preserving the cover ratio', () => {
    expect(getImageCrop(1000, 2000, 2, 2, { x: 1, y: 0 }))
      .toEqual({ x: 500, y: 0, width: 500, height: 250 })
  })

  it.each([1, 2, 5])('keeps the crop inside the photo at %s× zoom', (zoom) => {
    const crop = getImageCrop(1000, 2000, 2, zoom, { x: -1, y: 2 })
    expect(crop.x).toBe(0)
    expect(crop.y + crop.height).toBe(2000)
    expect(crop.width / crop.height).toBe(2)
  })
})
