// Goes through a game with the engine and picks the few moments worth learning from.
import { parseFen, toFen, play, fromUci, toUci, inCheck, legalMoves } from './chess.js'
import { chance } from './engine.js'
import { explain, phase } from './explain.js'

export const QUICK = { nodes: 40000 }
export const CAREFUL = { nodes: 250000 }
const KEEP = 3       // moments to learn from in a game
const CONSIDER = 5   // the worst moves, looked at closely to find them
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

export async function review(game, color, engine, tick = () => {}) {
  const all = positions(game)
  const looks = []
  for (const [i, pos] of all.entries()) {
    looks.push(await judge(engine, pos, QUICK))
    tick((i + 1) / all.length)
  }

  const chances = all.map((pos, i) => (pos.turn === 'w' ? chance(looks[i]) : 100 - chance(looks[i])))
  const marks = {}, drops = []
  game.moves.forEach(({ uci }, i) => {
    if (looks[i].pv[0] === uci) return drops.push({ i, drop: 0 })
    const drop = Math.max(0, all[i].turn === 'w' ? chances[i] - chances[i + 1] : chances[i + 1] - chances[i])
    drops.push({ i, drop })
    if (mark(drop)) marks[i] = mark(drop)
  })

  const mine = drops.filter(({ i }) => all[i].turn === color)
  const moments = []
  for (const { i } of mine.filter(({ drop }) => drop >= 10).sort((a, b) => b.drop - a.drop).slice(0, CONSIDER)) {
    const moment = await study(engine, all[i], fromUci(all[i], game.moves[i].uci))
    if (mark(moment.drop)) marks[i] = mark(moment.drop)
    else delete marks[i]
    if (moment.drop >= 8) moments.push({ ...moment, ply: i, seconds: seconds(game, i) })
  }

  return {
    accuracy: mine.length ? Math.round(mine.reduce((sum, { drop }) => sum + accuracy(drop), 0) / mine.length) : 0,
    chances: chances.map(Math.round),
    marks,
    moments: moments.sort((a, b) => weight(b) - weight(a)).slice(0, KEEP).sort((a, b) => a.ply - b.ply),
  }
}

// A careful look at one move: how much it cost, why, and what else would have worked.
export async function study(engine, before, move) {
  const after = play(before, move)
  const options = await engine.look(toFen(before), { ...CAREFUL, lines: 3 })
  const reply = await judge(engine, after, CAREFUL)
  const [best] = options
  const drop = best.pv[0] === toUci(move) ? 0 : Math.max(0, Math.round(chance(best) - (100 - chance(reply))))
  return {
    fen: toFen(before),
    uci: toUci(move),
    drop,
    phase: phase(before),
    good: options.filter(o => chance(best) - chance(o) < 5 && !(best.mate > 0 && !(o.mate > 0))).map(o => o.pv[0]),
    ...explain({ before, move, best, reply: reply.pv.length ? reply : null }),
    pv: { best: best.pv.slice(0, 6), reply: reply.pv.slice(0, 6) },
  }
}

// A piece lost teaches more than a position gone stale.
const weight = ({ drop, lesson }) => (lesson === 'quiet' ? drop / 2 : drop)

const accuracy = drop => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * drop) - 3.1669))

// How long you thought, when the game came with clock times.
function seconds({ moves, tags }, i) {
  const now = moves[i].clock, last = i > 1 ? moves[i - 2].clock : parseInt(tags.TimeControl)
  if (now === undefined || !last || /\//.test(tags.TimeControl)) return
  return Math.max(0, Math.round(last - now + (+tags.TimeControl?.split('+')[1] || 0)))
}
