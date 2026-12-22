import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { parsePgn } from '../js/pgn.js'
import { review } from '../js/review.js'
import { chance } from '../js/engine.js'
import { startEngine } from './stockfish.js'

const engine = startEngine()
after(() => engine.stop())

test('finds the move that lost a queen, and who it cost', async () => {
  const game = parsePgn('[TimeControl "600"]\n1. e4 {[%clk 0:09:58]} e5 {[%clk 0:09:58]} 2. Qg4 {[%clk 0:09:55]} Nf6 {[%clk 0:09:50]} 3. a3 {[%clk 0:09:53]} Nxg4 {[%clk 0:09:40]} *')
  const { moments, marks, accuracy } = await review(game, 'w', engine)
  assert.equal(marks[4], 'blunder')
  assert.equal(moments.at(-1).ply, 4)
  assert.equal(moments.at(-1).lesson, 'tactic')
  assert.equal(moments.at(-1).seconds, 2)
  assert.ok(accuracy < 80)
  assert.equal((await review(game, 'b', engine)).moments.length, 0)
})

test('finds the checkmate walked into', async () => {
  const { moments } = await review(parsePgn('1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7#'), 'b', engine)
  assert.equal(moments[0].lesson, 'mated')
  assert.ok(moments[0].good.length)
})

test('winning chances run from 0 to 100', () => {
  assert.equal(chance({ cp: 0 }), 50)
  assert.equal(chance({ mate: 3 }), 100)
  assert.equal(chance({ mate: -1 }), 0)
})
