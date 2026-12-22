// Everything you own, kept on this device: your games, their reviews and your practice.
const KEY = 'chess-coach'
const DAYS = [1, 3, 7, 16, 35] // how long a solved position rests before it comes back

const empty = () => ({ names: { chesscom: '', lichess: '' }, games: {}, cards: {} })
export const data = { ...empty(), ...read() }
if (data.name) data.names[data.site] = data.name // the first version kept one name
delete data.name

function read() {
  try { return JSON.parse(localStorage.getItem(KEY)) } catch { return null }
}

// Returns false when the device has no room or keeps nothing, so the app can say so.
export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(data)); return true } catch { return false }
}

export const today = (now = new Date()) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
const inDays = n => { const day = new Date(); day.setDate(day.getDate() + n); return today(day) }

export const games = () => Object.values(data.games).sort((a, b) => b.at - a.at)
export const names = () => Object.values(data.names).filter(Boolean)
export const reviewed = () => games().filter(game => game.review)

export function add(found) {
  const fresh = found.filter(game => !data.games[game.id])
  for (const game of fresh) data.games[game.id] = game
  save()
  return fresh.length
}

export function keepReview(game, review) {
  game.review = review
  for (const { ply } of review.moments) data.cards[`${game.id}#${ply}`] ??= { due: today(), step: 0 }
  save()
}

export function remove(id) {
  delete data.games[id]
  for (const key of Object.keys(data.cards)) if (key.startsWith(id + '#')) delete data.cards[key]
  save()
}

// Practice: positions you got wrong, brought back just before you'd forget them.
export function due() {
  return cards().filter(({ card }) => card.due <= today()).sort((a, b) => (a.card.due < b.card.due ? -1 : 1))
}

export function cards() {
  return Object.entries(data.cards).flatMap(([id, card]) => {
    const at = id.lastIndexOf('#'), game = data.games[id.slice(0, at)]
    const moment = game?.review?.moments.find(m => m.ply === +id.slice(at + 1))
    return moment ? [{ id, card, game, moment }] : []
  })
}

export function answered(id, right) {
  const step = right ? Math.min((data.cards[id]?.step ?? 0) + 1, DAYS.length - 1) : 0
  data.cards[id] = { step, due: inDays(DAYS[step]) }
  save()
}

export const backup = () => JSON.stringify({ app: KEY, ...data })

export function restore(text) {
  const from = JSON.parse(text)
  if (from.app !== KEY) throw new Error('That file isn’t a Chess Coach backup.')
  for (const site in data.names) data.names[site] ||= from.names?.[site] || ''
  data.games = { ...from.games, ...data.games }
  data.cards = { ...from.cards, ...data.cards }
  return save()
}
