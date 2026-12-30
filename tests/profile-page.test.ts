import assert from 'node:assert/strict'
import { test } from 'node:test'
import { toRankTitle, toWinRate } from '../web/profile.js'
import { toRatio } from '../web/elements.js'

const rank = { queue: 'solo', tier: 'Emerald', division: 'I', points: 96, wins: 189, losses: 179, placementsLeft: 0 }
const unranked = { ...rank, tier: null, division: null }

test('the title of a rank', () => {
  assert.equal(toRankTitle(rank), 'Emerald I, 96 LP')
  assert.equal(toRankTitle({ ...rank, tier: 'Master', division: null, points: 120 }), 'Master, 120 LP')
  assert.equal(toRankTitle(unranked), 'Unranked')
  assert.equal(toRankTitle({ ...unranked, placementsLeft: 3 }), 'Unranked, 3 placement games left')
  assert.equal(toRankTitle({ ...unranked, placementsLeft: 1 }), 'Unranked, 1 placement game left')
})

test('the win rate, and nothing without games', () => {
  assert.equal(toWinRate(rank), '51%')
  assert.equal(toWinRate({ wins: 0, losses: 0 }), '')
})

test('the ratio of kills and assists to deaths', () => {
  assert.equal(toRatio({ kills: 4, deaths: 2, assists: 6 }), toRatio({ kills: 10, deaths: 2, assists: 0 }))
  assert.match(toRatio({ kills: 4, deaths: 2, assists: 6 }, ' KDA'), /^5[.,]0 KDA$/)
  assert.equal(toRatio({ kills: 4, deaths: 0, assists: 6 }, ' KDA'), 'Never died')
})
