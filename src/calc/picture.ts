/** Average of all pixels, 0 to 255. Brightness is the largest channel, saturation is (max - min) / max, as in HSV. */
export type AverageColor = { readonly brightness: number; readonly saturation: number }

/** Reads an uncompressed BMP with 24 or 32 bits per pixel, which is what OBS returns. */
export const averageColor = (bmp: Uint8Array): AverageColor => {
  const view = new DataView(bmp.buffer, bmp.byteOffset, bmp.byteLength)
  if (bmp.length < 54 || bmp[0] !== 0x42 || bmp[1] !== 0x4d) throw new Error('Not a BMP picture')
  const pixelsStart = view.getUint32(10, true)
  const width = view.getInt32(18, true)
  const height = Math.abs(view.getInt32(22, true))
  const bytesPerPixel = view.getUint16(28, true) / 8
  if (bytesPerPixel !== 3 && bytesPerPixel !== 4) throw new Error(`Unsupported BMP with ${bytesPerPixel * 8} bits per pixel`)
  const stride = Math.ceil((width * bytesPerPixel) / 4) * 4
  if (pixelsStart + stride * height > bmp.length) throw new Error('BMP picture is cut off')

  let brightness = 0
  let saturation = 0
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = pixelsStart + y * stride + x * bytesPerPixel
      const max = Math.max(bmp[at]!, bmp[at + 1]!, bmp[at + 2]!)
      const min = Math.min(bmp[at]!, bmp[at + 1]!, bmp[at + 2]!)
      brightness += max
      saturation += max === 0 ? 0 : ((max - min) / max) * 255
    }
  }
  return { brightness: brightness / (width * height), saturation: saturation / (width * height) }
}
