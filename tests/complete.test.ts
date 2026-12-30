import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { boxesIn, readMovie, wholeIndex, type Track } from '../src/calc/mp4.ts'
import { completeVideo } from '../src/io/complete.ts'
import { cutVideo } from '../src/io/cut.ts'
import { temporaryFolder } from './helpers.ts'
import { mp4File, piecesFile, pictureText, soundText } from './mp4-file.ts'

const saved = async (t: TestContext, content: Buffer) => {
  const path = join(await temporaryFolder(t), 'video-1.mp4')
  await writeFile(path, content)
  return path
}
const movieIn = (file: Buffer) => readMovie(boxesIn(file).find(box => box.type === 'moov')!.body)
const texts = (file: Buffer, track: Track) => track.samples.map(({ offset, size }) => file.toString('latin1', offset, offset + size))
const numbers = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i)

test('a recording in pieces gets a normal index, and its data does not move', async t => {
  const pieces = piecesFile({ seconds: 5 })
  const path = await saved(t, pieces)
  await completeVideo(path)
  const file = await readFile(path)
  assert.deepEqual(boxesIn(file).map(box => box.type), ['ftyp', 'mdat', 'moov'])
  const typeBytes = pieces.readUInt32BE(0)
  assert.ok(file.subarray(typeBytes + 16, pieces.length).equals(pieces.subarray(typeBytes + 16)))
  const movie = movieIn(file)
  const [video, sound] = movie.tracks
  assert.deepEqual(texts(file, video!), numbers(0, 300).map(pictureText))
  assert.deepEqual(texts(file, sound!), numbers(0, 234).map(soundText))
  assert.deepEqual(video!.samples.flatMap((sample, i) => sample.isKey ? [i] : []), [0, 60, 120, 180, 240])
  assert.ok(sound!.samples.every(sample => sample.isKey && sample.ticks === 1024))
  assert.equal(boxesIn(movie.body).some(box => box.type === 'mvex'), false, 'the index still says that pieces follow')
  assert.equal(boxesIn(movie.body)[0]!.body.readUInt32BE(16), 5000)
})

test('a completed recording can be cut to its events', async t => {
  const path = await saved(t, piecesFile({ seconds: 10 }))
  await completeVideo(path)
  assert.deepEqual(await cutVideo(path, [{ startMs: 2100, endMs: 3200 }]), [{ startMs: 2000, endMs: 4000 }])
  const file = await readFile(path)
  assert.deepEqual(texts(file, movieIn(file).tracks[0]!), numbers(120, 240).map(pictureText))
})

test('a recording that broke off keeps every whole piece', async t => {
  const whole = piecesFile({ seconds: 4 })
  const lastHeader = whole.lastIndexOf('moof', undefined, 'latin1') - 4
  const lastData = whole.lastIndexOf('mdat', undefined, 'latin1') - 4
  for (const end of [whole.length - 10, lastData + 3, lastData, lastHeader + 20, lastHeader + 5]) {
    const path = await saved(t, whole.subarray(0, end))
    await completeVideo(path)
    const file = await readFile(path)
    assert.deepEqual(texts(file, movieIn(file).tracks[0]!), numbers(0, 180).map(pictureText), String(end))
  }
})

test('the index of a long game has every picture', () => {
  // 42 minutes. Pictures of different lengths need the longest tables.
  const samples = Array.from({ length: 150000 }, (_, i) => ({ offset: 1000 + i * 10, size: 10, ticks: 1 + i % 2, shift: 0, isKey: i % 60 === 0 }))
  const movie = movieIn(mp4File({ seconds: 1 }))
  const long = { ...movie, tracks: movie.tracks.map(track => ({ ...track, samples })) }
  assert.deepEqual(movieIn(wholeIndex(long)).tracks[0]!.samples, samples)
})

test('a complete file stays as it is', async t => {
  const good = mp4File({ seconds: 5 })
  const path = await saved(t, good)
  await completeVideo(path)
  assert.ok((await readFile(path)).equals(good))
})

test('a file that is not understood stays as it is', async t => {
  const good = piecesFile({ seconds: 3 })
  const files = { hole: piecesFile({ seconds: 3, hole: 5 }), 'no pieces': good.subarray(0, good.indexOf('moof', undefined, 'latin1') - 4), text: Buffer.from('hello'), empty: Buffer.alloc(0) }
  for (const [name, content] of Object.entries(files)) {
    const path = await saved(t, content)
    await assert.rejects(completeVideo(path), name)
    assert.ok((await readFile(path)).equals(content), name)
  }
})
