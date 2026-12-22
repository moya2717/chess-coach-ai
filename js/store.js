// Everything you own, kept on this device: your games, their reviews and your practice.
// Games live in the browser's database, one record each, so thousands of them fit.
import { pack, replay } from './pgn.js'

const KEY = 'chess-coach'
const DAYS = [1, 3, 7, 16, 35] // how long a solved position rests before it comes back

// spots: positions a lesson picked that no review holds. history: how far each import got. auto: whether new games get analyzed by themselves. seen: games you've opened.
export const data = { names: { chesscom: '', lichess: '' }, games: {}, cards: {}, spots: {}, history: {}, auto: false, seen: {} }
const rest = () => { const { games, ...small } = data; return small }

// ---- The database ----

let db = null
const done = request => new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error) })
const finished = tx => new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onabort = tx.onerror = () => reject(tx.error) })

// Reads everything in once. Whatever the first version kept is moved over, and its copy stays put.
export async function load() {
  try {
    const opening = indexedDB.open(KEY, 1)
    opening.onupgradeneeded = () => { opening.result.createObjectStore('games', { keyPath: 'id' }); opening.result.createObjectStore('rest') }
    db = await done(opening)
    const tx = db.transaction(['games', 'rest'])
    const [games, saved] = await Promise.all([done(tx.objectStore('games').getAll()), done(tx.objectStore('rest').get('rest'))])
    for (const game of games) data.games[game.id] = game
    if (saved) return void Object.assign(data, saved)
  } catch { db = null }
  const old = firstVersion()
  if (!old) return
  take(old)
  await save(Object.values(data.games))
}

function firstVersion() {
  try { return JSON.parse(localStorage.getItem(KEY)) } catch { return null }
}

// Saves the games given, and the small things that change often. False means it wasn't kept.
let line = Promise.resolve(true)
export function save(games = []) {
  return (line = line.then(async () => {
    try {
      const tx = db.transaction(['games', 'rest'], 'readwrite'), kept = finished(tx)
      for (const game of games) tx.objectStore('games').put(game)
      tx.objectStore('rest').put(rest(), 'rest')
      await kept
      return true
    } catch { return false }
  }))
}

// ---- Games ----

export const today = (now = new Date()) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
const inDays = n => { const day = new Date(); day.setDate(day.getDate() + n); return today(day) }

export const games = () => Object.values(data.games).sort((a, b) => b.at - a.at)
export const names = () => Object.values(data.names).filter(Boolean)
export { replay }

export function add(found) {
  const fresh = found.filter(game => !data.games[game.id])
  for (const game of fresh) data.games[game.id] = game
  save(fresh)
  return fresh.length
}

// practice: whether its moments go into the practice pile. Old games would bury you.
export function keepReview(game, review, practice = true) {
  game.review = review
  if (practice) for (const { ply } of review.moments) data.cards[`${game.id}#${ply}`] ??= { due: today(), step: 0 }
  return save([game])
}

export async function remove(ids) {
  for (const id of ids) {
    delete data.games[id]
    for (const kept of [data.cards, data.spots]) for (const key of Object.keys(kept)) if (key.startsWith(id + '#')) delete kept[key]
  }
  const tx = db?.transaction('games', 'readwrite')
  for (const id of ids) tx?.objectStore('games').delete(id)
  return save()
}

// ---- Practice ----

// Positions you got wrong, brought back just before you'd forget them.
export const due = () => cards().filter(({ card }) => card.due <= today()).sort((a, b) => (a.card.due < b.card.due ? -1 : 1))

export function cards() {
  return Object.entries(data.cards).flatMap(([id, card]) => {
    const at = id.lastIndexOf('#'), game = data.games[id.slice(0, at)], moment = game && momentAt(game, +id.slice(at + 1))
    return moment ? [{ id, card, game, moment }] : []
  })
}

export const momentAt = (game, ply) => game.review?.moments.find(m => m.ply === ply) || data.spots[`${game.id}#${ply}`]
export const keepSpot = (game, moment) => { data.spots[`${game.id}#${moment.ply}`] = moment; return save() }

export const practiced = game => Object.keys(data.cards).filter(id => id.startsWith(game.id + '#')).map(id => +id.split('#').at(-1))

export function answered(id, right) {
  const step = right ? Math.min((data.cards[id]?.step ?? 0) + 1, DAYS.length - 1) : 0
  data.cards[id] = { step, due: inDays(DAYS[step]) }
  save()
}

// ---- Your save file ----

export const backup = () => new Blob([`{"app":"${KEY}","version":2,"rest":${JSON.stringify(rest())},"games":[`,
  ...games().map((game, i) => (i ? ',\n' : '\n') + JSON.stringify(game)), '\n]}'], { type: 'application/json' })

export async function restore(text) {
  const from = JSON.parse(text)
  if (from.app !== KEY) throw new Error('That file isn’t a Chess Coach backup.')
  take(from.rest ? { ...from.rest, games: Object.fromEntries(from.games.map(game => [game.id, game])) } : from)
  return save(Object.values(data.games))
}

// Adds what a file or the first version holds. What's already here wins, unless the file has a review you lack.
function take(from) {
  if (from.name) from.names = { ...from.names, [from.site]: from.name } // the very first version kept one name
  for (const site in data.names) data.names[site] ||= from.names?.[site] || ''
  for (const game of Object.values(from.games || {})) {
    const mine = data.games[game.id]
    if (!mine) data.games[game.id] = game.pgn ? pack(game) : game
    else if ((game.review?.version || 0) > (mine.review?.version || 0)) mine.review = game.review
  }
  data.cards = { ...from.cards, ...data.cards }
  data.spots = { ...from.spots, ...data.spots }
  data.seen = { ...from.seen, ...data.seen }
  for (const site in from.history) data.history[site] ??= from.history[site]
  for (const game of Object.values(from.games || {})) if (game.pgn && game.review) data.seen[game.id] = 1
}
