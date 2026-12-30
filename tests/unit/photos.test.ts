import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { isHeic, takenAt, withTaken } from '../../src/shared/exif'
import { moved, zoomed } from '../../src/shared/frames'

const heic = new Uint8Array(readFileSync(new URL('../app/turned.heic', import.meta.url)))
const text = (b: Uint8Array): string => String.fromCharCode(...b)

describe('the date and place of a photo', () => {
  it('knows a HEIC photo by what is in it', () => {
    expect(isHeic(heic)).toBe(true)
    expect(isHeic(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1]))).toBe(false)
  })
  it('goes into the copy, and reads the same from there', () => {
    const taken = takenAt(heic)!
    expect(text(taken)).toContain('2027:06:14 18:05:09')
    expect(text(taken)).toContain('+02:00')
    const copy = withTaken(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), taken)
    expect([...copy.slice(0, 4)]).toEqual([0xff, 0xd8, 0xff, 0xe1])
    // The length in the file covers everything up to the picture.
    expect(copy[4]! * 256 + copy[5]! + 4).toBe(copy.length - 2)
    expect(takenAt(copy)).toEqual(taken)
  })
  it('leaves a photo without them, or with damaged ones, as it is', () => {
    const plain = new Uint8Array([0xff, 0xd8, 0xff, 0xd9])
    expect(takenAt(plain)).toBeNull()
    expect(withTaken(plain, null)).toBe(plain)
    expect(takenAt(new Uint8Array([0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 9, 0x88, 0x69]))).toBeNull()
  })
})

describe('what shows of a photo', () => {
  const wide = { width: 2000, height: 1000 }, box = { width: 400, height: 300 }
  it('moves only as far as the photo goes', () => {
    // 600 pixels wide in a box of 400, so there are 200 to move over.
    expect(moved({ x: 50, y: 50, zoom: 1 }, { x: 50, y: 40 }, wide, box)).toEqual({ x: 25, y: 50, zoom: 1 })
    expect(moved({ x: 50, y: 50, zoom: 1 }, { x: -500, y: 0 }, wide, box).x).toBe(100)
    expect(moved({ x: 50, y: 50, zoom: 2 }, { x: 0, y: 30 }, wide, box).y).toBe(40)
  })
  it('zooms in on what is in the middle, and back again', () => {
    const near = zoomed({ x: 25, y: 50, zoom: 1 }, 2, wide, box)
    expect(near).toEqual({ x: 37.5, y: 50, zoom: 2 })
    expect(zoomed(near, 1, wide, box)).toEqual({ x: 25, y: 50, zoom: 1 })
  })
})
