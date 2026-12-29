import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isForeignGame, mergeEvents, parseSnapshot } from '../src/calc/snapshot.ts'
import { rankedGame } from './ranked-game.ts'

const body = (changes: object = {}) => ({ ...(rankedGame.at(-1)!.body as object), ...changes })
const event = (EventID: number, EventTime = EventID) => ({ EventID, EventName: 'ChampionKill', EventTime })

test('reads the saved ranked game', () => {
  const snapshots = rankedGame.filter(poll => poll.status === 200).map(poll => parseSnapshot(poll.body))
  assert.equal(snapshots.length, 1756)
  assert.ok(snapshots.every(snapshot => snapshot?.myNames.includes('Tester')))
  const last = snapshots.at(-1)!
  assert.deepEqual(last.scores, { kills: 8, deaths: 3, assists: 6, cs: 280 })
  assert.equal(last.championAlias, 'Jinx')
  assert.equal(last.rLevel, 2)
  assert.equal(last.alive, true)
  assert.equal(last.events.length, 88)
})

test('takes the champion from rawChampionName, not from the localized name', () => {
  const player = { riotId: 'Tester#TEST', championName: 'Bardo', rawChampionName: 'game_character_displayname_Bard' }
  assert.equal(parseSnapshot(body({ allPlayers: [player] }))?.championAlias, 'Bard')
})

test('takes the champion also from a raw name that ends in "_Name", as for Seraphine', () => {
  const player = { riotId: 'Tester#TEST', rawChampionName: 'game_character_Seraphine_Name' }
  assert.equal(parseSnapshot(body({ allPlayers: [player] }))?.championAlias, 'Seraphine')
})

test('finds me among ten players', () => {
  const other = { riotId: 'Other#1', rawChampionName: 'game_character_displayname_Teemo', isDead: true, scores: { kills: 9 } }
  const me = { riotId: 'Tester#TEST', rawChampionName: 'game_character_displayname_Taliyah', isDead: false }
  assert.equal(parseSnapshot(body({ allPlayers: [other, me] }))?.championAlias, 'Taliyah')
})

test('no active player and TFT give null', () => {
  assert.equal(parseSnapshot(body({ activePlayer: { error: 'Spectator mode' } })), null)
  assert.equal(parseSnapshot(body({ gameData: { gameMode: 'TFT', gameTime: 5 } })), null)
})

test('an unreadable body gives null and does not throw', () => {
  for (const bad of [null, undefined, 'x', 5, [], {}, { activePlayer: {} }, { activePlayer: { riotId: 'a#b' } }, body({ gameData: { gameTime: 'soon' } })]) assert.equal(parseSnapshot(bad), null)
})

test('missing players or events still give a snapshot, so recording can start', () => {
  const snapshot = parseSnapshot(body({ allPlayers: 'changed by a patch', events: null }))
  assert.equal(snapshot?.championAlias, '')
  assert.deepEqual(snapshot?.events, [])
})

test('events without ID, name or time are left out', () =>
  assert.deepEqual(parseSnapshot(body({ events: { Events: [event(1), { EventName: 'x' }, null] } }))?.events, [event(1)]))

test('mergeEvents keeps repeated events once and does not change its arguments', () => {
  const stored = [event(1), event(2)]
  assert.deepEqual(mergeEvents(stored, [event(2), event(3)]), [event(1), event(2), event(3)])
  assert.deepEqual(mergeEvents(stored, [event(1, 900)]), [event(1), event(2), event(1, 900)])
  assert.equal(stored.length, 2)
  assert.equal(mergeEvents(stored, [event(1)]), stored)
})

test('only a spectated game and TFT are not my game, an unknown answer is', () => {
  assert.equal(isForeignGame(body({ activePlayer: { error: 'Spectator mode' } })), true)
  assert.equal(isForeignGame(body({ gameData: { gameMode: 'TFT', gameTime: 5 } })), true)
  for (const mine of [body(), body({ activePlayer: { renamed: 'a#b' } }), {}, null, 'x', []]) assert.equal(isForeignGame(mine), false)
})

test('knows the champion of every player, under each name the player has', () => {
  const player = (riotId: string, alias: string) => ({ riotId, riotIdGameName: riotId.split('#')[0], rawChampionName: `game_character_displayname_${alias}` })
  const snapshot = parseSnapshot(body({ allPlayers: [player('Tester#TEST', 'Jinx'), player('Other#1', 'MonkeyKing'), { riotId: 'NoChampion#1' }, null] }))
  assert.deepEqual(snapshot?.playerChampions, { 'Tester#TEST': 'Jinx', Tester: 'Jinx', 'Other#1': 'MonkeyKing', Other: 'MonkeyKing' })
})
