import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { championsByPlayer, listRows, newMatchIds, parseNames, type StoredMatch } from '../src/calc/history.ts'
import { emptyRecord } from './helpers.ts'

const fixture = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'))
const page = fixture('matches-page.json')
const detail = fixture('match-detail.json') // game 5000, ten participants, I am puuid-0
const names = parseNames(
  [{ id: 163, name: 'Taliyah', alias: 'Taliyah' }, { id: 9, name: 'Fiddlesticks', alias: 'FiddleSticks' }, { id: 432, name: 'Bardo', alias: 'Bard' }],
  [{ id: 420, name: 'Ranqueada Solo/Duo' }])
const none = new Set<string>()

type Stats = Readonly<Record<string, unknown>>
/** A match with one participant, me. */
const match = (gameId: number, changes: { readonly start?: number; readonly championId?: number; readonly stats?: Stats; readonly queueId?: number } = {}): StoredMatch => ({
  puuid: 'puuid-0',
  match: { gameId, gameCreation: changes.start ?? emptyRecord.startedAt, gameDuration: 1500, queueId: changes.queueId ?? 420, gameMode: 'CLASSIC',
    participantIdentities: [{ participantId: 3, player: { puuid: 'puuid-0' } }],
    participants: [{ participantId: 3, championId: changes.championId ?? 163, stats: { win: true, goldEarned: 9500, ...changes.stats } }] },
})
const minutes = (count: number) => emptyRecord.startedAt + count * 60000

test('row has champion, result, gold, duration, queue and date', () => {
  const [row] = listRows([{ puuid: 'puuid-0', match: detail }], [], names, none)
  const mine = detail.participants[detail.participantIdentities.findIndex((i: any) => i.player.puuid === 'puuid-0')].stats
  assert.deepEqual(row, {
    key: '5000', recordId: null, gameId: 5000, startedAt: detail.gameCreation, championId: 163, champion: 'Taliyah', result: 'win',
    scores: { kills: mine.kills, deaths: mine.deaths, assists: mine.assists, cs: mine.totalMinionsKilled + mine.neutralMinionsKilled },
    gold: mine.goldEarned, durationSeconds: 2047, queue: 'Ranqueada Solo/Duo', hasVideo: false, starred: false,
  })
  assert.ok(mine.goldEarned > 0)
  assert.equal(listRows([match(1, { stats: { goldEarned: undefined } })], [], names, none)[0]!.gold, null)
})

test('a match keeps the player of the account that stored it', () => {
  const winners = ['puuid-0', 'puuid-1', 'puuid-9'].map(puuid => {
    const { participantId } = detail.participantIdentities.find((i: any) => i.player.puuid === puuid) ?? {}
    return [puuid, detail.participants.find((p: any) => p.participantId === participantId)] as const
  }).filter(([, participant]) => participant)
  assert.ok(winners.length >= 2)
  for (const [puuid, participant] of winners) {
    const [row] = listRows([{ puuid, match: detail }], [], names, none)
    assert.equal(row!.championId, participant.championId)
    assert.equal(row!.gold, participant.stats.goldEarned)
    assert.equal(row!.result, participant.stats.win ? 'win' : 'loss')
  }
})

test('loss and remake', () => {
  assert.equal(listRows([match(1, { stats: { win: false } })], [], names, none)[0]!.result, 'loss')
  assert.equal(listRows([match(1, { stats: { win: false, gameEndedInEarlySurrender: true } })], [], names, none)[0]!.result, 'remake')
})

test('links by game ID, and takes video and star from the recording', () => {
  const record = { ...emptyRecord, gameId: 5000, championAlias: 'Taliyah', starred: true }
  const rows = listRows([{ puuid: 'puuid-0', match: detail }], [record], names, new Set([record.id]))
  assert.equal(rows.length, 1)
  assert.deepEqual([rows[0]!.key, rows[0]!.recordId, rows[0]!.hasVideo, rows[0]!.starred, rows[0]!.result], [record.id, record.id, true, true, 'win'])
})

test('without a game ID, links by champion and start within 10 minutes', () => {
  const record = { ...emptyRecord, gameId: null, championAlias: 'Bard' }
  assert.equal(listRows([match(1, { championId: 432, start: minutes(-10) })], [record], names, none).length, 1)
  assert.equal(listRows([match(1, { championId: 432, start: minutes(-11) })], [record], names, none).length, 2)
  assert.equal(listRows([match(1, { championId: 163 })], [record], names, none).length, 2)
  assert.equal(listRows([match(1, { championId: 9 })], [{ ...record, championAlias: 'Fiddlesticks' }], names, none).length, 1)
})

test('a recording with a game ID never links to another game', () =>
  assert.equal(listRows([match(1)], [{ ...emptyRecord, gameId: 2, championAlias: 'Taliyah' }], names, none).length, 2))

test('one recording never links to two matches, the closest start wins', () => {
  const remake = match(1, { start: minutes(-8), stats: { gameEndedInEarlySurrender: true } })
  const rows = listRows([remake, match(2, { start: minutes(-2) })], [{ ...emptyRecord, gameId: null, championAlias: 'Taliyah' }], names, none)
  assert.deepEqual(rows.map(row => [row.recordId, row.result]), [[emptyRecord.id, 'win'], [null, 'remake']])
})

test('two recordings never share one match', () => {
  const records = [{ ...emptyRecord, id: '2026-12-28T21-14-33', startedAt: minutes(5), gameId: null, championAlias: 'Taliyah' }, { ...emptyRecord, gameId: null, championAlias: 'Taliyah' }]
  const rows = listRows([match(1)], records, names, none)
  assert.deepEqual(rows.map(row => [row.recordId, row.result]), [['2026-12-28T21-14-33', 'unknown'], [emptyRecord.id, 'win']])
})

test('a recording without a match has result and gold unknown', () => {
  const [row] = listRows([], [{ ...emptyRecord, championAlias: 'Bard', gameTimeSeconds: 1749.3 }], names, none)
  assert.deepEqual(row, { key: emptyRecord.id, recordId: emptyRecord.id, gameId: null, startedAt: emptyRecord.startedAt, championId: 432, champion: 'Bardo', result: 'unknown',
    scores: emptyRecord.scores, gold: null, durationSeconds: 1749, queue: 'CLASSIC', hasVideo: false, starred: false })
})

test('the scores are those of the match, and those of the recording while there is no match', () => {
  const played = { kills: 3, deaths: 1, assists: 7, cs: 180 }
  const record = { ...emptyRecord, championAlias: 'Taliyah', scores: played }
  assert.deepEqual(listRows([], [record], names, none)[0]!.scores, played)
  // The running game reports CS late.
  assert.equal(listRows([match(1, { stats: { totalMinionsKilled: 200, neutralMinionsKilled: 19 } })], [record], names, none)[0]!.scores.cs, 219)
})

test('unknown champions and queues still give a readable row', () => {
  const noNames = parseNames(null, 'x')
  const [row] = listRows([match(1, { championId: 9999, queueId: 7 })], [], noNames, none)
  assert.deepEqual([row!.champion, row!.queue], ['Champion 9999', 'CLASSIC'])
  const [recorded] = listRows([], [emptyRecord], noNames, none)
  assert.deepEqual([recorded!.champion, recorded!.championId], ['Jinx', null])
})

test('an unreadable match is skipped, rows come newest first', () => {
  const bad = [null, 'x', {}, { gameId: 7 }, { ...(match(8).match as object), participants: 'x' }, { ...(match(9).match as object), participantIdentities: [] }].map(broken => ({ puuid: 'puuid-0', match: broken }))
  const stranger = { ...match(10), puuid: 'someone else' }
  const rows = listRows([...bad, stranger, match(1, { start: minutes(-60) }), match(2, { start: minutes(60) })] as StoredMatch[], [{ ...emptyRecord, gameId: 77 }], names, none)
  assert.deepEqual(rows.map(row => row.key), ['2', emptyRecord.id, '1'])
})

test('newMatchIds skips known and unreadable entries', () => {
  assert.deepEqual(newMatchIds(page, new Set([5001, 5003])), [5000, 5002, 5004, 5005])
  assert.deepEqual(newMatchIds({ games: { games: [{ gameId: 1 }, null, { gameId: 'x' }, {}, { gameId: 0 }] } }, new Set()), [1])
  for (const bad of [null, {}, { games: null }, { games: { games: 'x' } }]) assert.deepEqual(newMatchIds(bad, new Set()), [])
})

test('champions of the players come from the recording, in the language of the client', () => {
  const record = { ...emptyRecord, playerChampions: { Enemy: 'bard', Other: 'NewChampion' } }
  assert.deepEqual([...championsByPlayer(record, [], names)], [['Enemy', 'Bardo'], ['Other', 'NewChampion']])
})

test('the match corrects a champion that the recording has wrong', () => {
  const record = { ...emptyRecord, gameId: 5000, playerChampions: { Tester: 'Name', Hidden: 'Bard' } }
  const champions = championsByPlayer(record, [{ puuid: 'puuid-0', match: detail }], names)
  assert.equal(champions.get('Tester'), 'Taliyah')
  assert.equal(champions.get('Hidden'), 'Bardo')
})

test('a recording without champions takes them from its match', () => {
  const stored = { puuid: 'puuid-0', match: detail }
  const champions = championsByPlayer({ ...emptyRecord, gameId: 5000 }, [match(1), stored], names)
  assert.equal(champions.size, 10)
  assert.equal(champions.get('Tester'), 'Taliyah')
  assert.equal(championsByPlayer({ ...emptyRecord, gameId: 5000, playerChampions: {} }, [stored], names).size, 10)
  assert.equal(championsByPlayer({ ...emptyRecord, gameId: 77 }, [stored], names).size, 0)
})
