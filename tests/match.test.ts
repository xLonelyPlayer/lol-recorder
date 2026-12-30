import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { parseNames } from '../src/calc/history.ts'
import { describeMatch, hasFrames, iconsOf, parseThings } from '../src/calc/match.ts'

const detail = JSON.parse(readFileSync(new URL('./fixtures/match-detail.json', import.meta.url), 'utf8')) // ten participants, I am puuid-0
const stored = { puuid: 'puuid-0', match: detail }
const names = parseNames([{ id: 163, name: 'Taliyah', alias: 'Taliyah' }], [])
const things = parseThings(
  [{ id: 3340, name: 'Ward', iconPath: '/items/ward.png' }, { id: 3036, name: 'Bow', iconPath: '/items/bow.png' }],
  [{ id: 4, name: 'Flash', iconPath: '/spells/flash.png' }],
  [
    { id: 8112, name: 'Electrocute', iconPath: '/runes/electrocute.png', endOfGameStatDescs: ['Total damage: @eogvar1@'] },
    { id: 8106, name: 'Ultimate Hunter', iconPath: '/runes/hunter.png', endOfGameStatDescs: ['Stacks: @eogvar1@', 'Speed: <speed>@eogvar2@%</speed>'] },
    { id: 9104, name: 'Legend', iconPath: '/runes/legend.png', endOfGameStatDescs: ['Completed: @eogvar1@:@eogvar2@'] },
    { id: 8304, name: 'Footwear', iconPath: '/runes/footwear.png', endOfGameStatDescs: ['Arrived: @eogvar1@:@eogvar2@@eogvar3@'] },
    { id: 8347, name: 'Insight', iconPath: '/runes/insight.png', endOfGameStatDescs: ['--'] },
    { id: 8008, name: 'Lethal Tempo', iconPath: '/runes/tempo.png', endOfGameStatDescs: ['Time at full speed: @eogvar1@:@eogvar2@<br>Damage: @eogvar2@'] },
  ])
/** The match with other runes for the first player: ID and three values each. */
const withRunes = (runes: readonly (readonly [number, number, number, number])[]) => ({ puuid: 'puuid-0', match: { ...detail, participants: detail.participants.map((participant: any) => participant.participantId !== 1 ? participant : { ...participant,
  stats: { ...participant.stats, ...Object.fromEntries(runes.flatMap(([id, ...values], i) => [[`perk${i}`, id], ...values.map((value, n) => [`perk${i}Var${n + 1}`, value])])) } }) } })
const runesOfFirst = (match: ReturnType<typeof withRunes>) => describeMatch(match, timeline, names, things).teams[0]!.players[0]!.runes
const frame = (timestamp: number, gold: number) => ({ timestamp, events: [], participantFrames: Object.fromEntries(
  Array.from({ length: 10 }, (_, i) => [i + 1, { participantId: i + 1, totalGold: gold + i, minionsKilled: gold / 100, jungleMinionsKilled: i }])) })
const timeline = { frames: [frame(0, 500), frame(60004, 700), frame(90000, 900)] }
/** Without the text for the box, which has its own test. */
const named = (thing: { readonly id: number; readonly name: string } | null | undefined) => thing && { id: thing.id, name: thing.name }
const statsOf = (id: number) => detail.participants.find((p: any) => p.participantId === id).stats

test('describes all ten players in their teams, and knows who I am', () => {
  const { teams } = describeMatch(stored, timeline, names, things)
  assert.deepEqual(teams.map(team => [team.id, team.isWin, team.players.length]), [[100, false, 5], [200, true, 5]])
  const mine = teams.flatMap(team => team.players).filter(player => player.isMe)
  assert.deepEqual(mine.map(player => [player.champion, player.championId]), [['Taliyah', 163]])
})

test('numbers of a player come from the match', () => {
  const player = describeMatch(stored, timeline, names, things).teams[0]!.players[0]!
  const stats = statsOf(1)
  const minutes = detail.gameDuration / 60
  const cs = stats.totalMinionsKilled + stats.neutralMinionsKilled
  assert.deepEqual([player.kills, player.deaths, player.assists, player.level], [stats.kills, stats.deaths, stats.assists, stats.champLevel])
  assert.deepEqual([player.cs, player.gold, player.damage, player.damageTaken, player.vision], [cs, stats.goldEarned, stats.totalDamageDealtToChampions, stats.totalDamageTaken, stats.visionScore])
  assert.ok(Math.abs(player.csPerMinute - cs / minutes) < 1e-9)
  assert.ok(Math.abs(player.goldPerMinute - stats.goldEarned / minutes) < 1e-9)
  assert.equal(player.name, 'Player1')
  assert.equal(player.champion, 'Champion 86') // not in the names
})

test('items keep their slots, an empty slot is null, unknown items keep their number', () => {
  const [first, second] = describeMatch(stored, timeline, names, things).teams[0]!.players
  assert.equal(first!.items.length, 7)
  assert.deepEqual([first!.items[0], first!.items[6]].map(named), [{ id: 3036, name: 'Bow' }, { id: 3340, name: 'Ward' }])
  assert.equal(second!.items[0], null)
  assert.deepEqual(named(second!.items[6]), { id: 3364, name: 'Item 3364' })
  assert.deepEqual(first!.spells.map(named), [{ id: 4, name: 'Flash' }, { id: 14, name: 'Spell 14' }])
})

test('items, spells and runes carry what the box beside them shows', () => {
  const described = parseThings(
    [{ id: 3036, name: 'Bow', iconPath: '/x', description: '<stats><attention>35</attention> AD</stats>', price: 650, priceTotal: 3300 }],
    [{ id: 4, name: 'Flash', iconPath: '/x', description: 'Teleports you.', cooldown: 300 }],
    [{ id: 8112, name: 'Electrocute', iconPath: '/x', shortDesc: 'Short', longDesc: 'Long <i>quote</i>', endOfGameStatDescs: [] }])
  const player = describeMatch(withRunes([[8112, 1, 0, 0]]), timeline, names, described).teams[0]!.players[0]!
  assert.deepEqual(player.items[0], { id: 3036, name: 'Bow', price: 3300, cooldownSeconds: 0, lines: [[{ text: '35', tone: 'number' }, { text: ' AD', tone: null }]] })
  assert.deepEqual(player.spells[0], { id: 4, name: 'Flash', price: 0, cooldownSeconds: 300, lines: [[{ text: 'Teleports you.', tone: null }]] })
  assert.deepEqual(player.runes[0], { id: 8112, name: 'Electrocute', price: 0, cooldownSeconds: 0, lines: [[{ text: 'Long ', tone: null }, { text: 'quote', tone: 'quiet' }]], values: [] })
  // An item that League removed has only its number.
  assert.deepEqual(player.items[6], { id: 3340, name: 'Item 3340', price: 0, cooldownSeconds: 0, lines: [] })
})

test('team totals and share of kills', () => {
  for (const team of describeMatch(stored, timeline, names, things).teams) {
    const sum = (pick: (player: typeof team.players[number]) => number) => team.players.reduce((total, player) => total + pick(player), 0)
    assert.equal(team.kills, sum(player => player.kills))
    assert.equal(team.gold, sum(player => player.gold))
    for (const player of team.players) assert.ok(Math.abs(player.killShare - (player.kills + player.assists) / team.kills) < 1e-9)
  }
  const { towers, dragons, barons, heralds, grubs } = describeMatch(stored, timeline, names, things).teams[0]!
  assert.deepEqual({ towers, dragons, barons, heralds, grubs }, { towers: 7, dragons: 2, barons: 0, heralds: 1, grubs: 0 })
})

test('gold and CS at each minute come from the timeline', () => {
  const { timesMs, teams } = describeMatch(stored, timeline, names, things)
  assert.deepEqual(timesMs, [0, 60004, 90000])
  assert.deepEqual(teams[0]!.players[2]!.goldAt, [502, 702, 902])
  assert.deepEqual(teams[0]!.players[2]!.csAt, [7, 9, 11])
})

test('without a timeline the rest is still there', () => {
  for (const missing of [null, {}, { frames: [] }, { frames: 'x' }]) {
    const { timesMs, teams } = describeMatch(stored, missing, names, things)
    assert.deepEqual([timesMs, teams[0]!.players[0]!.goldAt, teams[0]!.players[0]!.csAt], [[], [], []])
    assert.equal(hasFrames(missing), false)
  }
  assert.equal(hasFrames(timeline), true)
})

test('a match without kills or length gives zeros, never NaN', () => {
  const quiet = { ...detail, gameDuration: 0, participants: detail.participants.map((p: any) => ({ ...p, stats: {} })) }
  const player = describeMatch({ puuid: 'puuid-0', match: quiet }, null, names, things).teams[0]!.players[0]!
  assert.deepEqual([player.killShare, player.csPerMinute, player.goldPerMinute, player.items], [0, 0, 0, Array(7).fill(null)])
})

test('icons of all champions, known items and known spells, each once', () => {
  const icons = iconsOf([stored, stored], [163, 9999], things)
  const files = icons.map(icon => `${icon.kind}-${icon.id}`)
  assert.equal(new Set(files).size, files.length)
  assert.equal(icons.filter(icon => icon.kind === 'champion').length, new Set([9999, ...detail.participants.map((p: any) => p.championId), ...detail.teams.flatMap((team: any) => team.bans.map((ban: any) => ban.championId))]).size)
  assert.deepEqual(icons.find(icon => icon.kind === 'item' && icon.id === 3340), { kind: 'item', id: 3340, path: '/items/ward.png' })
  assert.deepEqual(icons.filter(icon => icon.kind === 'spell'), [{ kind: 'spell', id: 4, path: '/spells/flash.png' }])
  assert.ok(!files.includes('item-3364'))
  const withoutBan = { puuid: 'puuid-0', match: { ...detail, teams: [{ teamId: 100, bans: [{ championId: -1 }] }] } }
  assert.ok(iconsOf([withoutBan], [], things).every(icon => icon.id > 0))
})

test('runes have their values with the texts of League', () => {
  const runes = runesOfFirst(withRunes([[8112, 1314, 0, 0], [8106, 5, 31, 0], [9104, 16, 5, 0], [8304, 9, 4, 5], [8347, 0, 0, 0], [8008, 328, 352, 0]]))
  assert.deepEqual(runes.map(rune => ({ ...named(rune), values: rune.values })), [
    { id: 8112, name: 'Electrocute', values: [{ label: 'Total damage', value: '1314' }] },
    { id: 8106, name: 'Ultimate Hunter', values: [{ label: 'Stacks', value: '5' }, { label: 'Speed', value: '31%' }] },
    { id: 9104, name: 'Legend', values: [{ label: 'Completed', value: '16:05' }] },
    { id: 8304, name: 'Footwear', values: [{ label: 'Arrived', value: '9:45' }] },
    { id: 8347, name: 'Insight', values: [] },
    // League describes its time with the damage value, so only the damage is true.
    { id: 8008, name: 'Lethal Tempo', values: [{ label: 'Damage', value: '352' }] },
  ])
})

test('a value that League could not count is left out', () => {
  assert.deepEqual(runesOfFirst(withRunes([[8112, -2147483648, 0, 0], [8106, 5, -1, 0]])).slice(0, 2).map(rune => rune.values), [[], [{ label: 'Stacks', value: '5' }]])
})

test('all ten players have runes, a mode without runes has none, an unknown rune keeps its number', () => {
  const players = describeMatch(stored, timeline, names, things).teams.flatMap(team => team.players)
  assert.deepEqual(players.map(player => player.runes.length), Array(10).fill(6))
  assert.deepEqual([named(players[0]!.runes[0]), players[0]!.runes[0]!.values], [{ id: 8230, name: 'Rune 8230' }, []])
  assert.deepEqual(runesOfFirst(withRunes(Array(6).fill([0, 0, 0, 0]))), [])
})

test('pictures of runes are fetched once', () => {
  const runes = iconsOf([withRunes([[8112, 1, 0, 0]]), withRunes([[8112, 2, 0, 0]])], [], things).filter(icon => icon.id === 8112)
  assert.deepEqual(runes, [{ kind: 'rune', id: 8112, path: '/runes/electrocute.png' }])
})
