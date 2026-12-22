import test from 'node:test'
import assert from 'node:assert/strict'
import { PLAN, planAt, reach } from '../js/plans.js'
import { fromSan, play } from '../js/chess.js'

test('every plan is a real position with you to move, and its line can be played', () => {
  assert.ok(PLAN.length > 75)
  for (const { as, after, name, idea, moves } of PLAN) {
    let pos = reach(after)
    assert.equal(pos.turn, as, after)
    assert.ok(name && idea.length > 60, after)
    for (const san of moves.split(' ')) { const move = fromSan(pos, san); assert.ok(move, `${san} after ${after}`); pos = play(pos, move) }
  }
})

test('finds a plan however you got to the position, and only for your side', () => {
  assert.equal(planAt(reach('e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3'), 'b').name, 'Open Sicilian, d6')
  assert.equal(planAt(reach('Nf3 c5 e4'), 'b').after, 'e4 c5 Nf3')
  assert.equal(planAt(reach('d4 d5'), 'b'), undefined)
  assert.equal(new Set(PLAN.map(p => p.as + p.after)).size, PLAN.length)
})
