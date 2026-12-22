// Turns your own games into something to work on: how each opening goes for you, where
// your losses turn, which moves you repeat, and which won games got away.
import { START, parseFen, play, fromSan } from './chess.js'
import { outcome } from './games.js'
import { family, footing, groups, habits, score } from './stats.js'
import { spot } from './plans.js'

const count = (n, one, more = one + 's') => `${n} ${n === 1 ? one : more}`
const mean = numbers => numbers.reduce((sum, n) => sum + n, 0) / numbers.length
const middle = numbers => [...numbers].sort((a, b) => a - b)[numbers.length >> 1]
const lost = game => outcome(game) === 'lost'
const won = game => outcome(game) === 'won'
const as = color => (color === 'w' ? 'White' : 'Black')

// Your chance of winning at every point of a game, whichever side you had.
const chances = ({ review, color }) => review.chances.map(c => (color === 'w' ? c : 100 - c))
const yours = ({ color, start }) => ((start ? parseFen(start).turn : 'w') === color ? 0 : 1)

// ---- Openings, good and bad ----

export const FEW = 5       // games before an opening gets a lesson
const FIRM = 8             // and before it counts as strong or weak
const PULL = 10            // a short record is pulled toward your other games by this many

export function openings(games) {
  return ['w', 'b'].flatMap(color => {
    const mine = games.filter(g => g.color === color && !g.start)
    return groups(mine, family, FEW).map(group => {
      const here = new Set(group.games), others = mine.filter(g => !here.has(g)), usual = score(others.length < FIRM ? mine : others).rate
      const gap = ((group.rate - usual) * group.all) / (group.all + PULL)
      return { ...group, color, as: as(color), usual, gap, kind: group.all < FIRM ? '' : gap >= 3 && group.rate >= 50 ? 'strong' : gap <= -3 && group.rate < 50 ? 'weak' : '' }
    })
  }).sort((a, b) => b.all - a.all)
}

// ---- Where a game turned ----

// The last time you were still in a lost game, and your costliest move around it.
// Nothing when no single move did it.
export function turn(game) {
  const mine = chances(game), last = mine.findLastIndex(c => c >= 45), moves = []
  if (last < 0) return
  for (let i = Math.max(0, last - 6); i < Math.min(mine.length - 1, last + 5); i++)
    if (i % 2 === yours(game)) moves.push({ ply: i, drop: mine[i] - mine[i + 1] })
  const worst = moves.sort((a, b) => b.drop - a.drop)[0]
  if (worst?.drop >= 10) return { game, ply: worst.ply, moment: game.review.moments.find(m => m.ply === worst.ply) }
}

const turns = games => games.filter(g => g.review && lost(g)).flatMap(g => turn(g) || [])
const alive = game => chances(game).at(-1) >= 45

// Games you had won and didn't win, with the move that let them go.
const AHEAD = 85
export function escaped(games) {
  const had = games.filter(g => g.review && g.result !== '*' && chances(g).some(c => c >= AHEAD))
  const slips = had.filter(g => !won(g)).map(game => {
    const mine = chances(game), top = mine.findIndex(c => c >= AHEAD)
    const [worst] = mine.slice(0, -1).map((c, ply) => ({ ply, from: c, drop: c - mine[ply + 1] }))
      .filter(m => m.ply >= top && m.ply % 2 === yours(game) && m.from >= 60).sort((a, b) => b.drop - a.drop)
    return { game, ...(worst?.drop >= 10 && { ply: worst.ply, moment: game.review.moments.find(m => m.ply === worst.ply) }) }
  })
  return { had: had.length, slips }
}

// ---- The positions you keep getting ----

const EARLY = 24 // half-moves that count as the opening

// Every early position at least two of your games went through, and what you did there.
export function tree(games) {
  const found = new Map()
  const walk = (group, pos, path) => {
    const key = spot(pos)
    if (!found.has(key)) found.set(key, { pos, path, visits: [], moves: {} })
    const node = found.get(key)
    node.visits.push(...group.map(({ game }) => ({ game, ply: path.length })))
    if (path.length === EARLY) return
    const next = {}
    for (const one of group) { const san = one.line[path.length]; if (san) (next[san] ??= []).push(one) }
    for (const [san, some] of Object.entries(next)) {
      ;(node.moves[san] ??= []).push(...some.map(({ game }) => ({ game, ply: path.length })))
      if (some.length > 1) walk(some, play(pos, fromSan(pos, san)), [...path, san])
    }
  }
  walk(games.filter(g => !g.start).map(game => ({ game, line: game.line.split(' ', EARLY + 1) })), parseFen(START), [])
  return found
}

const byCount = moves => Object.entries(moves).map(([san, visits]) => ({ san, visits, ...score(visits.map(v => v.game)) })).sort((a, b) => b.visits.length - a.visits.length)
const cost = visits => {
  const drops = visits.filter(({ game, ply }) => game.review?.chances.length > ply + 1).map(({ game, ply }) => { const mine = chances(game); return mine[ply] - mine[ply + 1] })
  return { seen: drops.length, drop: drops.length ? mean(drops) : 0 }
}

// Moves you've played more than once in the same position that seem to cost you each time.
export function repeated(spots, color, most = 4) {
  return [...spots.values()].filter(({ pos }) => pos.turn === color)
    .flatMap(node => byCount(node.moves).map(move => ({ ...node, ...move, ...cost(move.visits) })))
    .filter(({ seen, drop }) => seen > 1 && drop >= 4)
    .sort((a, b) => b.drop * b.visits.length - a.drop * a.visits.length).slice(0, most)
}

// The replies you meet most, each at the point where it's your move. A reply you meet a lot
// is followed by what they play next, after your usual answer.
export function branches(spots, color, most = 8) {
  const at = (node, san) => spots.get(spot(play(node.pos, fromSan(node.pos, san))))
  // Follows the usual moves until the other side has a real choice, and gives the choices,
  // with the point on the way where you go different ways yourself.
  const split = node => {
    const yours = []
    for (let guard = 0; node && guard < EARLY; guard++) {
      const moves = byCount(node.moves).filter(m => m.visits.length > 1), some = moves.filter(m => m.visits.length >= Math.max(3, node.visits.length * 0.05))
      if (!moves.length) return yours
      if (node.pos.turn === color && node.path.length && node.visits.length > 7 && moves[0].visits.length < node.visits.length * 0.7) yours[0] = node
      if (node.pos.turn !== color && some.length > 1) return [...yours, ...some.map(m => at(node, m.san)).filter(Boolean)]
      node = at(node, moves[0].san)
    }
    return yours
  }
  const found = split(spots.get(spot(parseFen(START)))).slice(0, 6), done = new Set()
  while (found.length < most) {
    const big = found.filter(n => !done.has(n) && n.visits.length > 11).sort((a, b) => b.visits.length - a.visits.length)[0]
    if (!big) break
    done.add(big)
    found.splice(found.indexOf(big) + 1, 0, ...split(big).filter(n => !found.includes(n)).slice(0, Math.min(3, most - found.length)))
  }
  // Biggest first, each followed by where it leads.
  const under = node => found.filter(n => n.path.every((san, i) => node.path[i] === san)).sort((a, b) => a.path.length - b.path.length)[0]
  return found.sort((a, b) => under(b).visits.length - under(a).visits.length || a.path.length - b.path.length || b.visits.length - a.visits.length)
    .map(node => ({ ...node, ...score(node.visits.map(v => v.game)), choices: byCount(node.moves) }))
}

// The moves nearly all of these games have in common.
function root(spots, all) {
  let node = spots.get(spot(parseFen(START)))
  for (;;) {
    const [top] = byCount(node.moves), next = top?.visits.length >= all * 0.8 && spots.get(spot(play(node.pos, fromSan(node.pos, top.san))))
    if (!next || next.path.length > 6) return node.path
    node = next
  }
}

// ---- One opening, in your games ----

export function study({ games, color, name, rate, usual, all }) {
  const seen = games.filter(g => g.review), wins = seen.filter(won), losses = seen.filter(lost), spots = tree(games)
  const turned = turns(losses), kinds = habits(turned.map(({ moment }) => ({ review: { moments: moment ? [moment] : [] } }))).filter(h => h.lesson !== 'quiet')
  const found = { name, color, games, root: root(spots, games.length), seen, wins, losses, turned, kind: kinds[0]?.n > 1 ? kinds[0] : null, spots,
    habitual: [...spots.values()].filter(({ pos, moves }) => pos.turn === color && Object.values(moves).some(v => v.length > 1)).length,
    branches: branches(spots, color), repeated: repeated(spots, color),
    best: [...wins].filter(g => g.moves > 30).sort((a, b) => b.review.accuracy - a.review.accuracy)[0] }
  return { ...found, early: decides(found), facts: [record(found, { rate, usual, all }), standing(found), castling(found), turning(found), pacing(found), against(found), choosing(found)].filter(Boolean) }
}

function record({ color }, { rate, usual, all }) {
  const gap = rate - usual, sure = Math.abs(gap) >= 85 / Math.sqrt(all)
  if (Math.abs(gap) < 5) return `You score ${rate}% here, about the same as in your other games as ${as(color)}.`
  return `You score ${rate}% here, against ${usual}% in your other games as ${as(color)}.${sure ? '' : ` That’s from ${count(all, 'game')}, so some of it can be luck.`}`
}

// Whether your wins and losses already look different after ten moves.
const decides = ({ wins, losses }) => wins.length >= FEW && losses.length >= FEW && footing(wins) - footing(losses) >= 12

// How the opening leaves you, and whether that decides your games.
function standing({ seen, wins, losses }) {
  const now = footing(seen), good = footing(wins), bad = footing(losses)
  if (now === null || seen.length < FEW) return
  const said = `After ten moves your chances average ${now} in 100`
  const plain = `${said}${now >= 55 ? ', so the opening is doing its job' : now <= 45 ? ', so you start the middlegame behind' : ', which is level'}.`
  if (wins.length < FEW || losses.length < FEW) return plain
  if (decides({ wins, losses })) return `The first ten moves matter here: they leave you at ${good} in 100 in the games you win and ${bad} in the games you lose.`
  if (now > 45 && good - bad < 8) return `${said}, and it’s nearly the same in your wins (${good}) and your losses (${bad}). So the opening itself isn’t what loses these games.`
  return plain
}

const castled = ({ line, color }) => line.split(' ').some((san, i) => san.startsWith('O-O') && i < 24 && i % 2 === (color === 'w' ? 0 : 1))
function castling({ wins, losses }) {
  if (wins.length < FEW || losses.length < FEW) return
  const [a, b] = [wins, losses].map(games => games.filter(castled).length), [p, q] = [a / wins.length, b / losses.length]
  const all = (a + b) / (wins.length + losses.length), luck = Math.sqrt(all * (1 - all) * (1 / wins.length + 1 / losses.length))
  if (p - q >= 1.6 * luck && p > q) return `You castled by move 12 in ${a} of your ${count(wins.length, 'win')}, but in only ${b} of your ${losses.length} losses.`
}

function turning({ losses, turned }) {
  if (losses.length < 3) return
  const still = losses.filter(alive).length, clock = still > 1 ? ` In ${still} losses you were still in the game on the board when it ended, so most likely the clock decided.` : ''
  if (turned.length < 3) return clock.trim()
  return `${turned.length === losses.length ? `All ${losses.length} of your analyzed losses` : `${turned.length} of your ${losses.length} analyzed losses`} turned on one move, usually around move ${(middle(turned.map(t => t.ply)) >> 1) + 1}.${clock}`
}

// Whether your wins take longer than your losses, or the other way round.
function pacing({ wins, turned }) {
  if (wins.length < FEW || turned.length < FEW) return
  const full = ply => (ply >> 1) + 1, good = full(middle(wins.map(g => chances(g).findLastIndex(c => c <= 55)))), bad = full(middle(turned.map(t => t.ply)))
  if (good - bad >= 5) return `Your wins are usually decided later, around move ${good}. So get through the early part safely and the game comes your way.`
  if (bad - good >= 5) return `Your wins are usually decided early, around move ${good}. The longer it goes on, the more you need to slow down.`
}

function against({ branches }) {
  const firm = branches.filter(b => b.all > 5).sort((a, b) => b.rate - a.rate), [best] = firm, worst = firm.at(-1)
  if (firm.length > 1 && best.rate - worst.rate >= 25) return `You do best after ${written(best.path)} (${best.rate}% of ${best.all}) and worst after ${written(worst.path)} (${worst.rate}% of ${worst.all}).`
}

// Two moves you've both tried in one position, when one of them does far better,
// over enough games that it isn't likely to be luck.
function choosing({ spots, color }) {
  const found = [...spots.values()].filter(({ pos }) => pos.turn === color).flatMap(({ path, moves }) => {
    const tried = byCount(moves).filter(m => m.all >= FIRM && cost(m.visits).drop < 4).sort((a, b) => b.rate - a.rate), [best] = tried, worst = tried.at(-1)
    return tried.length > 1 && best.rate - worst.rate >= Math.max(20, 85 * Math.sqrt(1 / best.all + 1 / worst.all)) ? [{ path, best, worst }] : []
  }).sort((a, b) => b.best.all + b.worst.all - a.best.all - a.worst.all)[0]
  if (found) return `After ${written(found.path)} you score ${found.best.rate}% with ${found.best.san} (${found.best.all} games) and ${found.worst.rate}% with ${found.worst.san} (${found.worst.all} games).`
}

// "Queens Pawn Opening" the way people write it.
export const title = name => name.replace(/\b(Queen|King|Bishop|Petrov|Bird)s\b/g, '$1’s').replace('Vant ', 'Van’t ').replace('Caro Kann', 'Caro-Kann')
export const written = path => path.map((san, i) => (i % 2 ? san : `${i / 2 + 1}. ${san}`)).join(' ')
// "4… e5" or "5. Nf3", the way a single move is named.
export const numbered = (san, ply) => `${(ply >> 1) + 1}${ply % 2 ? '…' : '.'} ${san}`

// ---- One kind of mistake, in your games ----

export function habit(games, lesson) {
  const seen = games.filter(g => g.review), spots = seen.flatMap(game => game.review.moments.filter(m => m.lesson === lesson).map(moment => ({ game, ply: moment.ply, moment })))
  const turned = turns(seen).filter(t => t.moment?.lesson === lesson).length, losses = seen.filter(lost).length
  const timed = spots.filter(s => s.moment.seconds !== undefined), fast = timed.filter(s => s.moment.seconds <= 5).length
  const phases = ['opening', 'middlegame', 'endgame'].map(phase => ({ phase, n: spots.filter(s => s.moment.phase === phase).length })).sort((a, b) => b.n - a.n)
  return { spots, facts: [
    spots.length && `It’s among your costliest moves in ${new Set(spots.map(s => s.game)).size} of your ${count(seen.length, 'analyzed game')}.`,
    turned > 1 && `It’s the move that turned the game in ${turned} of your ${losses} losses.`,
    spots.length > 4 && phases[0].n / spots.length >= 0.5 && `${phases[0].n} of ${spots.length} came in the ${phases[0].phase}.`,
    timed.length > 4 && fast / timed.length >= 0.4 && `You played ${fast} of ${timed.length} in 5 seconds or less. Slowing down on these is half the cure.`,
  ].filter(Boolean) }
}

// ---- What to work on ----

const MOST = 3
export function program(games, latest) {
  const all = openings(games), { slips } = escaped(games), turned = turns(latest)
  const kinds = habits(latest).filter(h => h.lesson !== 'quiet' && h.n > 1)
    .map(h => ({ ...h, losses: turned.filter(t => t.moment?.lesson === h.lesson).length })).sort((a, b) => b.losses - a.losses || b.n - a.n)
  return {
    all,
    strong: all.filter(o => o.kind === 'strong').sort((a, b) => b.gap * b.all - a.gap * a.all).slice(0, MOST),
    weak: all.filter(o => o.kind === 'weak').sort((a, b) => a.gap * a.all - b.gap * b.all).slice(0, 2),
    habits: latest.length < FEW ? [] : kinds.slice(0, 2),
    escaped: slips.length > 2 ? slips.length : 0,
  }
}
