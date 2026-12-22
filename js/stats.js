// What your whole history says about you. Counts only: when there's too little to
// go on, it says nothing.
import { outcome } from './games.js'

const tidy = text => text.replace(/[’']/g, '')
// "Italian Game Giuoco Piano" and "Italian Game" are one opening here.
export const family = ({ opening }) => /^.*?\b(Game|Defense|Defence|Opening|Gambit|Attack|System)\b/.exec(tidy(opening || ''))?.[0] || tidy(opening || '')

export function score(games) {
  const n = how => games.filter(g => outcome(g) === how).length
  const [won, drew, lost] = [n('won'), n('drew'), n('lost')], all = won + drew + lost
  return { won, drew, lost, all, rate: all ? Math.round(((won + drew / 2) / all) * 100) : 0 }
}

export function groups(games, key, least = 1) {
  const found = {}
  for (const game of games) { const k = key(game); if (k) (found[k] ??= []).push(game) }
  return Object.entries(found).map(([name, games]) => ({ name, games, ...score(games) })).filter(g => g.all >= least).sort((a, b) => b.all - a.all)
}

// How many of your moves it takes, on average, before a costly one.
export function pace(games) {
  const sums = {}
  for (const { review } of games) for (const [key, [moves, bad]] of Object.entries(review?.tally || {})) {
    sums[key] ??= { moves: 0, bad: 0 }
    sums[key].moves += moves
    sums[key].bad += bad
  }
  for (const sum of Object.values(sums)) sum.every = sum.bad ? Math.round(sum.moves / sum.bad) : 0
  return sums
}

// Your moments by kind of mistake, most common first.
export function habits(games) {
  const counts = {}
  for (const { review } of games) for (const { lesson } of review?.moments || []) counts[lesson] = (counts[lesson] || 0) + 1
  return Object.entries(counts).map(([lesson, n]) => ({ lesson, n })).sort((a, b) => b.n - a.n)
}

// Your chances ten moves in, averaged: how your openings leave you.
export function footing(games) {
  const at = games.flatMap(({ review, color }) => (review?.chances.length > 20 ? [color === 'w' ? review.chances[20] : 100 - review.chances[20]] : []))
  return at.length ? Math.round(at.reduce((a, b) => a + b) / at.length) : null
}

const ordinal = n => n + (['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th')

// What your earlier games add to this one. One line, or nothing.
export function context(game, games) {
  const name = family(game), like = games.filter(g => g.at <= game.at && g.color === game.color && family(g) === name)
  if (!name || like.length < 4) return ''
  const { won, drew, lost, all } = score(like), as = game.color === 'w' ? 'White' : 'Black'
  return `This was your ${ordinal(all)} ${name} as ${as}: ${won} won, ${drew} drawn, ${lost} lost.`
}

// Whether a mistake is one of yours.
export function repeats(lesson, games) {
  const seen = games.filter(g => g.review), hit = seen.filter(g => g.review.moments.some(m => m.lesson === lesson)).length
  return seen.length >= 10 && hit >= 3 ? `This kind of mistake shows up in ${hit} of your ${seen.length} analyzed games.` : ''
}
