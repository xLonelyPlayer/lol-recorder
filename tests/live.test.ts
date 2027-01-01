import assert from 'node:assert/strict'
import { test } from 'node:test'
import { describeLive } from '../src/calc/live.ts'
import { parseThings } from '../src/calc/match.ts'

const names = { champions: [{ id: 222, alias: 'Jinx', name: 'Jinx' }, { id: 62, alias: 'MonkeyKing', name: 'Wukong' }], queues: [] }
const things = parseThings(
  [{ id: 6631, name: 'Stridebreaker', iconPath: '/items/6631.png', priceTotal: 3300 }, { id: 2003, name: 'Health Potion', iconPath: '/items/2003.png', priceTotal: 50 }],
  [{ id: 4, name: 'Flash', iconPath: '/spells/flash.png', cooldown: 300 }, { id: 2203, name: 'Flash', iconPath: '/spells/other-mode.png', cooldown: 0 }],
  [])

const player = (riotIdGameName: string, team: string, alias: string, changes: object = {}) => ({
  riotId: `${riotIdGameName}#TAG`, riotIdGameName, team, rawChampionName: `game_character_displayname_${alias}`, championName: `${alias} in Portuguese`,
  level: 7, isDead: false, respawnTimer: 0, items: [], scores: { kills: 0, deaths: 0, assists: 0, creepScore: 0, wardScore: 0 },
  summonerSpells: { summonerSpellOne: { displayName: 'Flash' }, summonerSpellTwo: { displayName: 'Teleporte' } },
  ...changes,
})
const event = (EventID: number, EventName: string, KillerName: string, more: object = {}) => ({ EventID, EventName, EventTime: EventID, KillerName, ...more })

const body = {
  activePlayer: { riotId: 'Tester#TAG', riotIdGameName: 'Tester', currentGold: 812.7 },
  allPlayers: [
    player('Enemy', 'CHAOS', 'MonkeyKing', { isDead: true, respawnTimer: 12.3, scores: { kills: 2, deaths: 1, assists: 0, creepScore: 50, wardScore: 3.6 } }),
    player('Tester', 'ORDER', 'Jinx', {
      scores: { kills: 3, deaths: 1, assists: 2, creepScore: 90, wardScore: 8.2 },
      // The game sends only the price of the last step, and the slots in any order.
      items: [{ itemID: 2003, count: 2, slot: 1, price: 50, displayName: 'Potion' }, { itemID: 6631, count: 1, slot: 0, price: 750, displayName: 'Stride' }, { itemID: 9999, count: 1, slot: 2, price: 100, displayName: 'New item' }],
    }),
    player('Friend', 'ORDER', 'Briar'),
  ],
  events: { Events: [
    event(1, 'DragonKill', 'Tester'), event(2, 'DragonKill', 'Enemy'), event(3, 'DragonKill', 'Friend'), event(4, 'HordeKill', 'Enemy'), event(5, 'BaronKill', 'Tester'), event(6, 'HeraldKill', 'Friend'),
    event(7, 'TurretKilled', 'Minion_T100', { TurretKilled: 'Turret_TChaos_L0_P3_511845594' }), event(8, 'TurretKilled', 'Enemy', { TurretKilled: 'Turret_T1_L_03_A' }), event(9, 'TurretKilled', 'Tester', { TurretKilled: 'Turret_T2_C_05_A' }),
  ] },
  gameData: { gameMode: 'CLASSIC', gameTime: 600.4 },
}

test('describes both teams of the running game, mine first', () => {
  const live = describeLive(body, names, things)!
  assert.equal(live.gameTimeSeconds, 600.4)
  assert.equal(live.gold, 812)
  assert.deepEqual(live.teams.map(team => team.isMine), [true, false])
  const [mine, theirs] = live.teams
  assert.deepEqual({ ...mine, players: mine!.players.length }, { isMine: true, kills: 3, itemGold: 3400, towers: 2, dragons: 2, barons: 1, heralds: 1, grubs: 0, players: 2 })
  assert.deepEqual({ ...theirs, players: theirs!.players.length }, { isMine: false, kills: 2, itemGold: 0, towers: 1, dragons: 1, barons: 0, heralds: 0, grubs: 1, players: 1 })
})

test('a player has the champion of the stored names, the full price of the items, and the items in the order of their slots', () => {
  const [me, friend] = describeLive(body, names, things)!.teams[0]!.players
  assert.deepEqual({ ...me, items: me!.items.map(item => [item.id, item.name, item.price]), spells: me!.spells.map(spell => [spell.id, spell.name, spell.cooldownSeconds]) }, {
    isMe: true, championId: 222, champion: 'Jinx', name: 'Tester', level: 7, isDead: false, respawnSeconds: 0, kills: 3, deaths: 1, assists: 2, cs: 90, wardScore: 8, itemGold: 3400,
    items: [[6631, 'Stride', 3300], [2003, 'Potion', 50], [9999, 'New item', 0]],
    spells: [[4, 'Flash', 300], [0, 'Teleporte', 0]],
  })
  // A champion that the stored names do not have yet keeps the name of the game.
  assert.deepEqual([friend!.isMe, friend!.championId, friend!.champion], [false, null, 'Briar in Portuguese'])
})

test('a dead player has the whole seconds until the respawn', () => {
  const enemy = describeLive(body, names, things)!.teams[1]!.players[0]!
  assert.deepEqual([enemy.champion, enemy.isDead, enemy.respawnSeconds, enemy.wardScore], ['Wukong', true, 13, 4])
})

test('no game, a spectated game and an unreadable answer give null and do not throw', () => {
  for (const bad of [null, undefined, 'x', {}, { ...body, activePlayer: { error: 'Spectator mode' } }, { ...body, gameData: { gameMode: 'TFT', gameTime: 5 } }]) assert.equal(describeLive(bad, names, things), null)
})

test('a game in a shape that a patch changed still gives what is left', () => {
  const live = describeLive({ ...body, allPlayers: [{ riotId: 'Tester#TAG', team: 'ORDER', items: 'none', summonerSpells: null, scores: 5 }], events: null }, names, things)!
  assert.deepEqual(live.teams.map(team => team.players.length), [1])
  assert.deepEqual(live.teams[0]!.players[0]!.items, [])
})
