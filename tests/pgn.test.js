import test from 'node:test'
import assert from 'node:assert/strict'
import { parsePgn, splitGames } from '../js/pgn.js'

const CHESSCOM = `[Event "Live Chess"]
[Site "Chess.com"]
[White "someone"]
[Black "you"]
[Result "0-1"]

1. f3 {[%clk 0:09:58.1]} 1... e5 {[%clk 0:09:57]} 2. g4 {[%clk 0:09:50]} 2... Qh4# {[%clk 0:09:55]} 0-1`

test('reads a Chess.com game with clock times', () => {
  const game = parsePgn(CHESSCOM)
  assert.equal(game.tags.Black, 'you')
  assert.deepEqual(game.moves.map(m => m.san), ['f3', 'e5', 'g4', 'Qh4#'])
  assert.deepEqual(game.moves.map(m => m.clock), [598, 597, 590, 595])
})

test('skips notes, sidelines and marks', () => {
  const game = parsePgn('1. e4! (1. d4 d5 (1... Nf6 2. c4)) e5 $1 2.Nf3 ; a note\n Nc6 3. Bb5 a6 *')
  assert.deepEqual(game.moves.map(m => m.san), ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6'])
})

test('splits a file of several games', () => assert.equal(splitGames(`${CHESSCOM}\n\n${CHESSCOM}\n`).length, 2))

test('says which move it could not read', () => {
  assert.throws(() => parsePgn('1. e4 e5 2. Ke4'), /"Ke4" after move 1/)
  assert.throws(() => parsePgn('hello'), /couldn't read/)
})
