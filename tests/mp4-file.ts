/** A small MP4 built by hand. Each picture and each piece of sound is a text with its own number, so a test sees which ones were kept. */
type Options = { readonly seconds: number; readonly fps?: number; readonly keyEvery?: number; readonly wide?: boolean }

const u32 = (...values: readonly number[]): Buffer => { const bytes = Buffer.alloc(values.length * 4); values.forEach((value, i) => bytes.writeUInt32BE(value >>> 0, i * 4)); return bytes }
const box = (type: string, ...parts: readonly Buffer[]): Buffer => { const body = Buffer.concat(parts); return Buffer.concat([u32(body.length + 8), Buffer.from(type, 'latin1'), body]) }
const table = (type: string, entries: readonly (readonly number[])[]): Buffer => box(type, u32(0, entries.length), ...entries.map(entry => u32(...entry)))

export const soundTicks = 1024
export const soundRate = 48000
/** Like OBS: the first pictures and the first piece of sound are skipped by the edit list. */
export const pictureDelay = 2
export const pictureText = (index: number): string => `picture ${index}${'.'.repeat(index % 7)}`
export const soundText = (index: number): string => `sound ${index}${'.'.repeat(index % 3)}`
/** Pictures are stored in a different order than shown: key, then one that is shown later, then the ones before it. OBS uses negative shifts too. */
export const shiftOf = (index: number, keyEvery = 30): number => index % keyEvery === 0 ? pictureDelay : [pictureDelay, 4, -1, -1][(index % keyEvery) % 4]!

export const mp4File = ({ seconds, fps = 60, keyEvery = 30, wide = false }: Options): Buffer => {
  const pictures = Array.from({ length: seconds * fps }, (_, i) => Buffer.from(pictureText(i)))
  const sounds = Array.from({ length: Math.floor(seconds * soundRate / soundTicks) + 1 }, (_, i) => Buffer.from(soundText(i)))
  const groups = Array.from({ length: Math.ceil(pictures.length / keyEvery) }, (_, i) => i)
  const soundsUntil = (group: number): number => Math.min(sounds.length, Math.round(group * keyEvery / fps * soundRate / soundTicks))

  const chunks = groups.flatMap(group => [
    { track: 'vide', samples: pictures.slice(group * keyEvery, (group + 1) * keyEvery) },
    { track: 'soun', samples: sounds.slice(soundsUntil(group), group === groups.length - 1 ? sounds.length : soundsUntil(group + 1)) },
  ])
  const type = box('ftyp', Buffer.from('isom'), u32(512), Buffer.from('isomavc1'))
  const dataStart = type.length + (wide ? 16 : 8)
  const data = Buffer.concat(chunks.flatMap(chunk => chunk.samples))
  const placed = chunks.map((chunk, i) => ({ ...chunk, offset: dataStart + chunks.slice(0, i).flatMap(c => c.samples).reduce((sum, sample) => sum + sample.length, 0) }))

  const trackBox = (id: number, kind: 'vide' | 'soun', timescale: number, samples: readonly Buffer[], ticks: number, delay: number, extra: readonly Buffer[]): Buffer => {
    const own = placed.filter(chunk => chunk.track === kind)
    const length = samples.length * ticks
    return box('trak',
      box('tkhd', u32(3, 0, 0, id, 0, seconds * 1000), Buffer.alloc(60)),
      box('edts', box('elst', u32(0, 1, seconds * 1000, delay, 0x10000))),
      box('mdia',
        box('mdhd', u32(0, 0, 0, timescale, length, 0)),
        box('hdlr', u32(0, 0), Buffer.from(kind), Buffer.alloc(13)),
        box('minf', box('stbl',
          box('stsd', u32(0, 1), box(kind === 'vide' ? 'avc1' : 'mp4a', Buffer.from(`how to decode ${kind}`))),
          table('stts', [[samples.length, ticks]]),
          ...extra,
          table('stsc', own.map((chunk, i) => [i + 1, chunk.samples.length, 1])),
          box('stsz', u32(0, 0, samples.length, ...samples.map(sample => sample.length))),
          wide ? table('co64', own.map(chunk => [0, chunk.offset])) : table('stco', own.map(chunk => [chunk.offset]))))))
  }
  const index = box('moov',
    box('mvhd', u32(0, 0, 0, 1000, seconds * 1000), Buffer.alloc(80)),
    trackBox(1, 'vide', fps, pictures, 1, pictureDelay, [
      table('stss', groups.map(group => [group * keyEvery + 1])),
      table('ctts', pictures.map((_, i) => [1, shiftOf(i, keyEvery)])),
    ]),
    trackBox(2, 'soun', soundRate, sounds, soundTicks, soundTicks, []),
    box('udta', Buffer.from('made by a test')))
  const header = wide ? Buffer.concat([u32(1), Buffer.from('mdat'), u32(0, data.length + 16)]) : Buffer.concat([u32(data.length + 8), Buffer.from('mdat')])
  return Buffer.concat([type, header, data, index])
}
