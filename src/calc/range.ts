export type ByteRange = { readonly start: number; readonly end: number }

/** Reads an HTTP Range header with one range, which is all that a video player sends. Both ends are included. */
export const parseRange = (header: string | undefined, size: number): ByteRange | 'whole' | 'invalid' => {
  if (header === undefined) return 'whole'
  const [, from, to] = /^bytes=(\d*)-(\d*)$/.exec(header) ?? []
  if (from === undefined || to === undefined || (from === '' && to === '')) return 'invalid'
  // "bytes=-500" asks for the last 500 bytes.
  const start = from === '' ? Math.max(0, size - Number(to)) : Number(from)
  const end = from === '' || to === '' ? size - 1 : Math.min(Number(to), size - 1)
  return start <= end ? { start, end } : 'invalid'
}
