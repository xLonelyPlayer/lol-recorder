import { boxesIn, findBox, needBox, type Movie, type Sample, type Track } from './mp4.ts'

/**
 * A recording that is still running is written in pieces: a small header ("moof") and its data, about once a second.
 * Here their headers become one list of samples, as if the video had a normal index.
 */
export type Piece = { readonly start: number; readonly body: Buffer }

type Defaults = { readonly ticks: number; readonly size: number; readonly flags: number }

const isLaterPicture = 0x10000

/** Fields that exist only when their flag is set, one after the other. */
const createReader = (body: Buffer, start: number) => {
  let at = start
  const flags = body.readUInt32BE(0) & 0xffffff
  const next = (): number => { at += 4; return body.readUInt32BE(at - 4) }
  const nextIf = (flag: number): number | undefined => flags & flag ? next() : undefined
  return { next, nextIf }
}

const trackId = (track: Buffer): number => {
  const header = needBox(track, 'tkhd')
  return header.readUInt32BE(header[0] === 1 ? 20 : 12)
}

const readDefaults = (movie: Buffer): ReadonlyMap<number, Defaults> => new Map(
  boxesIn(findBox(movie, 'mvex') ?? Buffer.alloc(0)).filter(box => box.type === 'trex')
    .map(({ body }) => [body.readUInt32BE(4), { ticks: body.readUInt32BE(12), size: body.readUInt32BE(16), flags: body.readUInt32BE(20) }]))

const readRun = (run: Buffer, base: number, next: number, defaults: Defaults): readonly Sample[] => {
  const reader = createReader(run, 4)
  const count = reader.next()
  const dataStart = reader.nextIf(0x1)
  const firstFlags = reader.nextIf(0x4)
  let offset = dataStart === undefined ? next : base + (dataStart | 0)
  return Array.from({ length: count }, (_, index) => {
    const ticks = reader.nextIf(0x100) ?? defaults.ticks
    const size = reader.nextIf(0x200) ?? defaults.size
    const flags = reader.nextIf(0x400) ?? (index === 0 ? firstFlags : undefined) ?? defaults.flags
    const shift = (reader.nextIf(0x800) ?? 0) | 0
    offset += size
    return { offset: offset - size, size, ticks, shift, isKey: (flags & isLaterPicture) === 0 }
  })
}

const readStartTicks = (time: Buffer): number => time[0] === 1 ? Number(time.readBigUInt64BE(4)) : time.readUInt32BE(4)

/** The same movie with the samples of all its pieces. */
export const withPieces = (movie: Movie, pieces: readonly Piece[]): Movie => {
  const defaults = readDefaults(movie.body)
  const found = new Map<number, { readonly samples: Sample[]; ticks: number }>(movie.tracks.map(track => [trackId(track.box), { samples: [], ticks: 0 }]))
  for (const { start, body } of pieces) {
    for (const part of boxesIn(body).filter(box => box.type === 'traf')) {
      const header = needBox(part.body, 'tfhd')
      const id = header.readUInt32BE(4)
      const track = found.get(id)
      const general = defaults.get(id)
      if (!track || !general) throw new Error('The recording has a piece of an unknown track')
      const reader = createReader(header, 8)
      const longBase = reader.nextIf(0x1)
      const base = longBase === undefined ? start : longBase * 2 ** 32 + reader.next()
      reader.nextIf(0x2)
      const own = { ticks: reader.nextIf(0x8) ?? general.ticks, size: reader.nextIf(0x10) ?? general.size, flags: reader.nextIf(0x20) ?? general.flags }
      const time = findBox(part.body, 'tfdt')
      // A normal index has no holes, so everything after one would play too early.
      if (time && readStartTicks(time) !== track.ticks) throw new Error('The recording has a hole')
      let next = base
      for (const run of boxesIn(part.body).filter(box => box.type === 'trun')) {
        for (const sample of readRun(run.body, base, next, own)) {
          track.samples.push(sample)
          track.ticks += sample.ticks
          next = sample.offset + sample.size
        }
      }
    }
  }
  const tracks = movie.tracks.map((track): Track => ({ ...track, samples: found.get(trackId(track.box))!.samples }))
  if (tracks.every(track => track.samples.length === 0)) throw new Error('The recording is empty')
  return { ...movie, tracks }
}
