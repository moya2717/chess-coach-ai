// Goes through a game with the engine and picks the few moments worth learning from.
import { parseFen, toFen, toSan, play, pass, fromUci, toUci, inCheck, legalMoves } from './chess.js'
import { chance } from './engine.js'
import { explain } from './explain.js'
import { follow, settle, points, takeBack } from './lines.js'
import { phase } from './position.js'

// How hard to look: at every move first, then closely at the ones that seem to have cost
// something. LIGHT goes through years of games, DEEP at the one you open.
export const DEEP = { first: 40000, close: 250000, moves: 6, glance: 60000 }
export const LIGHT = { first: 15000, close: 100000, moves: 5, glance: 25000 }
const LONG = 16      // moves kept of each line
export const VERSION = 2
export const WORDS = 2      // goes up when the kinds of mistake change, so saved reviews get sorted again
const SUSPECT = 5    // a first look is rough, so anything past this gets a closer one
const KEEP = 3       // moments to learn from in a game
const MARKS = [[15, 'blunder'], [10, 'mistake'], [5, 'slip']] // winning chances lost, in points of 100

export const mark = drop => MARKS.find(([least]) => drop >= least)?.[1] || ''

export function positions({ start, moves }) {
  const all = [parseFen(start)]
  for (const { uci } of moves) all.push(play(all.at(-1), fromUci(all.at(-1), uci)))
  return all
}

// One look at a position, with finished games scored by the rules instead of the engine.
export async function judge(engine, pos, how) {
  if (!legalMoves(pos).length) return inCheck(pos) ? { mate: 0, pv: [] } : { cp: 0, pv: [] }
  return (await engine.look(toFen(pos), how))[0]
}

// light: only what the statistics need. The words get their full depth when you open the game.
// also: moves you're already practicing, which stay in whatever this look says.
export async function review(game, color, engine, { tick = () => {}, light = false, also = [] } = {}) {
  const effort = light ? LIGHT : DEEP
  const all = positions(game)
  const looks = []
  for (const [i, pos] of all.entries()) {
    looks.push(await judge(engine, pos, { nodes: effort.first }))
    tick((i + 1) / all.length)
  }

  const chances = all.map((pos, i) => (pos.turn === 'w' ? chance(looks[i]) : 100 - chance(looks[i])))
  const marks = {}, drops = []
  game.moves.forEach((_, i) => {
    const drop = Math.max(0, all[i].turn === 'w' ? chances[i] - chances[i + 1] : chances[i + 1] - chances[i])
    drops.push({ i, drop })
    if (mark(drop)) marks[i] = mark(drop)
  })

  const mine = drops.filter(({ i }) => all[i].turn === color), costly = []
  const suspects = mine.filter(({ i, drop }) => drop >= SUSPECT || also.includes(i)).sort((a, b) => b.drop - a.drop)
  for (const { i } of suspects.filter(({ i }, n) => n < effort.moves || also.includes(i))) {
    const move = fromUci(all[i], game.moves[i].uci), weighed = await weigh(engine, all[i], move, effort.close)
    if (mark(weighed.drop)) marks[i] = mark(weighed.drop)
    else delete marks[i]
    if (weighed.drop >= 8 || also.includes(i)) costly.push({ i, move, weighed })
  }
  const moments = []
  for (const [n, { i, move, weighed }] of costly.sort((a, b) => b.weighed.drop - a.weighed.drop).entries()) {
    if (n >= KEEP && !also.includes(i)) continue
    const moment = await detail(engine, all[i], move, weighed, effort)
    moments.push({ ...moment, lesson: coach(moment).lesson, ply: i, seconds: seconds(game, i) })
  }

  return {
    version: VERSION,
    words: WORDS,
    accuracy: mine.length ? Math.round(mine.reduce((sum, { drop }) => sum + accuracy(drop), 0) / mine.length) : 0,
    chances: chances.map(Math.round),
    marks,
    tally: tally(game, all, marks, color),
    moments: moments.sort((a, b) => a.ply - b.ply),
  }
}

// Your moves and your costly ones, by phase and by how much time was left.
function tally({ moves, tags }, all, marks, color) {
  const base = /^\d+/.exec(tags.TimeControl || '')?.[0], timed = base && !/\//.test(tags.TimeControl), found = {}
  moves.forEach(({ clock }, i) => {
    if (all[i].turn !== color) return
    const bad = ['blunder', 'mistake'].includes(marks[i]) ? 1 : 0
    for (const key of [phase(all[i]), ...(timed && clock !== undefined ? [clock < base / 10 ? 'short' : 'enough'] : [])]) {
      found[key] ??= [0, 0]
      found[key][0]++
      found[key][1] += bad
    }
  })
  return found
}

// A careful look at one move: how much it cost, and the lines that show why.
export const study = async (engine, before, move) => detail(engine, before, move, await weigh(engine, before, move))

export async function weigh(engine, before, move, nodes = DEEP.close) {
  const options = await engine.look(toFen(before), { nodes, lines: 3 }), [best] = options
  const reply = await judge(engine, play(before, move), { nodes })
  return { options, reply, drop: best.pv[0] === toUci(move) ? 0 : Math.max(0, Math.round(chance(best) - (100 - chance(reply)))) }
}

// Only what the engine found is kept. The words are made when you read them.
async function detail(engine, before, move, { options, reply, drop }, effort = DEEP) {
  const [best] = options, after = play(before, move), answered = pv => follow(after, pv)[0]?.after
  const line = { best: await further(engine, before, best, effort), reply: await further(engine, after, reply, effort) }
  return {
    full: effort === DEEP,
    fen: toFen(before),
    uci: toUci(move),
    drop,
    phase: phase(before),
    good: options.filter(o => chance(best) - chance(o) < 5 && !(best.mate > 0 && !(o.mate > 0))).map(o => o.pv[0]),
    found: {
      best: brief({ ...best, pv: line.best }), reply: brief({ ...reply, pv: line.reply }),
      back: await takingBack(engine, follow(after, line.reply), effort),    // why you can't simply take back
      threat: await skipped(engine, before, effort),                        // what they threatened before you moved
      sting: await skipped(engine, answered(line.reply), effort),           // what their answer threatens
      point: await skipped(engine, follow(before, line.best)[0].after, effort), // what the better move threatens
    },
  }
}

const brief = ({ cp, mate, pv }) => ({ cp, mate, pv: pv.slice(0, LONG) })

// When they take something and the engine doesn't take back, the reason is worth knowing.
async function takingBack(engine, [first, second], { glance }) {
  const natural = first?.move.captured && takeBack(first.after, first.move.to)
  if (!natural || second?.move.to === natural.to) return
  const next = play(first.after, natural)
  if (legalMoves(next).length) return { uci: toUci(natural), ...brief((await engine.look(toFen(next), { nodes: glance }))[0]) }
}

// What a side would do if the other one skipped a turn. That's what a threat is.
async function skipped(engine, pos, { glance }) {
  if (!pos || inCheck(pos) || !legalMoves(pos).length || !legalMoves(pass(pos)).length) return
  return brief((await engine.look(toFen(pass(pos)), { nodes: glance }))[0])
}

// Plays a line on until the board shows what the score says, so a claimed win is one you can see.
async function further(engine, pos, { cp, mate, pv }, { close }) {
  const me = pos.turn, says = Math.max(-9, Math.min(9, cp / 100))
  while (pv.length && pv.length < LONG) {
    const steps = follow(pos, pv, LONG), end = steps.at(-1)?.after
    if (!end || !legalMoves(end).length) break
    if (mate === undefined && steps.length >= 6 && Math.abs(points(settle(steps), me) - says) < 2) break
    const [more] = await engine.look(toFen(end), { nodes: close / 2 })
    if (!more?.pv.length) break
    pv = [...pv, ...more.pv]
  }
  return pv.slice(0, LONG)
}

// Moments saved before the coach knew this much get the same careful look, once.
export async function complete(engine, moment) {
  if (moment.full) return false
  const before = parseFen(moment.fen), found = await study(engine, before, fromUci(before, moment.uci))
  for (const old of ['wrong', 'better', 'line', 'played', 'best', 'pv']) delete moment[old]
  Object.assign(moment, found, { lesson: coach(found).lesson })
  return true
}

// The coach's words for a saved moment.
export function coach({ fen, uci, good, found }) {
  const before = parseFen(fen)
  return explain({ before, move: fromUci(before, uci), ...found, reply: found.reply.pv.length ? found.reply : null,
    options: good.map(text => ({ san: toSan(before, fromUci(before, text)) })) })
}

// Any move of a game, looked at as closely as the ones a review picks.
export async function single(engine, game, ply) {
  const before = positions({ ...game, moves: game.moves.slice(0, ply) }).at(-1), found = await study(engine, before, fromUci(before, game.moves[ply].uci))
  return { ...found, lesson: coach(found).lesson, ply, seconds: seconds(game, ply) }
}

// Whether a move from the opening is worth changing. Many roads lead to an even game, so
// a small step down doesn't count unless it leaves you worse.
export const verdict = ({ drop, uci, good, found }) => {
  const left = 100 - chance(found.reply)
  return drop < SUSPECT || good.includes(uci) ? 'good' : drop < 8 && left >= 45 ? 'playable' : 'wrong'
}

const accuracy = drop => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * drop) - 3.1669))

// How long you thought, when the game came with clock times.
function seconds({ moves, tags }, i) {
  const now = moves[i].clock, last = i > 1 ? moves[i - 2].clock : parseInt(tags.TimeControl)
  if (now === undefined || !last || /\//.test(tags.TimeControl)) return
  return Math.max(0, Math.round(last - now + (+tags.TimeControl?.split('+')[1] || 0)))
}
