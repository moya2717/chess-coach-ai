import test from 'node:test'
import assert from 'node:assert/strict'
import { parseFen, fromUci } from '../js/chess.js'
import { explain } from '../js/explain.js'

const told = (fen, played, best, reply, more = {}) => {
  const before = parseFen(fen)
  // A big score for whoever moves next unless the test says otherwise, so the pieces decide.
  return explain({ before, move: fromUci(before, played), best: { cp: 900, ...best }, reply: { cp: 900, ...reply }, ...more })
}

test('a piece put where it can be taken', () => {
  const { lesson, wrong } = told('rnbqkb1r/pppp1ppp/5n2/4p3/4P3/3P4/PPP2PPP/RNBQKBNR w KQkq - 0 3', 'd1g4', { pv: ['g1f3'] }, { pv: ['f6g4'] })
  assert.equal(lesson, 'put')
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

test('says why you can’t simply take back', () => {
  const { lesson, wrong, more } = told('rn1qkbnr/pp1b1ppp/4p3/1Bpp4/4P3/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 2 5', 'd2d3',
    { cp: 100, pv: ['b5d7', 'd8d7', 'e4d5', 'e6d5'] }, { cp: 290, pv: ['d7b5', 'c1g5', 'd8b6', 'e4d5', 'e6d5', 'c3b5', 'b6b5'] }, { back: { uci: 'c3b5', cp: 290, pv: ['d8a5', 'c2c3', 'a5b5'] } })
  assert.equal(lesson, 'guards')
  assert.match(wrong, /You can’t take back with Nxb5, because of Qa5\+, winning a knight/)
  assert.match(more.look, /The guard you counted on/)
})

test('a piece that was already under attack', () => {
  const { lesson, wrong } = told('6k1/5p1p/6p1/8/7b/5N2/5PPP/6K1 b - - 0 1', 'h7h5', { pv: ['h4f6'] }, { cp: 300, pv: ['f3h4'] })
  assert.equal(lesson, 'tactic')
  assert.match(wrong, /was already under attack/)
})

test('names what they were threatening, and only when they were', () => {
  const fen = 'r1bqkb1r/pppp1ppp/2n2n2/4p1N1/2B1P3/8/PPPP1PPP/RNBQK2R b KQkq - 5 4'
  const lines = [{ cp: 0, pv: ['d7d5', 'e4d5', 'c6a5'] }, { cp: 300, pv: ['g5f7', 'e8f7'] }]
  assert.match(told(fen, 'a7a6', ...lines, { threat: { cp: 600, pv: ['g5f7', 'd8e7', 'f7h8'] } }).more.first, /They were threatening Nxf7, winning a rook and a pawn/)
  assert.match(told(fen, 'a7a6', ...lines, { threat: { cp: 20, pv: ['d2d3', 'd7d6'] } }).more.first, /weren’t threatening to win anything/)
})

test('calls a stalemate a draw', () => {
  const { lesson, wrong } = told('7k/8/5K2/8/8/8/8/6Q1 w - - 0 1', 'g1g6', { mate: 1, pv: ['g1g7'] }, { cp: 0, pv: [] })
  assert.equal(lesson, 'stalemate')
  assert.match(wrong, /is stalemate/)
})

test('puts both lines side by side, each with where it ends', () => {
  const { more } = told('1r3rk1/p4pp1/4pn1p/1PRpq3/8/4P3/P4PPP/3Q1RK1 b - - 0 18', 'f6g4', { cp: 590, pv: ['f6e4', 'd1c2', 'e4c5', 'c2c5'] }, { cp: 0, pv: ['d1g4', 'f8c8', 'g4b4'] })
  assert.deepEqual(more.mine.steps.map(s => s.san), ['Ng4', 'Qxg4', 'Rfc8', 'Qb4'])
  assert.equal(more.mine.steps[1].note, 'takes your knight')
  assert.equal(more.mine.end, 'You lose a knight, and you’re level.')
  assert.equal(more.best.end, 'You win a rook for a knight, and you’re up a rook.')
  assert.ok(more.best.chance > more.mine.chance)
})

test('does not invent a tactic when there is none', () => {
  const { lesson, wrong, better } = told('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', 'a2a4', { pv: ['f1c4'] }, { pv: ['g8f6'] })
  assert.equal(lesson, 'quiet')
  assert.equal(wrong, 'a4 doesn’t lose anything in the end, but it makes your position worse. They answer with Nf6.')
  assert.equal(better, 'Bc4 was stronger: it brings your bishop into the game.')
})

test('finds the point of a line when it comes a few moves in, and why the better move stops it', () => {
  const { lesson, wrong, better } = told('r1bqkbnr/pppp1ppp/2n5/4p3/4PP2/8/PPPP2PP/RNBQKBNR w KQkq - 1 3', 'f4e5', { pv: ['g1f3', 'e5f4', 'd2d4', 'g8f6', 'd1e2', 'g7g5', 'd4d5', 'c6e7', 'f3g5'] },
    { cp: 600, pv: ['d8h4', 'g2g3', 'h4e4', 'd1e2', 'e4h1', 'g1f3'] })
  assert.equal(lesson, 'fork')
  assert.equal(wrong, 'fxe5 runs into Qh4+. After g3, Qxe4+ hits your king and your rook at the same time, and you can’t save both. In the end you lose a rook.')
  assert.equal(better, 'Nf3 was better: it covers h4, so Qh4+ no longer works.')
})

test('claims only what the score backs up', () => {
  // The line ends on a knight that walks into a trap nobody has to walk into. The score says the game is even.
  const fen = 'r1bqkbnr/pp2pppp/2np4/2pP4/4P3/5N2/PPP2PPP/RNBQKB1R b KQkq - 0 4', pv = ['c6b8', 'b1c3', 'g7g6', 'h2h4', 'g8f6', 'e4e5', 'd6e5', 'h4h5', 'f6h5', 'h1h5', 'g6h5', 'f3e5']
  const { wrong, more } = told(fen, 'c6e5', { cp: -20, pv }, { cp: 110, pv: ['f3e5', 'd6e5', 'd1h5', 'g8f6', 'h5e5'] })
  assert.doesNotMatch(wrong, /rook/)
  assert.doesNotMatch(more.gap, /you win/)
})

test('says a good idea was coming when a free move would have helped them a lot', () => {
  const { more } = told('rnbqkb1r/ppp1pppp/5n2/8/2P1p3/2N3P1/PP1P1P1P/R1BQKBNR b KQkq - 0 4', 'b7b6', { cp: 90, pv: ['e7e5', 'f1g2', 'b8c6'] }, { cp: 20, pv: ['f1g2'] }, { threat: { cp: 100, pv: ['f1g2', 'b8c6'] } })
  assert.match(more.first, /They had Bg2 coming/)
})

test('a reason about their king isn’t a habit about yours', () => {
  const { lesson } = told('r1bqk2r/pp1pn1bp/4ppp1/4n3/3QN3/1B6/PPP2PPP/RNB1K2R b KQkq - 1 10', 'e8g8', { cp: 150, pv: ['d7d5', 'e4c3', 'f6f5', 'd4h4', 'e7c6', 'h4g3', 'e8g8', 'e1g1'] }, { cp: 40, pv: ['e4d6', 'f6f5', 'd4h4', 'e5c6', 'e1g1'] })
  assert.notEqual(lesson, 'king')
})

test('still counts the queen when the rest of the line is worth less than it looks', () => {
  const { wrong, lesson } = told('r7/2pbk3/1pn5/p2Bp1p1/8/3PP1P1/q1P2P2/2RQ1K2 w - - 1 26', 'd5c6', { cp: 640, pv: ['d5a2', 'g5g4', 'a2d5', 'a8h8', 'd5c6', 'd7f5'] }, { cp: 120, pv: ['d7c6', 'd1h5', 'e7d7', 'h5g4', 'a2e6', 'g4e6', 'd7e6'] })
  assert.equal(lesson, 'greedy')
  assert.match(wrong, /their queen on a2/)
})
