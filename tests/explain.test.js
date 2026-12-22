import test from 'node:test'
import assert from 'node:assert/strict'
import { parseFen, fromUci } from '../js/chess.js'
import { explain } from '../js/explain.js'

const told = (fen, played, best, reply) => {
  const before = parseFen(fen)
  return explain({ before, move: fromUci(before, played), best: { cp: 0, ...best }, reply: { cp: 0, ...reply } })
}

test('a piece put where it can be taken', () => {
  const { lesson, wrong } = told('rnbqkb1r/pppp1ppp/5n2/4p3/4P3/3P4/PPP2PPP/RNBQKBNR w KQkq - 0 3', 'd1g4', { pv: ['g1f3'] }, { pv: ['f6g4'] })
  assert.equal(lesson, 'loose')
  assert.equal(wrong, 'You put your queen on g4 where their knight can take it, and nothing is guarding it.')
})

test('a guard that walked away', () => {
  const { wrong } = told('rn2kb1r/pppbpppp/1q3n2/1B6/3P4/N7/PPP2PPP/R1BQK1NR w KQkq - 3 7', 'a3c4', { pv: ['c2c4'] }, { pv: ['b6b5'] })
  assert.equal(wrong, 'Your knight was guarding your bishop on b5. Once it moved, Qxb5 takes it for free.')
})

test('a free piece left on the board', () => {
  const { lesson, wrong } = told('4rrk1/pp2b1pp/8/2Pp4/1P1PpB2/P7/5PPP/R4RK1 b - - 0 19', 'a7a6', { pv: ['f8f4'] }, { pv: ['f4e3'] })
  assert.equal(lesson, 'greedy')
  assert.equal(wrong, 'You could have taken their bishop on f4 for free. Nothing was guarding it.')
})

test('taking a queen matters more than the rook you lost instead', () => {
  const { lesson } = told('2r1k3/pp1b1p1r/3p2Qb/3Pp3/4P3/2N5/PR2BPP1/4K2R b K - 0 21', 'a7a6', { pv: ['f7g6'] }, { pv: ['g6h7'] })
  assert.equal(lesson, 'greedy')
})

test('a fork allowed, and the same fork missed', () => {
  const allowed = told('r3k3/pp3ppp/8/1N6/8/8/PPP2PPP/4K3 b - - 0 20', 'h7h6', { pv: ['a8c8'] }, { pv: ['b5c7', 'e8d7', 'c7a8'] })
  assert.equal(allowed.lesson, 'fork')
  assert.match(allowed.wrong, /Nc7\+ hits your king and your rook/)
  const missed = told('r3k3/pp3ppp/8/1N6/8/8/PPP2PPP/4K3 w - - 0 20', 'a2a3', { pv: ['b5c7', 'e8d7', 'c7a8'] }, { pv: ['a8c8'] })
  assert.equal(missed.lesson, 'missedFork')
})

test('checkmates come before everything else', () => {
  const fen = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3'
  const { lesson, wrong } = told(fen, 'g8f6', { pv: ['g7g6'] }, { mate: 1, pv: ['h5f7'] })
  assert.equal(lesson, 'mated')
  assert.equal(wrong, 'Nf6 allows Qxf7#, and that’s checkmate.')
})

test('a pawn pulled away from the king', () => {
  const { lesson, better } = told('r1r4k/3nq2b/1pp4p/p2pPp2/N3n3/P3Pp1P/1P4P1/R1RQBBK1 w - - 0 25', 'g2f3', { pv: ['d1f3'] }, { pv: ['c8g8'] })
  assert.equal(lesson, 'king')
  assert.equal(better, 'Qxf3 was stronger: it keeps your king covered.')
})

test('does not invent a tactic when there is none', () => {
  const { lesson, wrong, better } = told('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', 'a2a4', { pv: ['f1c4'] }, { pv: ['g8f6'] })
  assert.equal(lesson, 'quiet')
  assert.equal(wrong, 'a4 doesn’t lose a piece, but it makes your position worse. They answer with Nf6.')
  assert.equal(better, 'Bc4 was stronger: it brings your bishop into the game.')
})
