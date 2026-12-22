import test from 'node:test'
import assert from 'node:assert/strict'
import { branches, escaped, habit, numbered, openings, program, repeated, study, title, tree, turn, written } from '../js/lessons.js'

// Chances are White's, the way a review keeps them, one for every position of the game.
let at = 0
const game = (line, result, { color = 'b', opening = 'Sicilian Defense', chances, moments = [] } = {}) =>
  ({ id: 'g' + ++at, at, color, line, moves: line.split(' ').length, result, opening, ...(chances && { review: { accuracy: 80, chances, moments, tally: {} } }) })
const level = (n, end = []) => [...Array(n).fill(50), ...end]
const SICILIAN = 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6', EARLY_BISHOP = 'e4 c5 Bc4 e6 Nf3 Nc6'

test('an opening counts as strong or weak against your other games with that color', () => {
  const others = Array.from({ length: 20 }, (_, i) => game('e4 e6', i % 5 < 2 ? '0-1' : '1-0', { opening: 'French Defense' }))
  const good = Array.from({ length: 12 }, (_, i) => game(SICILIAN, i < 9 ? '0-1' : '1-0'))
  const [first, second] = openings([...others, ...good])
  assert.deepEqual([first.name, first.kind, second.name, second.rate, second.usual, second.kind], ['French Defense', 'weak', 'Sicilian Defense', 75, 40, 'strong'])
  assert.deepEqual(openings(good.slice(0, 4)), [])
  assert.equal(openings([...others, ...good.slice(0, 6)])[1].kind, '')
})

test('finds the move that turned a lost game', () => {
  // Black's move at ply 5 takes White from 50 to 80, and it never comes back.
  const moment = { ply: 5, lesson: 'loose', phase: 'opening' }
  const lost = game(SICILIAN, '1-0', { chances: [50, 50, 50, 50, 50, 50, 80, 85, 90, 90, 95], moments: [moment] })
  assert.deepEqual(turn(lost), { game: lost, ply: 5, moment })
  assert.equal(turn(game(SICILIAN, '1-0', { chances: [50, 50, 52, 54, 56, 58, 60, 62, 64, 66, 68] })), undefined)
})

test('finds won games that got away, and the move that did it', () => {
  const gone = game(SICILIAN, '1-0', { chances: [50, 50, 50, 10, 10, 10, 60, 70, 90, 90, 95] })
  const kept = game(SICILIAN, '0-1', { chances: [50, 50, 50, 10, 10, 10, 5, 5, 5, 5, 5] })
  const { had, slips } = escaped([gone, kept])
  assert.deepEqual([had, slips.length, slips[0].ply], [2, 1, 5])
})

test('groups your games by what they play, however the moves were ordered', () => {
  const games = [...Array(5)].map(() => game(SICILIAN, '0-1')).concat([...Array(3)].map(() => game(EARLY_BISHOP, '1-0')))
  const found = branches(tree(games), 'b')
  assert.deepEqual(found.map(b => [written(b.path), b.visits.length, b.rate, b.choices[0].san]), [['1. e4 c5 2. Nf3', 5, 100, 'd6'], ['1. e4 c5 2. Bc4', 3, 0, 'e6']])
})

test('spots a move you keep playing that keeps costing you', () => {
  const bad = () => game('e4 c5 Nf3 f6 d4 cxd4', '1-0', { chances: [50, 50, 50, 50, 62, 62, 62] })
  const [found] = repeated(tree([bad(), bad(), game(SICILIAN, '0-1', { chances: level(11) })]), 'b')
  assert.deepEqual([written(found.path), found.san, found.drop, found.visits.length], ['1. e4 c5 2. Nf3', 'f6', 12, 2])
  assert.deepEqual(repeated(tree([bad()]), 'b'), [])
})

test('reads an opening from its own wins and losses, and stays quiet when there are few', () => {
  const lost = () => game(SICILIAN + ' Be2 e5'.repeat(1), '1-0', { chances: [...level(9), 50, 85, 90, 90], moments: [{ ply: 9, lesson: 'loose', phase: 'opening' }] })
  const games = [...Array(6)].map(lost).concat([...Array(6)].map(() => game(SICILIAN, '0-1', { chances: level(9, [20, 10]) })))
  const about = study({ ...openings(games)[0] })
  assert.deepEqual(about.kind, { lesson: 'loose', n: 6 })
  assert.equal(about.turned.length, 6)
  assert.ok(about.facts.includes('All 6 of your analyzed losses turned on one move, usually around move 5.'), about.facts.join('\n'))
  assert.deepEqual(study({ games: [], color: 'b', name: 'Sicilian Defense', rate: 50, usual: 50, all: 0 }).turned, [])
})

test('compares two of your moves only over enough games', () => {
  const some = (n, line, won) => [...Array(n)].map((_, i) => game(line, i < won ? '0-1' : '1-0'))
  const said = games => study({ ...openings(games)[0] }).facts.find(fact => fact.includes('you score'))
  assert.equal(said([...some(20, 'e4 c5 Nf3 d6', 16), ...some(4, 'e4 c5 Nf3 e6', 1)]), undefined)
  assert.equal(said([...some(20, 'e4 c5 Nf3 d6', 16), ...some(20, 'e4 c5 Nf3 e6', 5)]), 'After 1. e4 c5 2. Nf3 you score 80% with d6 (20 games) and 25% with e6 (20 games).')
})

test('says where a habit shows up and what it cost', () => {
  const moment = { ply: 5, lesson: 'loose', phase: 'middlegame', seconds: 2 }
  const games = [...Array(6)].map(() => game(SICILIAN, '1-0', { chances: [50, 50, 50, 50, 50, 50, 80, 85, 90, 90, 95], moments: [moment] }))
  assert.deepEqual(habit(games, 'loose').facts, [
    'It’s among your costliest moves in 6 of your 6 analyzed games.', 'It’s the move that turned the game in 6 of your 6 losses.',
    '6 of 6 came in the middlegame.', 'You played 6 of 6 in 5 seconds or less. Slowing down on these is half the cure.'])
  assert.deepEqual(program(games, games).habits, [{ lesson: 'loose', n: 6, losses: 6 }])
})

test('writes moves and names the way people do', () => {
  assert.equal(numbered('Nf6', 7), '4… Nf6')
  assert.equal(title('Queens Pawn Opening'), 'Queen’s Pawn Opening')
  assert.equal(title('Caro Kann Defense'), 'Caro-Kann Defense')
})
