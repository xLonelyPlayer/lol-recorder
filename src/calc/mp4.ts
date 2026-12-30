import type { Clip } from '../data/types.ts'

/**
 * Reads and writes the index of an MP4 file. The index ("moov") says where each picture and each piece of sound is.
 * A shorter video needs a new index and some of the old data, but no new encoding.
 */

export type Header = { readonly type: string; readonly headerBytes: number; readonly bytes: number }
export type Box = { readonly type: string; readonly body: Buffer; readonly whole: Buffer }
/** One picture or one piece of sound. Ticks are its length, shift is how much later it is shown than decoded. */
export type Sample = { readonly offset: number; readonly size: number; readonly ticks: number; readonly shift: number; readonly isKey: boolean }
export type Track = {
  readonly kind: 'vide' | 'soun'
  readonly timescale: number
  /** The player skips this many ticks at the start. */
  readonly delay: number
  readonly samples: readonly Sample[]
  readonly box: Buffer
}
export type Movie = { readonly timescale: number; readonly tracks: readonly Track[]; readonly body: Buffer }
export type Copy = { readonly from: number; readonly bytes: number }
export type Cut = { readonly clips: readonly Clip[]; readonly copies: readonly Copy[]; readonly dataBytes: number; readonly index: Buffer }

type Chunk = { readonly offset: number; readonly samples: readonly Sample[] }
type Group = { readonly startMs: number; readonly endMs: number; readonly startTicks: number; readonly samples: readonly Sample[] }

export const mostHeaderBytes = 16

// --- Boxes ---

/** Null when the bytes are not the start of a box that fits into the room. */
export const readHeader = (bytes: Buffer, room: number): Header | null => {
  if (bytes.length < 8) return null
  const short = bytes.readUInt32BE(0)
  if (short === 1 && bytes.length < mostHeaderBytes) return null
  const headerBytes = short === 1 ? 16 : 8
  const size = short === 1 ? Number(bytes.readBigUInt64BE(8)) : short === 0 ? room : short
  return size >= headerBytes && size <= room ? { type: bytes.toString('latin1', 4, 8), headerBytes, bytes: size } : null
}

export const boxesIn = (bytes: Buffer): readonly Box[] => {
  const boxes: Box[] = []
  for (let at = 0; at < bytes.length;) {
    const header = readHeader(bytes.subarray(at, at + mostHeaderBytes), bytes.length - at)
    if (!header) throw new Error('The video index is damaged')
    const whole = bytes.subarray(at, at + header.bytes)
    boxes.push({ type: header.type, body: whole.subarray(header.headerBytes), whole })
    at += header.bytes
  }
  return boxes
}

export const findBox = (bytes: Buffer, ...path: readonly string[]): Buffer | null =>
  path.reduce<Buffer | null>((inside, type) => inside && (boxesIn(inside).find(box => box.type === type)?.body ?? null), bytes)

export const needBox = (bytes: Buffer, ...path: readonly string[]): Buffer => {
  const body = findBox(bytes, ...path)
  if (!body) throw new Error(`The video index has no ${path.join('/')}`)
  return body
}

/** Takes one list, because a long game has more pictures than a function can have arguments. */
const u32 = (values: readonly number[]): Buffer => {
  const bytes = Buffer.alloc(values.length * 4)
  values.forEach((value, index) => bytes.writeUInt32BE(value, index * 4))
  return bytes
}
const toBox = (type: string, ...parts: readonly Buffer[]): Buffer =>
  Buffer.concat([u32([8 + parts.reduce((sum, part) => sum + part.length, 0)]), Buffer.from(type, 'latin1'), ...parts])

/** Header of a box that may be longer than 4 GB. */
export const longHeader = (type: string, bytes: number): Buffer => {
  const header = Buffer.alloc(mostHeaderBytes)
  header.writeUInt32BE(1, 0)
  header.write(type, 4, 'latin1')
  header.writeBigUInt64BE(BigInt(bytes), 8)
  return header
}

// --- Reading ---

/** Tables start with version, flags and a count. */
const readTable = (body: Buffer | null, columns: number): readonly (readonly number[])[] =>
  body === null ? [] : Array.from({ length: body.readUInt32BE(4) }, (_, row) =>
    Array.from({ length: columns }, (_, column) => body.readUInt32BE(8 + (row * columns + column) * 4)))

/** Turns [count, value] rows into one value per sample. */
const spread = (rows: readonly (readonly number[])[]): readonly number[] => rows.flatMap(([count, value]) => Array<number>(count!).fill(value!))

const readOffsets = (table: Buffer): readonly number[] => {
  const short = findBox(table, 'stco')
  return short
    ? readTable(short, 1).map(([offset]) => offset!)
    : readTable(needBox(table, 'co64'), 2).map(([high, low]) => high! * 2 ** 32 + low!)
}

const readSamples = (table: Buffer): readonly Sample[] => {
  const sizeBox = needBox(table, 'stsz')
  const sameSize = sizeBox.readUInt32BE(4)
  const sizes = sameSize > 0 ? Array<number>(sizeBox.readUInt32BE(8)).fill(sameSize) : readTable(sizeBox.subarray(4), 1).map(([size]) => size!)
  const ticks = spread(readTable(needBox(table, 'stts'), 2))
  // A picture can be shown earlier than decoded, so these numbers have a sign.
  const shifts = spread(readTable(findBox(table, 'ctts'), 2)).map(shift => shift | 0)
  const keyBox = findBox(table, 'stss')
  const keys = new Set(readTable(keyBox, 1).map(([number]) => number! - 1))

  // Each row counts for all chunks up to the chunk of the next row.
  const offsets = readOffsets(table)
  const rows = readTable(needBox(table, 'stsc'), 3)
  if (rows.some(([, , description]) => description !== 1)) throw new Error('The video changes its format in the middle')
  const perChunk = rows.flatMap(([first, count], index) => Array<number>((rows[index + 1]?.[0] ?? offsets.length + 1) - first!).fill(count!))

  const samples: Sample[] = []
  for (const [chunk, offset] of offsets.entries()) {
    let at = offset
    for (let i = 0; i < (perChunk[chunk] ?? 0); i++) {
      const index = samples.length
      const size = sizes[index]
      if (size === undefined || ticks[index] === undefined) throw new Error('The video index is damaged')
      samples.push({ offset: at, size, ticks: ticks[index], shift: shifts[index] ?? 0, isKey: keyBox === null || keys.has(index) })
      at += size
    }
  }
  if (samples.length !== sizes.length) throw new Error('The video index is damaged')
  return samples
}

/** Both boxes start with version, creation and change time, then timescale and length. */
const readTimescale = (body: Buffer): number => body.readUInt32BE(body[0] === 1 ? 20 : 12)

const readDelay = (track: Buffer): number => {
  const edits = findBox(track, 'edts', 'elst')
  if (!edits || edits.readUInt32BE(4) === 0) return 0
  const delay = edits[0] === 1 ? Number(edits.readBigInt64BE(16)) : edits.readInt32BE(12)
  if (edits.readUInt32BE(4) !== 1 || delay < 0) throw new Error('The video has an edit list that is not known')
  return delay
}

const readTrack = (box: Buffer): Track => {
  const kind = needBox(box, 'mdia', 'hdlr').toString('latin1', 8, 12)
  if (kind !== 'vide' && kind !== 'soun') throw new Error(`The video has a track of the kind ${kind}`)
  return { kind, timescale: readTimescale(needBox(box, 'mdia', 'mdhd')), delay: readDelay(box), samples: readSamples(needBox(box, 'mdia', 'minf', 'stbl')), box }
}

export const readMovie = (body: Buffer): Movie => ({
  timescale: readTimescale(needBox(body, 'mvhd')),
  tracks: boxesIn(body).filter(box => box.type === 'trak').map(box => readTrack(box.body)),
  body,
})

// --- Writing ---

const toRuns = (values: readonly number[]): readonly (readonly [count: number, value: number])[] => {
  const runs: [number, number][] = []
  for (const value of values) {
    const last = runs.at(-1)
    if (last && last[1] === value) last[0]++
    else runs.push([1, value])
  }
  return runs
}
const toTable = (type: string, rows: readonly (readonly number[])[], version = 0): Buffer =>
  toBox(type, u32([version * 2 ** 24, rows.length, ...rows.flat()]))

const toSampleTable = (old: Buffer, chunks: readonly Chunk[]): Buffer => {
  const samples = chunks.flatMap(chunk => chunk.samples)
  const shiftBox = findBox(old, 'ctts')
  const newSizes = chunks.map((chunk, index) => [index + 1, chunk.samples.length, 1] as const).filter(([, count], index, rows) => rows[index - 1]?.[1] !== count)
  return toBox('stbl',
    toBox('stsd', needBox(old, 'stsd')),
    toTable('stts', toRuns(samples.map(sample => sample.ticks))),
    ...(findBox(old, 'stss') || samples.some(sample => !sample.isKey) ? [toTable('stss', samples.flatMap((sample, index) => sample.isKey ? [[index + 1]] : []))] : []),
    ...(shiftBox || samples.some(sample => sample.shift !== 0) ? [toTable('ctts', toRuns(samples.map(sample => sample.shift >>> 0)), shiftBox?.[0] ?? 1)] : []),
    toTable('stsc', newSizes),
    toBox('stsz', u32([0, 0, samples.length, ...samples.map(sample => sample.size)])),
    toTable('co64', chunks.map(({ offset }) => [Math.floor(offset / 2 ** 32), offset % 2 ** 32])))
}

/** Copy of a box with one other number in it. Version 1 of a box has longer numbers and other positions. */
const withNumber = (body: Buffer, value: number, shortAt: number, longAt: number): Buffer => {
  const copy = Buffer.from(body)
  if (copy[0] === 1) copy.writeBigUInt64BE(BigInt(value), longAt)
  else copy.writeUInt32BE(value, shortAt)
  return copy
}

const rebuild = (body: Buffer, change: (box: Box) => Buffer): Buffer => Buffer.concat(boxesIn(body).map(change))

const toIndex = (movie: Movie, chunksOf: ReadonlyMap<Track, readonly Chunk[]>): Buffer => {
  const ticksOf = (track: Track): number => chunksOf.get(track)!.flatMap(chunk => chunk.samples).reduce((sum, sample) => sum + sample.ticks, 0)
  const lengthOf = (track: Track): number => {
    // The delay of pictures only makes up for their shift. The delay of sound is skipped.
    const shown = ticksOf(track) - (track.kind === 'soun' ? track.delay : 0)
    return Math.round(shown / track.timescale * movie.timescale)
  }
  const toTrack = (track: Track): Buffer => {
    const change = (box: Box): Buffer => {
      switch (box.type) {
        case 'edts': case 'mdia': case 'minf': return toBox(box.type, rebuild(box.body, change))
        case 'tkhd': return toBox('tkhd', withNumber(box.body, lengthOf(track), 20, 28))
        case 'elst': return toBox('elst', withNumber(box.body, lengthOf(track), 8, 8))
        case 'mdhd': return toBox('mdhd', withNumber(box.body, ticksOf(track), 16, 24))
        case 'stbl': return toSampleTable(box.body, chunksOf.get(track)!)
        default: return box.whole
      }
    }
    return toBox('trak', rebuild(track.box, change))
  }
  const tracks = [...movie.tracks]
  return toBox('moov', rebuild(movie.body, box => {
    // It says that pieces follow, and none do.
    if (box.type === 'mvex') return Buffer.alloc(0)
    if (box.type === 'mvhd') return toBox('mvhd', withNumber(box.body, Math.max(...tracks.map(lengthOf)), 16, 24))
    return box.type === 'trak' ? toTrack(tracks.find(track => track.box === box.body || track.box.equals(box.body))!) : box.whole
  }))
}

/** Index for data that stays where it is. */
export const wholeIndex = (movie: Movie): Buffer => {
  const toChunks = (samples: readonly Sample[]): readonly Chunk[] => {
    const chunks: { offset: number; samples: Sample[] }[] = []
    let end = -1
    for (const sample of samples) {
      if (sample.offset === end) chunks.at(-1)!.samples.push(sample)
      else chunks.push({ offset: sample.offset, samples: [sample] })
      end = sample.offset + sample.size
    }
    return chunks
  }
  return toIndex(movie, new Map(movie.tracks.map(track => [track, toChunks(track.samples)])))
}

// --- Cutting ---

/** A video can only start at a key picture. Each group is a key picture and everything that needs it. */
const toGroups = ({ samples, timescale, delay }: Track): readonly Group[] => {
  const starts = samples.flatMap((sample, index) => sample.isKey ? [index] : [])
  const times: number[] = [0]
  for (const sample of samples) times.push(times.at(-1)! + sample.ticks)
  const toMs = (index: number, shift: number): number => (times[index]! + shift - delay) / timescale * 1000
  return starts.map((start, i) => {
    const end = starts[i + 1] ?? samples.length
    return {
      startMs: toMs(start, samples[start]!.shift),
      endMs: toMs(end, samples[end]?.shift ?? samples[start]!.shift),
      startTicks: times[start]!,
      samples: samples.slice(start, end),
    }
  })
}

const mergeCopies = (samples: readonly Sample[]): readonly Copy[] => {
  const copies: { from: number; bytes: number }[] = []
  for (const { offset, size } of samples) {
    const last = copies.at(-1)
    if (last && last.from + last.bytes === offset) last.bytes += size
    else copies.push({ from: offset, bytes: size })
  }
  return copies
}

/** Pieces of sound all have the same length, so a time is enough to find one. */
const soundPiece = ({ samples, timescale, delay }: Track) => {
  const ticks = samples[0]?.ticks ?? 1
  if (samples.slice(0, -1).some(sample => sample.ticks !== ticks)) throw new Error('The sound has pieces of different lengths')
  return {
    indexAt: (ms: number): number => Math.min(samples.length, Math.max(0, Math.round((ms / 1000 * timescale + delay) / ticks))),
    msAt: (index: number): number => (index * ticks - delay) / timescale * 1000,
  }
}

/** Plans a video with only these moments. Its data starts at `dataStart` in the new file, the index follows after the data. */
export const planCut = (movie: Movie, ranges: readonly Clip[], dataStart: number): Cut => {
  const [video, ...others] = movie.tracks.toSorted((a, b) => Number(b.kind === 'vide') - Number(a.kind === 'vide'))
  if (video?.kind !== 'vide' || others.some(track => track.kind === 'vide')) throw new Error('The file must have exactly one video track')
  const all = toGroups(video)
  const isWanted = (group: Group): boolean => ranges.some(range => group.startMs < range.endMs && group.endMs > range.startMs)

  // Neighbouring groups become one clip.
  const runs: Group[][] = []
  all.forEach((group, index) => {
    if (!isWanted(group)) return
    if (index > 0 && runs.at(-1)?.at(-1) === all[index - 1]) runs.at(-1)!.push(group)
    else runs.push([group])
  })
  if (runs.length === 0) throw new Error('None of these moments is in the video')

  const chunksOf = new Map<Track, Chunk[]>(movie.tracks.map(track => [track, []]))
  const copied: Sample[] = []
  let offset = dataStart
  const add = (track: Track, samples: readonly Sample[]): void => {
    if (samples.length === 0) return
    chunksOf.get(track)!.push({ offset, samples })
    copied.push(...samples)
    offset += samples.reduce((sum, sample) => sum + sample.size, 0)
  }

  const sounds = others.map(track => ({ track, piece: soundPiece(track), written: 0, next: 0 }))
  let shownMs = 0
  for (const run of runs) {
    // Sound follows its position in the new video, so the small difference to the pictures never adds up.
    for (const sound of sounds) sound.next = sound.piece.indexAt(run[0]!.startMs + sound.piece.msAt(sound.written) - shownMs)
    for (const group of run) {
      shownMs += group.endMs - group.startMs
      add(video, group.samples)
      for (const sound of sounds) {
        const samples = sound.track.samples.slice(sound.next, sound.next + Math.max(0, sound.piece.indexAt(shownMs) - sound.written))
        add(sound.track, samples)
        sound.next += samples.length
        sound.written += samples.length
      }
    }
  }
  return {
    clips: runs.map(run => ({ startMs: Math.round(run[0]!.startMs), endMs: Math.round(run.at(-1)!.endMs) })),
    copies: mergeCopies(copied),
    dataBytes: offset - dataStart,
    index: toIndex(movie, chunksOf),
  }
}
