import test from 'node:test'
import assert from 'node:assert/strict'
import { START, parseFen, toFen, legalMoves, play, toSan, fromSan, toUci, fromUci, isMate, isStalemate, material } from '../js/chess.js'

const perft = (pos, depth) => {
  const moves = legalMoves(pos)
  return depth === 1 ? moves.length : moves.reduce((n, m) => n + perft(play(pos, m), depth - 1), 0)
}

// Published move counts for positions picked to break castling, en passant, pins and promotion.
for (const [label, fen, counts] of [
  ['the start', START, [20, 400, 8902]],
  ['a busy middlegame', 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039]],
  ['pins and en passant', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812]],
  ['promotions', 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467]],
  ['a promotion with check', 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486]],
]) test(`counts every legal move from ${label}`, () => {
  counts.forEach((count, i) => assert.equal(perft(parseFen(fen), i + 1), count))
})

test('every move survives being written and read back', () => {
  for (const fen of ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', 'n1n5/PPPk4/8/8/8/8/4Kppp/5N1N b - - 0 1', '4k3/8/8/1N3N2/8/1N6/8/4K3 w - - 0 1']) {
    const pos = parseFen(fen)
    assert.equal(toFen(pos), fen)
    for (const move of legalMoves(pos)) {
      assert.deepEqual(fromSan(pos, toSan(pos, move)), move)
      assert.deepEqual(fromUci(pos, toUci(move)), move)
    }
  }
})

test('knows mate from stalemate', () => {
  assert.ok(isMate(parseFen('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3')))
  assert.ok(isStalemate(parseFen('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')))
  assert.equal(material(parseFen(START)), 0)
})
