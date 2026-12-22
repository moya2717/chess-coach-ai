import test, { afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { fetchGames, outcome, pasted } from '../js/games.js'

const real = globalThis.fetch
afterEach(() => (globalThis.fetch = real))

const MOVES = '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d4 exd4'
const pgn = (tags, result = '1-0') => `${Object.entries(tags).map(([k, v]) => `[${k} "${v}"]`).join('\n')}\n\n${MOVES} ${result}\n`
const web = pages => (globalThis.fetch = async url => {
  const page = pages[Object.keys(pages).find(part => String(url).includes(part))]
  return page === undefined ? new Response('', { status: 404 }) : new Response(typeof page === 'string' ? page : JSON.stringify(page))
})

test('reads Chess.com months newest first and skips variants', async () => {
  const game = (n, rules = 'chess') => ({ rules, time_class: 'rapid', pgn: pgn({ White: 'Me', Black: `rival${n}`, Result: '1-0', UTCDate: `2026.12.0${n}`, Link: `https://www.chess.com/game/live/${n}`, ECOUrl: 'https://www.chess.com/openings/Italian-Game-Giuoco-Piano-4.c3' }) })
  web({ archives: { archives: ['https://x/11', 'https://x/12'] }, 'x/11': { games: [game(1)] }, 'x/12': { games: [game(2), game(3), game(4, 'chess960')] } })
  const games = await fetchGames('chesscom', 'me')
  assert.deepEqual(games.map(g => g.black), ['rival3', 'rival2', 'rival1'])
  assert.deepEqual([games[0].color, games[0].speed, games[0].opening, outcome(games[0])], ['w', 'rapid', 'Italian Game Giuoco Piano', 'won'])
})

test('reads Lichess games, their speed and which side was yours', async () => {
  web({ 'lichess.org': pgn({ Event: 'rated blitz game', Site: 'https://lichess.org/abcd1234', White: 'other', Black: 'Me', Result: '1-0', Opening: 'Italian Game: Classical' }) })
  const [game] = await fetchGames('lichess', 'me')
  assert.deepEqual([game.color, game.speed, game.opening, outcome(game)], ['b', 'blitz', 'Italian Game', 'lost'])
})

test('explains a wrong name, an empty account and a lost connection', async () => {
  web({})
  await assert.rejects(fetchGames('chesscom', 'nobody'), /doesn’t know the name “nobody”/)
  web({ archives: { archives: [] } })
  await assert.rejects(fetchGames('chesscom', 'quiet'), /has no finished standard games for quiet/)
  globalThis.fetch = async () => { throw new TypeError('Failed to fetch') }
  await assert.rejects(fetchGames('lichess', 'me'), /can’t reach Lichess/)
})

test('leaves the side open when it can’t tell who you are', () => {
  assert.equal(pasted(pgn({ White: 'a', Black: 'b' }), ['me'])[0].color, '')
})
