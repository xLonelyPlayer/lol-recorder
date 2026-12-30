import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { listRows, parseNames, type StoredMatch } from '../src/calc/history.ts'
import { describeProfile, picturesOf, skinPathOf, type SavedProfile } from '../src/calc/profile.ts'

const saved: SavedProfile = { savedAt: 1000, ...JSON.parse(readFileSync(new URL('./fixtures/profile.json', import.meta.url), 'utf8')) }
const names = parseNames([{ id: 163, name: 'Taliyah', alias: 'Taliyah' }, { id: 9, name: 'Fiddlesticks', alias: 'FiddleSticks' }, { id: 432, name: 'Bardo', alias: 'Bard' }], [])
const nothing = { games: 0, wins: 0, losses: 0, kills: 0, deaths: 0, assists: 0, csPerMinute: 0 }

type Changes = { readonly start?: number; readonly puuid?: string; readonly mapId?: number; readonly championId?: number; readonly minutes?: number; readonly stats?: Readonly<Record<string, unknown>> }
/** A won match with one participant, me. A later game has a higher ID. */
const match = (gameId: number, { start = gameId, puuid = 'puuid-0', mapId = 11, championId = 163, minutes = 30, stats }: Changes = {}): StoredMatch => ({
  puuid,
  match: { gameId, gameCreation: start, gameDuration: minutes * 60, mapId, queueId: 420, gameMode: 'CLASSIC',
    participantIdentities: [{ participantId: 3, player: { puuid } }], participants: [{ participantId: 3, championId, stats: { win: true, ...stats } }] },
})
const matches = (from: number, count: number, changes?: Changes) => Array.from({ length: count }, (_, i) => match(from + i, changes))
const lost = { win: false }
const profileOf = (stored: readonly StoredMatch[], account: SavedProfile | null = saved) => describeProfile(account, stored, listRows(stored, [], names, new Set()), names)
const ranksOf = (entry: object) => profileOf([], { ...saved, ranked: { queueMap: { RANKED_SOLO_5x5: entry } } }).account!.ranks

test('account and ranks', () => {
  const { account } = profileOf([])
  assert.deepEqual({ ...account, ranks: null, mastery: null }, { savedAt: 1000, name: 'Tester', tag: 'br1', level: 304, levelProgress: .81, iconId: 505, backgroundId: 254048, ranks: null, mastery: null })
  assert.deepEqual(account!.ranks, [
    { queue: 'solo', tier: 'Emerald', division: 'I', points: 96, wins: 189, losses: 179, placementsLeft: 0 },
    { queue: 'flex', tier: 'Platinum', division: 'III', points: 20, wins: 11, losses: 10, placementsLeft: 0 },
  ])
})

test('no rank, placements, and a tier without division', () => {
  const unranked = { queue: 'solo', tier: null, division: null, points: 0, wins: 0, losses: 0, placementsLeft: 0 }
  assert.deepEqual(ranksOf({ tier: '', division: 'NA' })[0], unranked)
  assert.deepEqual(ranksOf({})[1], { ...unranked, queue: 'flex' })
  assert.deepEqual(ranksOf({ tier: '', division: 'NA', wins: 1, losses: 1, isProvisional: true, provisionalGamesRemaining: 3 })[0], { ...unranked, wins: 1, losses: 1, placementsLeft: 3 })
  for (const [tier, shown] of [['MASTER', 'Master'], ['GRANDMASTER', 'Grandmaster'], ['CHALLENGER', 'Challenger']] as const) {
    assert.deepEqual(ranksOf({ tier, division: 'I', leaguePoints: 120 })[0], { ...unranked, tier: shown, points: 120 })
  }
})

test('the five best masteries', () => assert.deepEqual(profileOf([]).account!.mastery, [
  { championId: 163, champion: 'Taliyah', level: 13, points: 156065 },
  { championId: 9999, champion: 'Champion 9999', level: 8, points: 90000 },
  { championId: 432, champion: 'Bardo', level: 7, points: 60000 },
  { championId: 9, champion: 'Fiddlesticks', level: 5, points: 30000 },
  { championId: 2, champion: 'Champion 2', level: 4, points: 20000 },
]))

test("form counts the last 20 games on Summoner's Rift", () => {
  const { form } = profileOf([...matches(200, 20, { stats: lost }), ...matches(100, 25)])
  assert.deepEqual([form.games, form.wins, form.losses], [20, 0, 20])
})

test('form leaves out remakes, other maps and other accounts', () => {
  const { form } = profileOf([match(1), match(2, { stats: { win: false, gameEndedInEarlySurrender: true } }), match(3, { mapId: 12 }), match(4, { puuid: 'puuid-1' })])
  assert.deepEqual(form, { ...nothing, games: 1, wins: 1 })
})

test('sums, not averages', () => {
  const { form } = profileOf([match(1, { minutes: 20, stats: { kills: 10, totalMinionsKilled: 100 } }), match(2, { minutes: 40, stats: { deaths: 10, totalMinionsKilled: 200, neutralMinionsKilled: 60 } })])
  assert.deepEqual([form.kills, form.deaths, form.csPerMinute], [10, 10, 6])
})

test('champions count all games, most games first, then the one played last', () => {
  const { champions } = profileOf([...matches(1, 22), match(50, { championId: 9 }), match(51, { championId: 432, stats: lost }), ...[1, 2, 3, 4].map(championId => match(championId + 30, { championId }))])
  assert.deepEqual(champions.map(({ champion, games, wins }) => [champion, games, wins]), [['Taliyah', 22, 22], ['Bardo', 1, 0], ['Fiddlesticks', 1, 1], ['Champion 4', 1, 1], ['Champion 3', 1, 1]])
})

test('without a saved profile, form is that of the account that played last', () => {
  const profile = profileOf([match(1), match(2), match(3, { puuid: 'puuid-1', championId: 9 })], null)
  assert.equal(profile.account, null)
  assert.deepEqual([profile.form.games, profile.champions.map(({ champion }) => champion)], [1, ['Fiddlesticks']])
})

test('nothing at all, and unreadable answers', () => {
  assert.deepEqual(profileOf([], null), { account: null, form: nothing, champions: [], recent: [] })
  for (const bad of [null, 'x']) assert.equal(profileOf([], { savedAt: 1, summoner: bad, look: bad, ranked: bad, mastery: bad }).account!.level, 0)
})

test('the last five games are those of the list', () => assert.deepEqual(profileOf(matches(1, 7)).recent.map(({ key }) => key), ['7', '6', '5', '4', '3']))

test('pictures: icon, skin and the champions of the best masteries', () => {
  assert.deepEqual(picturesOf(saved), { iconId: 505, backgroundId: 254048, championIds: [163, 9999, 432, 9, 2] })
  assert.equal(picturesOf({ ...saved, look: { backgroundSkinId: 0 } }).backgroundId, null)
})

test('the picture of a skin comes from the file of its champion', () => {
  const champion = { id: 254, skins: [{ id: 254000, splashPath: '/a.jpg' }, { id: 254048, splashPath: '/b.jpg' }, { id: 254049 }] }
  assert.equal(skinPathOf(champion, 254048), '/b.jpg')
  for (const [bad, id] of [[champion, 1], [champion, 254049], [null, 254048]] as const) assert.equal(skinPathOf(bad, id), null)
})
