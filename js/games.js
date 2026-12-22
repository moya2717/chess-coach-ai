// Brings your games in: from Chess.com, from Lichess, or from pasted text.
import { parsePgn, splitGames, pack } from './pgn.js'

const SITES = { chesscom: 'Chess.com', lichess: 'Lichess' }
const PAGE = 200 // games to ask Lichess for at a time

// Everything a player has on a site, newest first, a batch at a time. seen says what
// earlier visits already brought in: it's updated after each batch, so a stopped
// import carries on where it was, and a finished one only asks for what's new.
export function history(site, name, seen, wait) {
  return (site === 'lichess' ? fromLichess : fromChesscom)(name, seen, wait)
}

async function* fromChesscom(name, seen, wait) {
  const player = `https://api.chess.com/pub/player/${encodeURIComponent(name.toLowerCase())}`
  const { archives } = await (await get(`${player}/games/archives`, 'Chess.com', name, wait)).json()
  const now = new Date().toISOString().slice(0, 7).replace('-', '/')
  seen.months ??= []
  const left = archives.filter(url => !seen.months.includes(url.slice(-7))).reverse()
  for (const [i, url] of left.entries()) {
    const { games } = await (await get(url, 'Chess.com', name, wait)).json()
    const found = games.filter(g => g.pgn && g.rules === 'chess').reverse().flatMap(({ pgn, time_class }) => read(pgn, [name], time_class))
    yield { found, part: (i + 1) / left.length }
    // This month isn't over, so it gets asked for again next time.
    if (url.slice(-7) < now) seen.months.push(url.slice(-7))
  }
  seen.whole = true
}

async function* fromLichess(name, seen, wait) {
  const ask = async range => {
    const query = `max=${PAGE}&clocks=true&opening=true&perfType=bullet,blitz,rapid,classical,correspondence${range}`
    const texts = splitGames(await (await get(`https://lichess.org/api/games/user/${encodeURIComponent(name)}?${query}`, 'Lichess', name, wait)).text())
    const found = texts.flatMap(pgn => read(pgn, [name])), times = found.map(g => g.at)
    return { found, newest: Math.max(...times), oldest: Math.min(...times), last: texts.length < PAGE || !found.length }
  }
  // What's new since last time, if there was one.
  if (seen.newest) {
    let page, top = seen.newest
    do {
      page = await ask(`&since=${seen.newest + 1000}${page ? `&until=${page.oldest - 1000}` : ''}`)
      yield page
      if (page.found.length) top = Math.max(top, page.newest)
    } while (!page.last)
    seen.newest = top
  }
  // Then older and older, until there's nothing left.
  while (!seen.whole) {
    const page = await ask(seen.oldest ? `&until=${seen.oldest - 1000}` : '')
    yield page
    if (page.found.length) { seen.newest ??= page.newest; seen.oldest = page.oldest }
    seen.whole = page.last
  }
}

const pause = ms => new Promise(done => setTimeout(done, ms))

// wait(seconds) is told when a site asks for a break. Without it, a break is an error.
async function get(url, site, name, wait) {
  let answer
  try { answer = await fetch(url) } catch { throw new Error(`I can’t reach ${site} from here. You can paste a game instead.`) }
  if (answer.status === 404) throw new Error(`${site} doesn’t know the name “${name}”. Check the spelling.`)
  if (answer.status === 429 && wait?.(60)) { await pause(60000); return get(url, site, name, wait) }
  if (answer.status === 429) throw new Error(`${site} is asking for a short break. Try again in a minute.`)
  if (!answer.ok) throw new Error(`${site} didn’t answer properly. Try again in a few minutes.`)
  return answer
}

export const nothing = (site, name) => new Error(`${SITES[site]} has no finished standard games for ${name}.`)

// A game that can't be read is skipped here, so one odd game never blocks the rest.
function read(pgn, names, speed) {
  try {
    const game = toGame(pgn, names, speed)
    return game.color && game.moves >= 10 ? [game] : []
  } catch { return [] }
}

// color stays empty when neither player has one of your names, and the app asks.
export function toGame(pgn, names = [], speed = '') {
  const parsed = parsePgn(pgn), { tags, moves } = parsed
  const is = player => names.some(name => player?.toLowerCase() === name.toLowerCase())
  const color = is(tags.White) ? 'w' : is(tags.Black) ? 'b' : ''
  const [day, time] = [tags.UTCDate || tags.Date || '', tags.UTCTime || '12:00:00']
  const link = [tags.Link, tags.Site].find(url => /^https:\/\/(www\.chess\.com|lichess\.org)\/[\w/]+$/.test(url || ''))
  return pack({
    id: link || 'pasted-' + hash(moves.map(m => m.uci).join('') + tags.White + tags.Black + day),
    link, color,
    at: Date.parse(`${day.replace(/\./g, '-')}T${time}Z`) || Date.now(),
    white: tags.White || 'White', black: tags.Black || 'Black',
    whiteElo: +tags.WhiteElo || 0, blackElo: +tags.BlackElo || 0,
    result: tags.Result || '*',
    opening: opening(tags),
    speed: speed || tags.Event?.match(/bullet|blitz|rapid|classical|correspondence/i)?.[0].toLowerCase() || '',
  }, parsed)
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
