import test from 'node:test'
import assert from 'node:assert/strict'
import { context, family, insights, groups, habits, pace, repeats, score } from '../js/stats.js'

let at = 0
const game = (result, more = {}) => ({ at: at++, color: 'w', result, opening: 'Italian Game Giuoco Piano', ...more })

test('counts results from your side', () => {
  assert.deepEqual(score([game('1-0'), game('0-1'), game('1/2-1/2'), game('0-1', { color: 'b' }), game('*')]), { won: 2, drew: 1, lost: 1, all: 4, rate: 63 })
})

test('puts lines of one opening together', () => {
  assert.equal(family({ opening: 'Italian Game Giuoco Piano' }), 'Italian Game')
  assert.equal(family({ opening: 'Queen\'s Pawn Game' }), 'Queens Pawn Game')
  for (const opening of ['Closed Sicilian Defense Traditional', 'Alapin Sicilian', 'Sicilian']) assert.equal(family({ opening }), 'Sicilian Defense')
  assert.equal(family({ opening: 'French Defense Franco Sicilian Defense' }), 'French Defense')
  assert.equal(family({ opening: 'English Opening Reversed Sicilian' }), 'English Opening')
  assert.equal(family({ opening: '' }), '')
  assert.equal(groups([game('1-0'), game('1-0', { opening: 'Italian Game' })], family)[0].all, 2)
})

test('says how an opening has gone, counting only games up to this one', () => {
  const games = ['1-0', '0-1', '0-1', '0-1', '0-1'].map(r => game(r))
  assert.equal(context(games[3], games), 'This was your 4th Italian Game as White: 1 won, 0 drawn, 3 lost.')
  assert.equal(context(games[2], games), '')
})

test('says nothing about habits until there is enough to go on', () => {
  const checked = (lesson, tally) => game('1-0', { review: { moments: [{ lesson }], tally } })
  assert.equal(repeats('fork', Array.from({ length: 9 }, () => checked('fork'))), '')
  assert.equal(repeats('fork', Array.from({ length: 12 }, (_, i) => checked(i % 3 ? 'loose' : 'fork'))), 'It’s in 4 of your latest 12 analyzed games.')
  assert.equal(repeats('loose', Array.from({ length: 12 }, (_, i) => checked(i % 3 ? 'loose' : 'fork'))), 'This is the one you do most: it’s in 8 of your latest 12 analyzed games.')
  assert.equal(repeats('mated', Array.from({ length: 40 }, () => checked('fork'))), 'You don’t do this often: none of your latest 40 analyzed games.')
  assert.deepEqual(habits([checked('fork'), checked('loose'), checked('loose')])[0], { lesson: 'loose', n: 2 })
  assert.equal(pace([checked('fork', { short: [10, 2] }), checked('fork', { short: [20, 1] })]).short.every, 10)
})

test('only speaks up about an opening when the gap is too big to be luck', () => {
  const many = (n, result, opening) => Array.from({ length: n }, () => game(result, { opening }))
  const even = [...many(20, '1-0', 'Italian Game'), ...many(20, '0-1', 'Italian Game'), ...many(8, '1-0', 'French Defense'), ...many(10, '0-1', 'French Defense')]
  assert.deepEqual(insights(even), [])
  const lopsided = [...many(40, '1-0', 'Italian Game'), ...many(20, '0-1', 'Italian Game'), ...many(5, '1-0', 'French Defense'), ...many(25, '0-1', 'French Defense')]
  assert.match(insights(lopsided)[0], /The French Defense gives you the most trouble: 17% from 30 games, against your usual 50% as White/)
})

test('counts how often a winning position gets won', () => {
  const ahead = result => game(result, { opening: '', review: { moments: [], chances: [...Array(20).fill(50), 95, 90] } })
  assert.match(insights([...Array(12)].map(() => ahead('1-0')).concat([...Array(8)].map(() => ahead('0-1'))))[0], /in 20 of your analyzed games and won 12 of them. Slowing down/)
})
