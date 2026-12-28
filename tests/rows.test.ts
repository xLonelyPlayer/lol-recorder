import assert from 'node:assert/strict'
import { test } from 'node:test'
import { toRow } from '../src/calc/rows.ts'
import { emptyRecord } from './helpers.ts'

test('a recorded game becomes one row', () =>
  assert.deepEqual(toRow({ ...emptyRecord, gameTimeSeconds: 1749.3, starred: true }, true), {
    key: emptyRecord.id, recordId: emptyRecord.id, startedAt: emptyRecord.startedAt, champion: 'Jinx', result: 'unknown',
    scores: { kills: 0, deaths: 0, assists: 0, cs: 0 }, durationSeconds: 1749, queue: 'CLASSIC', hasVideo: true, starred: true,
  }))
