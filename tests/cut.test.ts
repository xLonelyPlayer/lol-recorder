import assert from 'node:assert/strict'
import { open, readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { cutLength, toCutMs, withCutTimes } from '../src/calc/clips.ts'
import { boxesIn, readMovie, type Track } from '../src/calc/mp4.ts'
import type { Clip } from '../src/data/types.ts'
import { cutVideo } from '../src/io/cut.ts'
import { temporaryFolder } from './helpers.ts'
import { mp4File, pictureText, shiftOf, soundRate, soundText, soundTicks } from './mp4-file.ts'

const saved = async (t: TestContext, content: Buffer) => {
  const path = join(await temporaryFolder(t), 'video-1.mp4')
  await writeFile(path, content)
  return path
}
const movieIn = (file: Buffer) => readMovie(boxesIn(file).find(box => box.type === 'moov')!.body)
const texts = (file: Buffer, track: Track) => track.samples.map(({ offset, size }) => file.toString('latin1', offset, offset + size))
const numbers = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i)
const numberIn = (text: string) => Number(/\d+/.exec(text)![0])

test('every picture and every piece of sound is found', () => {
  for (const wide of [false, true]) {
    const file = mp4File({ seconds: 10, wide })
    const [video, sound] = movieIn(file).tracks
    assert.deepEqual(texts(file, video!), numbers(0, 600).map(pictureText))
    assert.deepEqual(texts(file, sound!), numbers(0, 469).map(soundText))
    assert.deepEqual(video!.samples.map(sample => sample.shift), numbers(0, 600).map(i => shiftOf(i)))
    assert.deepEqual(video!.samples.flatMap((sample, i) => sample.isKey ? [i] : []), numbers(0, 20).map(i => i * 30))
    assert.deepEqual([video!.kind, video!.timescale, video!.delay, sound!.kind, sound!.timescale, sound!.delay], ['vide', 60, 2, 'soun', 48000, 1024])
  }
})

test('only the wanted moments stay, each from the key picture before it to the next one after it', async t => {
  for (const wide of [false, true]) {
    const path = await saved(t, mp4File({ seconds: 10, wide }))
    const whole = await readFile(path)
    assert.deepEqual(await cutVideo(path, [{ startMs: 2100, endMs: 3200 }, { startMs: 6000, endMs: 7000 }]), [{ startMs: 2000, endMs: 3500 }, { startMs: 6000, endMs: 7000 }])
    const file = await readFile(path)
    const [before, after] = [movieIn(whole).tracks[0]!, movieIn(file).tracks[0]!]
    const kept = [...numbers(120, 210), ...numbers(360, 420)]
    assert.deepEqual(texts(file, after), kept.map(pictureText))
    assert.deepEqual(after.samples.map(({ isKey, shift, ticks }) => [isKey, shift, ticks]), kept.map(i => before.samples[i]!).map(({ isKey, shift, ticks }) => [isKey, shift, ticks]))
    assert.ok(file.length < whole.length / 2)
    assert.deepEqual(await readdir(join(path, '..')), ['video-1.mp4'])
  }
})

test('sound stays with its picture, also after many clips', async t => {
  const path = await saved(t, mp4File({ seconds: 300 }))
  const clips = await cutVideo(path, numbers(0, 40).map(i => ({ startMs: i * 7300 + 400, endMs: i * 7300 + 900 + i * 90 })))
  assert.ok(clips.length > 30)
  const file = await readFile(path)
  const sound = movieIn(file).tracks[1]!
  const pieceMs = soundTicks / soundRate * 1000
  const late = texts(file, sound).map((text, i) => {
    // The first piece is skipped by the edit list, in the source and in the result.
    const [sourceMs, resultMs] = [(numberIn(text) - 1) * pieceMs, (i - 1) * pieceMs]
    const clip = clips.findLast(({ startMs }) => startMs - pieceMs <= sourceMs + 0.01)!
    return resultMs - (toCutMs(clips, clip.startMs) + sourceMs - clip.startMs)
  })
  assert.ok(late.slice(1).every(ms => Math.abs(ms) <= pieceMs / 2 + 1), `${Math.min(...late)} to ${Math.max(...late)} ms`)
  assert.ok(Math.abs(cutLength(clips) - (sound.samples.length - 1) * pieceMs) <= pieceMs)
})

test('lengths in the index are the new ones, everything else in it stays', async t => {
  const path = await saved(t, mp4File({ seconds: 10 }))
  await cutVideo(path, [{ startMs: 1000, endMs: 3000 }])
  const file = await readFile(path)
  const inside = (body: Buffer, ...types: readonly string[]): Buffer => types.reduce((bytes, type) => boxesIn(bytes).find(box => box.type === type)!.body, body)
  const movie = inside(file, 'moov')
  const [pictures, sound] = boxesIn(movie).filter(box => box.type === 'trak').map(box => inside(box.body, 'tkhd').readUInt32BE(20))
  assert.equal(pictures, 2000)
  assert.ok(Math.abs(sound! - 2000) <= 11, String(sound))
  assert.equal(inside(movie, 'mvhd').readUInt32BE(16), Math.max(pictures!, sound!))
  assert.deepEqual([8, 12].map(at => inside(movie, 'trak', 'edts', 'elst').readUInt32BE(at)), [2000, 2])
  assert.equal(inside(movie, 'trak', 'mdia', 'mdhd').readUInt32BE(16), 120)
  assert.match(inside(movie, 'trak', 'mdia', 'minf', 'stbl', 'stsd').toString('latin1'), /how to decode vide/)
  assert.equal(inside(movie, 'udta').toString(), 'made by a test')
})

test('clips that meet become one, and a moment past the end stops at the end', async t => {
  const path = await saved(t, mp4File({ seconds: 10 }))
  assert.deepEqual(await cutVideo(path, [{ startMs: 9100, endMs: 60000 }, { startMs: 1000, endMs: 1700 }, { startMs: 1900, endMs: 2500 }]), [{ startMs: 1000, endMs: 2500 }, { startMs: 9000, endMs: 10000 }])
})

test('the whole video stays when it cannot be cut', async t => {
  const good = mp4File({ seconds: 10 })
  const [type, data, index] = boxesIn(good).map(box => box.whole)
  const broken: readonly (readonly [string, Buffer, Clip])[] = [
    ['no index yet', Buffer.concat([type!, data!]), { startMs: 1000, endMs: 2000 }],
    ['cut off', good.subarray(0, good.length - 50), { startMs: 1000, endMs: 2000 }],
    ['still in pieces', Buffer.concat([type!, index!, Buffer.from([0, 0, 0, 8]), Buffer.from('moof'), data!]), { startMs: 1000, endMs: 2000 }],
    ['sound of an unknown kind', Buffer.from(good.toString('latin1').replace('soun\0', 'text\0'), 'latin1'), { startMs: 1000, endMs: 2000 }],
    ['nothing wanted', good, { startMs: 20000, endMs: 30000 }],
    ['not a video', Buffer.from('hello'), { startMs: 0, endMs: 1000 }],
    ['empty', Buffer.alloc(0), { startMs: 0, endMs: 1000 }],
  ]
  for (const [name, content, range] of broken) {
    const path = await saved(t, content)
    await assert.rejects(cutVideo(path, [range], { waitMs: 0 }), name)
    assert.ok((await readFile(path)).equals(content), name)
    assert.deepEqual(await readdir(join(path, '..')), ['video-1.mp4'], name)
  }
})

test('OBS may need a moment to complete the file', async t => {
  const good = mp4File({ seconds: 10 })
  const path = await saved(t, good.subarray(0, -200))
  setTimeout(() => { void writeFile(path, good) }, 300)
  assert.deepEqual(await cutVideo(path, [{ startMs: 1000, endMs: 2000 }], { waitMs: 5000 }), [{ startMs: 1000, endMs: 2000 }])
})

test('a video that the page is reading can be cut', async t => {
  const path = await saved(t, mp4File({ seconds: 10 }))
  const reader = await open(path, 'r')
  t.after(() => reader.close())
  await reader.read(Buffer.alloc(10), 0, 10, 0)
  assert.equal((await cutVideo(path, [{ startMs: 1000, endMs: 2000 }])).length, 1)
  assert.deepEqual(await readdir(join(path, '..')), ['video-1.mp4'])
  assert.equal(movieIn(await readFile(path)).tracks[0]!.samples.length, 60)
})

const clips = [{ startMs: 10000, endMs: 20000 }, { startMs: 50000, endMs: 55000 }]

test('a moment of the match becomes a moment of the short video', () => {
  assert.equal(cutLength(clips), 15000)
  for (const [ms, expected] of [[0, 0], [10000, 0], [12000, 2000], [20000, 10000], [30000, 10000], [50000, 10000], [51000, 11000], [90000, 15000]] as const) assert.equal(toCutMs(clips, ms), expected, String(ms))
})

test('marks move only in parts that were cut', () => {
  const mark = (part: number) => ({ part, startMs: 50500, endMs: 54000, tags: [{ kind: 'kill' as const, label: 'Killed Ahri', startMs: 51000, endMs: 53000, atMs: 52000 }] })
  assert.deepEqual(withCutTimes([mark(1), mark(2)], [{ part: 1, durationMs: 60000, clips }, { part: 2, durationMs: 60000 }]), [
    { part: 1, startMs: 10500, endMs: 14000, tags: [{ kind: 'kill', label: 'Killed Ahri', startMs: 11000, endMs: 13000, atMs: 12000 }] }, mark(2),
  ])
})
