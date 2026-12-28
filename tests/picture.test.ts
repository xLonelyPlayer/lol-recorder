import assert from 'node:assert/strict'
import { test } from 'node:test'
import { averageColor } from '../src/calc/picture.ts'

type Pixel = readonly [red: number, green: number, blue: number]

/** Builds a BMP from rows of pixels. Rows are padded to 4 bytes, and the padding is bright on purpose. */
const bmp = (rows: readonly (readonly Pixel[])[], bitsPerPixel: 24 | 32): Uint8Array => {
  const width = rows[0]!.length
  const bytesPerPixel = bitsPerPixel / 8
  const stride = Math.ceil((width * bytesPerPixel) / 4) * 4
  const file = Buffer.alloc(54 + stride * rows.length, 255)
  file.write('BM', 0, 'latin1')
  file.writeUInt32LE(54, 10); file.writeInt32LE(width, 18); file.writeInt32LE(rows.length, 22); file.writeUInt16LE(bitsPerPixel, 28)
  rows.forEach((row, y) => row.forEach(([red, green, blue], x) => file.set([blue, green, red], 54 + y * stride + x * bytesPerPixel)))
  return file
}
const red: Pixel = [255, 0, 0], gray: Pixel = [128, 128, 128], black: Pixel = [0, 0, 0]

test('averageColor reads 24-bit and 32-bit BMP', () => {
  for (const bits of [24, 32] as const) {
    assert.deepEqual(averageColor(bmp([[red, red], [red, red]], bits)), { brightness: 255, saturation: 255 })
    assert.deepEqual(averageColor(bmp([[gray, gray], [gray, gray]], bits)), { brightness: 128, saturation: 0 })
  }
})
test('averageColor skips row padding', () =>
  assert.deepEqual(averageColor(bmp([[black, black, black]], 24)), { brightness: 0, saturation: 0 }))
test('averageColor averages over pixels', () =>
  assert.deepEqual(averageColor(bmp([[red, black]], 24)), { brightness: 127.5, saturation: 127.5 }))
test('averageColor rejects other data', () => {
  assert.throws(() => averageColor(new Uint8Array(100)), /Not a BMP/)
  assert.throws(() => averageColor(bmp([[red, red]], 24).slice(0, 56)), /cut off/)
})
