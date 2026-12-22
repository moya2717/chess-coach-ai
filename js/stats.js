// What your whole history says about you. Counts only: when there's too little to
// go on, it says nothing.
import { outcome } from './games.js'

const tidy = text => text.replace(/[’']/g, '')
// "Italian Game Giuoco Piano" and "Italian Game" are one opening here, and so is every Sicilian.
export function family({ opening }) {
  const full = tidy(opening || '')
  const name = /^.*?\b(Game|Defense|Defence|Opening|Gambit|Attack|System)\b/.exec(full)?.[0] || full
  return /\bSicilian\b/.test(name) ? 'Sicilian Defense' : name
}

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

// Whether a mistake is one of yours, or a rare one. Judged on your latest games, newest first.
export function repeats(lesson, games) {
  const seen = games.filter(g => g.review).slice(0, 100), hit = seen.filter(g => g.review.moments.some(m => m.lesson === lesson)).length
  if (seen.length < 10) return ''
  if (hit < 3) return seen.length < 30 ? '' : `You don’t do this often: ${hit || 'none'} of your latest ${seen.length} analyzed games.`
  return `${habits(seen)[0].lesson === lesson ? 'This is the one you do most: it' : 'It'}’s in ${hit} of your latest ${seen.length} analyzed games.`
}

// What stands out over your whole history, in sentences. Each needs enough games, and a gap
// too big to be luck, before it says anything.
export function insights(games) {
  return [...openings(games), winning(games), trend(games)].filter(Boolean)
}

const FEW = 15
function openings(games) {
  const found = ['w', 'b'].flatMap(color => {
    const mine = games.filter(g => g.color === color), usual = score(mine).rate
    return groups(mine, family, FEW).map(g => ({ ...g, as: color === 'w' ? 'White' : 'Black', usual, gap: g.rate - usual, luck: 50 / Math.sqrt(g.all) }))
  }).filter(g => Math.abs(g.gap) >= Math.max(6, 1.7 * g.luck)).sort((a, b) => a.gap * a.all - b.gap * b.all)
  const [worst] = found, best = found.at(-1)
  const said = ({ name, as, rate, all, usual }) => `${rate}% from ${all} games, against your usual ${usual}% as ${as}.`
  return [worst?.gap < 0 && `The ${worst.name} gives you the most trouble: ${said(worst)}`, best?.gap > 0 && `The ${best.name} is working for you: ${said(best)}`]
}

// How often a winning position ends in a win.
function winning(games) {
  const had = games.filter(({ review, color, result }) => result !== '*' && review?.chances.slice(10).some(c => (color === 'w' ? c : 100 - c) >= 85)), { won } = score(had)
  return had.length >= FEW && `You had a winning position in ${had.length} of your analyzed games and won ${won} of them.${won / had.length < 0.75 ? ' Slowing down when you’re ahead would win you the most points.' : ''}`
}

// Costly moves in your latest games against the ones before.
function trend(games) {
  const seen = games.filter(g => g.review?.tally), half = Math.min(50, seen.length >> 1)
  if (half < 20) return
  const rate = part => { const { bad, moves } = Object.entries(pace(part)).filter(([key]) => !['short', 'enough'].includes(key)).reduce((sum, [, p]) => ({ bad: sum.bad + p.bad, moves: sum.moves + p.moves }), { bad: 0, moves: 0 }); return { every: moves / Math.max(1, bad), bad } }
  const now = rate(seen.slice(0, half)), then = rate(seen.slice(half, half * 2))
  if (Math.abs(now.every / then.every - 1) < 0.2 || Math.min(now.bad, then.bad) < 15) return
  return `In your latest ${half} games you play a costly move every ${Math.round(now.every)} moves. In the ${half} before that it was every ${Math.round(then.every)}${now.every > then.every ? ', so you’re getting steadier' : ''}.`
}
