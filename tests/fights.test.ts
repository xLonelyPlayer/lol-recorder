import assert from 'node:assert/strict'
import { test } from 'node:test'
import { describeFights, findFight, isRiotTimeline, type FightPlayer } from '../src/calc/fights.ts'
import { toMyTotals, toSides, toUsedSpells } from '../web/fights.js'

const player = (id: number, champion: string, isMe = false): FightPlayer => ({ id, championId: id * 10, champion, name: `Player${id}`, isMe })
/** Team one is 1 and 2, team two is 6 and 7. I am 1. */
const teams = [[player(1, 'Taliyah', true), player(2, 'Nami')], [player(6, 'Zed'), player(7, 'Lux')]]

const hit = (participantId: number, spellName: string, spellSlot: number, damage: object, more: object = {}) =>
  ({ basic: false, magicDamage: 0, physicalDamage: 0, trueDamage: 0, name: 'x', type: 'OTHER', participantId, spellName, spellSlot, ...damage, ...more })
const kill = (changes: object = {}) =>
  ({ type: 'CHAMPION_KILL', timestamp: 60000, killerId: 1, victimId: 6, victimDamageReceived: [], victimDamageDealt: [], ...changes })
const timeline = (...events: object[]) => ({ info: { frames: [{ timestamp: 0, events: [] }, { timestamp: 60000, events: [{ type: 'LEVEL_UP', timestamp: 1 }, ...events] }] } })
const only = (changes: object) => describeFights(timeline(kill(changes)), teams)[0]!
/** Spell names of one hit on the victim. */
const nameOf = (spellName: string, spellSlot: number, more: object = {}) => only({ victimDamageReceived: [hit(1, spellName, spellSlot, { magicDamage: 5 }, more)] }).received[0]!.spells[0]!.name

test('damage to the victim is grouped by player and spell, the most first', () => {
  const { victim, received } = only({ victimDamageReceived: [
    hit(2, 'namiw', 1, { magicDamage: 90 }),
    hit(1, 'taliyahe', 2, { magicDamage: 100 }),
    hit(1, 'taliyahq', 0, { magicDamage: 300, trueDamage: 20 }),
    hit(1, 'taliyahq', 0, { magicDamage: 50 }),
  ] })
  assert.deepEqual(victim, { championId: 60, name: 'Zed', isMe: false })
  assert.deepEqual(received, [
    { championId: 10, name: 'Taliyah', isMe: true, total: 470, spells: [
      { name: 'Q', physical: 0, magic: 350, true: 20, total: 370 },
      { name: 'E', physical: 0, magic: 100, true: 0, total: 100 },
    ] },
    { championId: 20, name: 'Nami', isMe: false, total: 90, spells: [{ name: 'W', physical: 0, magic: 90, true: 0, total: 90 }] },
  ])
})

test('damage of the victim is grouped by the player who got it', () => {
  // Riot puts the victim into the name and the target into the number.
  const { dealt } = only({ victimDamageDealt: [hit(1, 'zedq', 0, { physicalDamage: 227 }, { name: 'Zed' }), hit(2, 'zedq', 0, { physicalDamage: 30 }, { name: 'Zed' })] })
  assert.deepEqual(dealt.map(({ name, total }) => [name, total]), [['Taliyah', 227], ['Nami', 30]])
})

test('spells get the name of their key', () => {
  assert.deepEqual([['taliyahq', 0], ['taliyahw', 1], ['taliyahe', 2], ['luxr', 3]].map(([name, slot]) => nameOf(name as string, slot as number)), ['Q', 'W', 'E', 'R'])
  assert.equal(nameOf('', 2), 'E')
  assert.equal(nameOf('shenq', 0, { basic: true }), 'Q') // an attack that a spell made stronger
})

test('attacks, passives, summoner spells and burns have their own names', () => {
  assert.equal(nameOf('zedbasicattack', 64, { basic: true }), 'Attacks')
  assert.equal(nameOf('dianabasicattack', 0, { basic: true }), 'Attacks')
  assert.equal(nameOf('', -1, { basic: true }), 'Attacks')
  assert.equal(nameOf('sennapassive', 63), 'Passive')
  assert.equal(nameOf('dariushemomarker', 63), 'Passive')
  assert.equal(nameOf('caitlynpassive', 0), 'Passive')
  assert.equal(nameOf('ekkowpassive', 1), 'W')
  assert.equal(nameOf('summonerdot', 4), 'Ignite')
  assert.equal(nameOf('s5_summonersmiteplayerganker', 5), 'Smite')
  assert.equal(nameOf('burning', 63), 'Burn')
  assert.equal(nameOf('burning', 2), 'Burn')
})

test('damage without a name is not claimed as Q, which has slot 0 too', () => {
  for (const slot of [0, -1, 7, 52, 3144]) assert.equal(nameOf('', slot), 'Other', String(slot))
  assert.equal(nameOf('6631active', 7), 'Other')
})

test('turrets, minions and monsters are one group each, also when a player is given', () => {
  const { received } = only({ victimDamageReceived: [
    hit(0, 'turretbasicattack', 46, { physicalDamage: 200 }, { type: 'TOWER', basic: true }),
    hit(0, 'turretbasicattack2', 47, { physicalDamage: 300 }, { type: 'TOWER', basic: true }),
    hit(1, 'summonersmiteavataroffensive', 4, { magicDamage: 40 }, { type: 'MINION' }),
    hit(0, 'sru_grompbasicattack', 64, { magicDamage: 59 }, { type: 'MONSTER', basic: true }),
  ] })
  assert.deepEqual(received.map(({ name, championId, total }) => [name, championId, total]), [['Turrets', null, 500], ['Monsters', null, 59], ['Minions', null, 40]])
})

test('damage that Riot puts on a teammate of the victim or on nobody has no player', () => {
  const { received } = only({ victimDamageReceived: [hit(7, 'burning', 63, { magicDamage: 5 }), hit(0, 'x', 63, { magicDamage: 6 })] })
  assert.deepEqual(received.map(({ name, championId, total }) => [name, championId, total]), [['Unknown', null, 11]])
})

test('hits without damage are left out', () => {
  assert.deepEqual(only({ victimDamageReceived: [hit(1, 'taliyahw', 1, {})] }).received, [])
})

test('a duel has one player on each side and no assists', () => {
  const byMe = [hit(1, 'taliyahq', 0, { magicDamage: 5 })]
  const byBoth = [...byMe, hit(2, 'namiw', 1, { magicDamage: 5 })]
  const turret = hit(0, 't', 46, { physicalDamage: 5 }, { type: 'TOWER' })
  assert.equal(only({ victimDamageReceived: byMe, victimDamageDealt: byMe }).isDuel, true)
  assert.equal(only({ victimDamageReceived: byMe }).isDuel, true) // the victim did nothing
  assert.equal(only({ victimDamageReceived: byBoth }).isDuel, false)
  assert.equal(only({ victimDamageReceived: byMe, victimDamageDealt: byBoth }).isDuel, false)
  assert.equal(only({ victimDamageReceived: byMe, assistingParticipantIds: [2] }).isDuel, false)
  assert.equal(only({ victimDamageReceived: [...byMe, turret] }).isDuel, false)
  assert.equal(only({ victimDamageReceived: [turret], killerId: 0 }).isDuel, false)
})

test('only kills of known players count, and odd answers give nothing', () => {
  assert.equal(describeFights(timeline(kill(), kill({ victimId: 99 })), teams).length, 1)
  for (const odd of [null, {}, { info: null }, { info: { frames: [{}] } }, 'text']) assert.deepEqual(describeFights(odd, teams), [])
  assert.deepEqual(only({ victimDamageReceived: undefined, victimDamageDealt: undefined }).received, [])
})

test('an answer of Riot counts only with frames', () => {
  assert.equal(isRiotTimeline(timeline()), true)
  for (const odd of [null, {}, { info: { frames: [] } }, { frames: [{}] }]) assert.equal(isRiotTimeline(odd), false)
})

const event = (EventTime: number, VictimName?: string) => ({ EventID: 1, EventName: 'ChampionKill', EventTime, VictimName })

test('finds the fight of a kill by time and victim', () => {
  const fights = describeFights(timeline(kill(), kill({ timestamp: 60020, victimId: 7 }), kill({ timestamp: 90000 })), teams)
  assert.equal(findFight(event(60.07, 'Player6'), fights)?.victim.name, 'Zed')
  assert.equal(findFight(event(60.03, 'Player7'), fights)?.victim.name, 'Lux')
  assert.equal(findFight(event(60.07, 'Zed'), fights)?.victim.name, 'Zed') // hides the name, so the game says the champion
  assert.equal(findFight(event(60.03, 'Someone'), fights)?.victim.name, 'Lux') // the closest one
  assert.equal(findFight(event(90.05, 'Player6'), fights)?.atMs, 90000)
  assert.equal(findFight(event(75, 'Player6'), fights), null)
  assert.equal(findFight({ ...event(60, 'Player6'), EventName: 'DragonKill' }, fights), null)
})

test('each direction of the damage has a title and a total', () => {
  const group = (total: number) => ({ championId: 1, name: 'x', isMe: false, total, spells: [] })
  const [received, dealt] = [[group(1200), group(300)], [group(450)]]
  const ahri = { victim: { name: 'Ahri', isMe: false }, received, dealt }
  assert.deepEqual(toSides(ahri), [{ title: 'Damage to Ahri', total: 1500, groups: received, isByVictim: false }, { title: 'Damage from Ahri', total: 450, groups: dealt, isByVictim: true }])
  assert.deepEqual(toSides({ ...ahri, victim: { name: 'Taliyah', isMe: true }, dealt: [] }), [{ title: 'Damage to you', total: 1500, groups: received, isByVictim: false }])
})

test('R, Ignite and Smite are pointed out once each, other spells are not', () => {
  const group = (...names: string[]) => ({ spells: names.map(name => ({ name })) })
  assert.deepEqual(toUsedSpells([group('Q', 'Ignite', 'Attacks'), group('R', 'Ignite')]).map(({ name }) => name), ['R', 'Ignite'])
  assert.deepEqual(toUsedSpells([group('Q', 'Burn', 'Other')]), [])
})

/** I am 1 and Zed is 6. In his death `mine` is my damage to him, in my death it is what Riot counted there. */
const zedDies = (mine: number, his: number) => kill({ victimDamageReceived: [hit(1, 'taliyahq', 0, { magicDamage: mine }), hit(2, 'namiw', 1, { magicDamage: 90 })], victimDamageDealt: [hit(1, 'zedq', 0, { physicalDamage: his }), hit(2, 'zedq', 0, { physicalDamage: 40 })] })
const iDie = (...[received, dealt]: readonly (readonly object[])[]) => kill({ killerId: 6, victimId: 1, victimDamageReceived: received, victimDamageDealt: dealt })
const totalsOf = (...kills: object[]) => toMyTotals(describeFights(timeline(...kills), teams))

test('the totals of a group are my damage only, over all of its deaths', () => {
  const luxDies = kill({ victimId: 7, victimDamageReceived: [hit(1, 'taliyahe', 2, { magicDamage: 200 })], victimDamageDealt: [] })
  assert.deepEqual(totalsOf(zedDies(300, 120), luxDies), { dealt: 500, taken: 120 })
})

test('damage that two deaths both have counts once, the larger one', () => {
  const myDeath = iDie([hit(6, 'zedq', 0, { physicalDamage: 150 }), hit(7, 'luxq', 0, { magicDamage: 70 })], [hit(6, 'taliyahq', 0, { magicDamage: 250 }), hit(7, 'taliyahq', 0, { magicDamage: 30 })])
  assert.deepEqual(totalsOf(zedDies(300, 120), myDeath), { dealt: 330, taken: 220 })
})

test('turrets and minions that hurt me count as damage taken', () =>
  assert.deepEqual(totalsOf(iDie([hit(6, 'zedq', 0, { physicalDamage: 150 }), hit(0, '', 0, { physicalDamage: 500 }, { type: 'TOWER' })], [])), { dealt: 0, taken: 650 }))

test('a group without damage from Riot has no totals', () => assert.equal(toMyTotals([]), null))
