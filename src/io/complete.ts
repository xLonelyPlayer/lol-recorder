import { open } from 'node:fs/promises'
import { withPieces, type Piece } from '../calc/fragments.ts'
import { longHeader, mostHeaderBytes, readHeader, readMovie, wholeIndex } from '../calc/mp4.ts'
import { readAt } from './cut.ts'

/**
 * Gives a recording in pieces a normal index, because a browser needs seconds to open a long one without it.
 * The index goes to the end, then one new box header hides the pieces. No picture moves, so this is quick, and a crash
 * before the last step leaves a file that still plays. Data after the last whole piece is dropped.
 */
export const completeVideo = async (path: string): Promise<void> => {
  const file = await open(path, 'r+')
  try {
    const { size } = await file.stat()
    const pieces: Piece[] = []
    let typeEnd = 0
    let index: Buffer | null = null
    let waiting: Piece | null = null
    let end = 0
    for (let start = 0; start < size;) {
      const header = readHeader(await readAt(file, start, mostHeaderBytes), size - start)
      if (!header) break
      const readBody = () => readAt(file, start + header.headerBytes, header.bytes - header.headerBytes)
      if (header.type === 'ftyp') typeEnd = start + header.bytes
      if (header.type === 'moov') index = await readBody()
      if (header.type === 'moof') waiting = { start, body: await readBody() }
      start += header.bytes
      if (header.type === 'mdat' && waiting) {
        pieces.push(waiting)
        waiting = null
        end = start
      }
    }
    if (!index || typeEnd === 0) throw new Error('The recording has no start')
    const movie = readMovie(index)
    if (movie.tracks.some(track => track.samples.length > 0)) return
    const newIndex = wholeIndex(withPieces(movie, pieces))
    await file.truncate(end)
    await file.write(newIndex, 0, newIndex.length, end)
    await file.sync()
    await file.write(longHeader('mdat', end - typeEnd), 0, mostHeaderBytes, typeEnd)
  } finally {
    await file.close()
  }
}
