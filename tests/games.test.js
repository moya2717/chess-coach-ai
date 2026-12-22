import test, { afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { history, outcome, pasted } from '../js/games.js'
import { parsePgn, replay, unpack } from '../js/pgn.js'

const all = async (site, name, seen = {}) => { const got = []; for await (const { found } of history(site, name, seen)) got.push(...found); return got }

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
  const games = await all('chesscom', 'me')
  assert.deepEqual(games.map(g => g.black), ['rival3', 'rival2', 'rival1'])
  assert.deepEqual([games[0].color, games[0].speed, games[0].opening, outcome(games[0])], ['w', 'rapid', 'Italian Game Giuoco Piano', 'won'])
})

test('reads Lichess games, their speed and which side was yours', async () => {
  web({ 'lichess.org': pgn({ Event: 'rated blitz game', Site: 'https://lichess.org/abcd1234', White: 'other', Black: 'Me', Result: '1-0', Opening: 'Italian Game: Classical' }) })
  const [game] = await all('lichess', 'me')
  assert.deepEqual([game.color, game.speed, game.opening, outcome(game)], ['b', 'blitz', 'Italian Game', 'lost'])
})

test('a second visit to Chess.com only asks for months that weren’t over', async () => {
  const now = new Date().toISOString().slice(0, 7).replace('-', '/'), asked = [], seen = {}
  const months = { archives: { archives: ['https://x/games/2020/01', 'https://x/games/2020/02', `https://x/games/${now}`] }, '/2020/': { games: [] }, [now]: { games: [] } }
  web(months)
  const page = globalThis.fetch
  globalThis.fetch = url => { asked.push(String(url).slice(-7)); return page(url) }
  await all('chesscom', 'me', seen)
  assert.deepEqual(asked, ['rchives', now, '2020/02', '2020/01'])
  asked.length = 0
  await all('chesscom', 'me', seen)
  assert.deepEqual(asked, ['rchives', now])
})

test('an import that stopped halfway carries on where it was', async () => {
  const seen = {}
  web({ archives: { archives: ['https://x/games/2020/01', 'https://x/games/2020/02'] }, '/2020/': { games: [] } })
  const visit = history('chesscom', 'me', seen)
  await visit.next()
  await visit.next()
  await visit.return()
  assert.deepEqual([seen.months, seen.whole], [['2020/02'], undefined])
  await all('chesscom', 'me', seen)
  assert.deepEqual([seen.months, seen.whole], [['2020/02', '2020/01'], true])
})

test('Lichess pages go back to the first game, then only ask for newer ones', async () => {
  const day = n => pgn({ Event: 'game', Site: `https://lichess.org/g${n}`, White: 'Me', Black: 'x', Result: '1-0', UTCDate: `2026.01.${String(n).padStart(2, '0')}`, UTCTime: '10:00:00' })
  const asked = [], seen = {}, pages = [Array.from({ length: 200 }, (_, i) => day(28 - (i % 9))).join('\n'), day(3), day(29)]
  globalThis.fetch = async url => { asked.push(new URL(url).searchParams); return new Response(pages.shift()) }
  assert.equal((await all('lichess', 'me', seen)).length, 201)
  assert.ok(+asked[1].get('until') < Date.parse('2026-01-20T10:00:00Z'))
  assert.equal(seen.whole, true)
  assert.equal((await all('lichess', 'me', seen)).length, 1)
  assert.ok(+asked[2].get('since') > Date.parse('2026-01-28T10:00:00Z'))
  assert.equal(seen.newest, Date.parse('2026-01-29T10:00:00Z'))
})

test('explains a wrong name and a lost connection', async () => {
  web({})
  await assert.rejects(all('chesscom', 'nobody'), /doesn’t know the name “nobody”/)
  globalThis.fetch = async () => { throw new TypeError('Failed to fetch') }
  await assert.rejects(all('lichess', 'me'), /can’t reach Lichess/)
})

test('a saved game is small and plays back the same, clocks and all', () => {
  const text = '[White "Me"]\n[Black "x"]\n[TimeControl "600+5"]\n\n1. e4 {[%clk 0:09:58]} e5 {[%clk 0:09:57.4]} 2. Nf3 {[%clk 0:09:50]} Nc6 {[%clk 0:09:40]} 1-0'
  const [game] = pasted(text, ['me']), { start, moves } = parsePgn(text)
  assert.equal(game.pgn, undefined)
  assert.deepEqual(replay(game), { start, moves, tags: { TimeControl: '600+5' } })
  assert.deepEqual(parsePgn(unpack(game)).moves.map(m => m.uci), moves.map(m => m.uci))
})

test('leaves the side open when it can’t tell who you are', () => {
  assert.equal(pasted(pgn({ White: 'a', Black: 'b' }), ['me'])[0].color, '')
})
