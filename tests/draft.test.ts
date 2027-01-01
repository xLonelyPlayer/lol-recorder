import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { describeDraft, parseDraft } from '../src/calc/draft.ts'
import { parseNames } from '../src/calc/history.ts'

const read = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'))
const session = read('champion-select.json') // a real ranked one after the last pick, I am cell 3
const stored = { puuid: 'puuid-0', match: read('match-detail.json') }
const names = parseNames([{ id: 163, name: 'Taliyah', alias: 'Taliyah' }], [])

test('bans and picks of a real champion select, in their order', () => {
  const draft = parseDraft(session)!
  assert.equal(draft.gameId, 5000)
  const idsOf = (type: string, isMyTeam: boolean) => draft.turns.filter(turn => turn.type === type && turn.isMyTeam === isMyTeam).map(turn => turn.championId)
  assert.deepEqual(idsOf('ban', true), [102, 53, 0, 238, 805])
  assert.deepEqual(idsOf('ban', false), [157, 84, 51, 82, 238])
  assert.deepEqual(draft.turns.filter(turn => turn.type === 'pick').map(turn => turn.championId), [120, 103, 12, 267, 42, 523, 86, 163, 36, 32])
  assert.deepEqual(draft.turns.filter(turn => turn.isMe).map(turn => [turn.type, turn.championId]), [['ban', 238], ['pick', 163]])
})

test('a champion that is only shown is not a pick yet', () => {
  const undecided = { ...session, actions: session.actions.map((group: any[]) => group.map(action => action.actorCellId === 9 && action.type === 'pick' ? { ...action, completed: false } : action)) }
  assert.equal(parseDraft(undecided)!.turns.length, 19)
})

test('nothing outside of champion select, without turns or without a game ID', () => {
  for (const bad of [null, {}, { errorCode: 'RPC_ERROR' }, { ...session, actions: [] }, { ...session, actions: 'x' }, { ...session, gameId: 0 }]) assert.equal(parseDraft(bad), null)
})

test('champions get their names, a ban that was not used has none', () => {
  const turns = describeDraft(parseDraft(session), stored, names)
  assert.equal(turns.length, 20)
  assert.equal(turns[2]!.champion, null)
  assert.deepEqual(turns.find(turn => turn.isMe && turn.type === 'pick')!.champion, { id: 163, name: 'Taliyah' })
  assert.deepEqual(turns[0]!.champion, { id: 102, name: 'Champion 102' })
})

test('without a recorded champion select, the bans come from the match', () => {
  const turns = describeDraft(null, stored, names)
  assert.ok(turns.every(turn => turn.type === 'ban'))
  const myTeamId = stored.match.participants.find((participant: any) => participant.championId === 163).teamId
  const bansOf = (isMine: boolean) => stored.match.teams.filter((team: any) => (team.teamId === myTeamId) === isMine).flatMap((team: any) => team.bans.map((ban: any) => ban.championId))
  for (const isMine of [true, false]) assert.deepEqual(turns.filter(turn => turn.isMyTeam === isMine).map(turn => turn.champion?.id), bansOf(isMine))
  assert.deepEqual(describeDraft(null, undefined, names), [])
})
