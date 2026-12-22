// Brings your games in: from Chess.com, from Lichess, or from pasted text.
import { parsePgn, splitGames } from './pgn.js'

const HOW_MANY = 20
const SITES = { chesscom: 'Chess.com', lichess: 'Lichess' }

export async function fetchGames(site, name) {
  const found = await (site === 'lichess' ? fromLichess(name) : fromChesscom(name))
  if (!found.length) throw new Error(`${SITES[site]} has no finished standard games for ${name}.`)
  return found
}

async function fromChesscom(name) {
  const player = `https://api.chess.com/pub/player/${encodeURIComponent(name.toLowerCase())}`
  const { archives } = await (await get(`${player}/games/archives`, 'Chess.com', name)).json()
  const found = []
  for (const month of archives.reverse()) {
    const { games } = await (await get(month, 'Chess.com', name)).json()
    for (const { pgn, rules, time_class } of games.reverse())
      if (pgn && rules === 'chess') found.push(...read(pgn, [name], time_class))
    if (found.length >= HOW_MANY) break
  }
  return found.slice(0, HOW_MANY)
}

async function fromLichess(name) {
  const query = `max=${HOW_MANY}&clocks=true&opening=true&perfType=bullet,blitz,rapid,classical,correspondence`
  const answer = await get(`https://lichess.org/api/games/user/${encodeURIComponent(name)}?${query}`, 'Lichess', name)
  return splitGames(await answer.text()).flatMap(pgn => read(pgn, [name]))
}

async function get(url, site, name) {
  let answer
  try { answer = await fetch(url) } catch { throw new Error(`I can’t reach ${site} from here. You can paste a game instead.`) }
  if (answer.status === 404) throw new Error(`${site} doesn’t know the name “${name}”. Check the spelling.`)
  if (answer.status === 429) throw new Error(`${site} is asking for a short break. Try again in a minute.`)
  if (!answer.ok) throw new Error(`${site} didn’t answer properly. Try again in a few minutes.`)
  return answer
}

// A game that can't be read is skipped here, so one odd game never blocks the rest.
function read(pgn, names, speed) {
  try {
    const game = toGame(pgn, names, speed)
    return game.color && game.moves >= 10 ? [game] : []
  } catch { return [] }
}

// color stays empty when neither player has one of your names, and the app asks.
export function toGame(pgn, names = [], speed = '') {
  const { tags, moves } = parsePgn(pgn)
  const is = player => names.some(name => player?.toLowerCase() === name.toLowerCase())
  const color = is(tags.White) ? 'w' : is(tags.Black) ? 'b' : ''
  const [day, time] = [tags.UTCDate || tags.Date || '', tags.UTCTime || '12:00:00']
  const link = [tags.Link, tags.Site].find(url => /^https:\/\/(www\.chess\.com|lichess\.org)\/[\w/]+$/.test(url || ''))
  return {
    id: link || 'pasted-' + hash(moves.map(m => m.uci).join('') + tags.White + tags.Black + day),
    pgn, link, color, moves: moves.length,
    at: Date.parse(`${day.replace(/\./g, '-')}T${time}Z`) || Date.now(),
    white: tags.White || 'White', black: tags.Black || 'Black',
    whiteElo: +tags.WhiteElo || 0, blackElo: +tags.BlackElo || 0,
    result: tags.Result || '*',
    opening: opening(tags),
    speed: speed || tags.Event?.match(/bullet|blitz|rapid|classical|correspondence/i)?.[0].toLowerCase() || '',
  }
}

export function pasted(text, names) {
  const games = splitGames(text)
  if (!games.length) throw new Error('I don’t see a game in that text. It should have moves like 1. e4 e5.')
  return games.map(pgn => toGame(pgn, names))
}

export function outcome({ result, color }) {
  if (result === '1/2-1/2') return 'drew'
  if (result === '*') return 'unfinished'
  return (result === '1-0') === (color === 'w') ? 'won' : 'lost'
}

function opening({ Opening, ECOUrl }) {
  if (Opening && Opening !== '?') return Opening.split(':')[0]
  const words = ECOUrl?.split('/openings/')[1]?.split('-') || []
  const end = words.findIndex(word => /\d/.test(word))
  return words.slice(0, end < 0 ? 5 : Math.min(end, 5)).join(' ').replace(/\.+$/, '')
}

const hash = text => [...text].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36)
