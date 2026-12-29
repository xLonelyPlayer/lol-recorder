import { open, rename, rm, type FileHandle } from 'node:fs/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import { mostHeaderBytes, planCut, readHeader, readMovie, type Cut, type Header } from '../calc/mp4.ts'
import type { Clip } from '../data/types.ts'

type Place = Header & { readonly start: number }
type Source = { readonly places: ReadonlyMap<string, Place>; readonly index: Buffer }

const copyBytes = 8 * 2 ** 20

const readAt = async (file: FileHandle, start: number, bytes: number): Promise<Buffer> => {
  const { buffer, bytesRead } = await file.read(Buffer.alloc(bytes), 0, bytes, start)
  return buffer.subarray(0, bytesRead)
}

/** Null while the file is not complete: OBS writes the index last, and a recording that broke off has none. */
const readSource = async (file: FileHandle): Promise<Source | null> => {
  const { size } = await file.stat()
  const places = new Map<string, Place>()
  for (let start = 0; start < size;) {
    const header = readHeader(await readAt(file, start, mostHeaderBytes), size - start)
    if (!header || header.type === 'moof') return null
    places.set(header.type, { ...header, start })
    start += header.bytes
  }
  const index = places.get('moov')
  if (!index || !places.has('ftyp') || !places.has('mdat')) return null
  return { places, index: await readAt(file, index.start + index.headerBytes, index.bytes - index.headerBytes) }
}

const waitForSource = async (file: FileHandle, waitMs: number): Promise<Source> => {
  const deadline = Date.now() + waitMs
  for (;;) {
    const source = await readSource(file)
    if (source) return source
    if (Date.now() >= deadline) throw new Error('The video file is not complete')
    await sleep(250)
  }
}

const writeCut = async (from: FileHandle, to: FileHandle, type: Buffer, { copies, dataBytes, index }: Cut): Promise<void> => {
  const dataHeader = Buffer.alloc(mostHeaderBytes)
  dataHeader.writeUInt32BE(1, 0)
  dataHeader.write('mdat', 4, 'latin1')
  dataHeader.writeBigUInt64BE(BigInt(dataBytes + mostHeaderBytes), 8)
  await to.appendFile(Buffer.concat([type, dataHeader]))
  const buffer = Buffer.allocUnsafe(copyBytes)
  for (const copy of copies) {
    for (let done = 0; done < copy.bytes;) {
      const { bytesRead } = await from.read(buffer, 0, Math.min(copyBytes, copy.bytes - done), copy.from + done)
      if (bytesRead === 0) throw new Error('The video file ended too early')
      await to.appendFile(buffer.subarray(0, bytesRead))
      done += bytesRead
    }
  }
  await to.appendFile(index)
  // The whole video goes away after this, so the short one has to be on the drive for real.
  await to.sync()
}

/** Reads the new file back. Every byte that is left must be the one of the recording. */
const checkCut = async (from: FileHandle, to: FileHandle, dataStart: number, { copies, dataBytes, index }: Cut): Promise<void> => {
  const written = await readSource(to)
  const data = written?.places.get('mdat')
  if (!written || data?.bytes !== dataBytes + mostHeaderBytes || !written.index.equals(index.subarray(8))) throw new Error('The short video is damaged')
  readMovie(written.index)
  let at = dataStart
  for (const copy of copies) {
    for (let done = 0; done < copy.bytes; done += copyBytes) {
      const bytes = Math.min(copyBytes, copy.bytes - done)
      const [original, result] = await Promise.all([readAt(from, copy.from + done, bytes), readAt(to, at + done, bytes)])
      if (!original.equals(result)) throw new Error('The short video differs from the recording')
    }
    at += copy.bytes
  }
}

/** Windows does not replace a file that the page is reading, but it can be renamed. The whole video is there until the short one is in its place. */
const replaceVideo = async (path: string, shortPath: string): Promise<void> => {
  const oldPath = `${path}.old`
  await rename(path, oldPath)
  try {
    await rename(shortPath, path)
  } catch (error) {
    await rename(oldPath, path)
    throw error
  }
  await rm(oldPath)
}

/**
 * Leaves only these moments in a video, without encoding again. Returns what is left, because a clip can only start at a
 * key picture. The whole video stays when anything fails.
 */
export const cutVideo = async (path: string, ranges: readonly Clip[], { waitMs = 10000 } = {}): Promise<readonly Clip[]> => {
  // ponytail: a crash in the middle leaves this file behind. The next cut of the same video replaces it.
  const shortPath = `${path}.tmp`
  try {
    const from = await open(path, 'r')
    let cut: Cut
    try {
      const { places, index } = await waitForSource(from, waitMs)
      const typeBox = places.get('ftyp')!
      const dataStart = typeBox.bytes + mostHeaderBytes
      cut = planCut(readMovie(index), ranges, dataStart)
      const to = await open(shortPath, 'w+')
      try {
        await writeCut(from, to, await readAt(from, typeBox.start, typeBox.bytes), cut)
        await checkCut(from, to, dataStart, cut)
      } finally {
        await to.close()
      }
    } finally {
      await from.close()
    }
    await replaceVideo(path, shortPath)
    return cut.clips
  } catch (error) {
    await rm(shortPath, { force: true })
    throw error
  }
}
