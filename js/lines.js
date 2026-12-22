// Reads a line of engine moves the way a coach would: where it settles, what it
// wins or loses, and the idea behind the first move. Nothing here is guessed.
import { VALUE, name, play, fromUci, toUci, toSan, attackers, reach, colorOf, other, material, legalMoves, inCheck, kingSquare, file, rank } from './chess.js'
import { own } from './position.js'

const WORD = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }
export const word = piece => WORD[piece.toLowerCase()]
export const worth = piece => (piece.toLowerCase() === 'k' ? 100 : VALUE[piece.toLowerCase()])
export const list = things => (things.length < 2 ? things.join('') : `${things.slice(0, -1).join(', ')} and ${things.at(-1)}`)
const signed = (pos, me) => material(pos) * (me === 'w' ? 1 : -1)
const slides = piece => 'brq'.includes(piece.toLowerCase())

// Follows a line of engine moves from a position.
export function follow(pos, pv, most = 12) {
  const steps = []
  for (const uci of pv.slice(0, most)) {
    const move = fromUci(pos, uci)
    if (!move) break
    const next = play(pos, move)
    steps.push({ move, san: toSan(pos, move), before: pos, after: next })
    pos = next
  }
  return steps
}

export function written(steps) {
  return steps.map(({ san, before }, i) =>
    before.turn === 'w' ? `${before.full}. ${san}` : i ? san : `${before.full}… ${san}`).join(' ')
}

// What the side to move gains by taking back on a square, cheapest piece first.
export function recapture(pos, sq) {
  const taker = takeBack(pos, sq)
  return taker ? Math.max(0, gain(pos, taker)) : 0
}
const gain = (pos, move) => worth(move.captured) - recapture(play(pos, move), move.to)

// The plain way to take back on a square, whether or not it's wise.
export const takeBack = (pos, sq) => legalMoves(pos).filter(m => m.to === sq && m.captured).sort((a, b) => worth(a.piece) - worth(b.piece))[0]

// The most the side to move can win with one capture.
export const pending = pos => Math.max(0, ...legalMoves(pos).filter(m => m.captured).map(m => gain(pos, m)))

const calm = ({ after }) => !inCheck(after) && pending(after) < 1

// Cuts a line where the dust settles: no check, nothing left to take, and the
// piece count it ends on already reached for good.
export function settle(steps) {
  const quiet = steps.flatMap((step, i) => (calm(step) ? [i] : []))
  if (!quiet.length) return evened(steps)
  const count = i => material(steps[i].after), end = quiet.at(-1), least = Math.min(3, end)
  const cut = quiet.find((i, n) => i >= least && quiet.slice(n).every(j => count(j) === count(end)))
  return steps.slice(0, cut + 1)
}

// A line that stops halfway through a trade gets the rest of that trade.
function evened(steps) {
  const last = steps.at(-1)
  if (!last?.move.captured || !recapture(last.after, last.move.to)) return steps
  const move = takeBack(last.after, last.move.to)
  return evened([...steps, { move, san: toSan(last.after, move), before: last.after, after: play(last.after, move) }])
}

// Points won or lost by one side over a line, with the last trade played out.
export const net = (steps, me) => (steps.length ? points(steps, me) - signed(steps[0].before, me) : 0)

// How many points ahead one side is at the end of a line.
export const points = (steps, me) => signed(steps.at(-1).after, me)

// What changed hands, piece by piece: { lost: ['knight'], got: ['pawn', 'pawn'] }.
export function trade(steps, me) {
  const { before } = steps[0], { after } = steps.at(-1)
  const change = color => Object.fromEntries([...'pnbrq'].map(t => [t, own(before, color, t).length - own(after, color, t).length]))
  const mine = change(me), theirs = change(other(me)), lost = [], got = []
  for (const t of 'qrbnp') {
    const n = mine[t] - theirs[t]
    for (let i = 0; i < Math.abs(n); i++) (n > 0 ? lost : got).push(t)
  }
  return even({ lost, got })
}

// Who has more on the board, the same way: got is what I have extra, lost what they do.
export function standing(pos, me) {
  const extra = [...'qrbnp'].map(t => [t, own(pos, me, t).length - own(pos, other(me), t).length])
  const lost = extra.flatMap(([t, n]) => Array(Math.max(0, -n)).fill(t)), got = extra.flatMap(([t, n]) => Array(Math.max(0, n)).fill(t))
  return even({ lost, got })
}

// A bishop for a knight is an even trade.
function even({ lost, got }) {
  for (const [a, b] of ['nb', 'bn']) while (lost.includes(a) && got.includes(b)) { lost.splice(lost.indexOf(a), 1); got.splice(got.indexOf(b), 1) }
  return { lost, got }
}

const NUMBER = ['', 'a', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight']
const pieces = types => list([...new Set(types)].map(t => {
  const n = types.filter(x => x === t).length
  return `${NUMBER[n]} ${WORD[t]}${n > 1 ? 's' : ''}`
}))

// "a knight for two pawns", from the side that came out behind.
export function haul({ lost, got }) {
  if (lost.length === 1 && lost[0] === 'r' && got.length === 1 && 'nb'.includes(got[0])) return `a rook for a ${WORD[got[0]]}`
  return pieces(lost) + (got.length ? ` for ${pieces(got)}` : '')
}
export const reverse = ({ lost, got }) => ({ lost: got, got: lost })

// Follows each piece through a line, so a capture can be traced to the square
// its victim and its taker stood on after the first move.
function trace(steps) {
  const home = Object.fromEntries(steps[0].after.board.flatMap((p, sq) => (p ? [[sq, sq]] : [])))
  return steps.slice(1).flatMap(({ move, before, after }) => {
    const at = move.enPassant ? move.to + (before.turn === 'w' ? -8 : 8) : move.to
    const found = move.captured ? [{ by: before.turn, piece: move.captured, victim: home[at], taker: home[move.from], at, move, before, after }] : []
    delete home[at]
    home[move.to] = home[move.from]
    delete home[move.from]
    return found
  })
}

// Whether the square between two pieces is all that keeps a slider off its target.
const behind = (pos, from, front, back) => {
  if (!slides(pos.board[from]) || !reach(pos, from).includes(front)) return false
  const board = pos.board.slice()
  board[front] = ''
  return reach({ board }, from).includes(back)
}

// Who holds a piece still: the king or queen it would uncover by moving.
export function pinnedTo(pos, sq) {
  const me = colorOf(pos.board[sq]), them = other(me)
  for (const back of own(pos, me, 'kq')) {
    if (back === sq) continue
    const pinner = own(pos, them, 'brq').find(from => behind(pos, from, sq, back) && worth(pos.board[from]) < worth(pos.board[back]))
    if (pinner !== undefined && !(worth(pos.board[back]) < 100 && reach(pos, sq).includes(pinner))) return { back, pinner }
  }
}

// Whether a piece has anywhere to go that doesn't lose it.
const stuck = (pos, sq) => !legalMoves(pos).some(m => m.from === sq && recapture(play(pos, m), m.to) < 1)

// What the side that starts a line wins in it, dearest first, after the first move.
const taken = steps => trace(steps).filter(c => c.by === steps[0].before.turn && gain(c.before, c.move) >= 1).sort((a, b) => worth(b.piece) - worth(a.piece))

// The same with the first move counted: what falls, on which move, and where it stood.
export function spoils(steps) {
  const [{ move, before, san }] = steps, first = move.captured && gain(before, move) >= 1 ? [{ first: true, piece: move.captured, victim: move.to, move, san }] : []
  const rest = taken(steps).map(c => { const i = steps.findIndex(s => s.move === c.move); return { ...c, san: steps[i].san, soon: i < 3 } })
  return [...first, ...rest].sort((a, b) => worth(b.piece) - worth(a.piece))
}

// What the first move of a winning line is about. steps[0] belongs to the winner.
// It returns the piece that falls and how, or null when no single idea explains it.
export function motif(steps) {
  const [first] = steps, { move, before, after } = first
  const winner = before.turn, loser = other(winner)

  const prize = taken(steps)[0]
  // A pawn on the way to a rook isn't the point of the move.
  const bigger = prize && worth(prize.piece) > worth(move.captured || 'p') + 1 && net(steps, winner) > worth(move.captured || 'p') + 1
  if (move.captured && gain(before, move) >= 1 && !bigger) {
    const guards = attackers(before, move.to, loser).length, answers = legalMoves(after).filter(m => m.to === move.to && m.captured)
    const how = !answers.length ? (guards ? 'pinnedGuard' : 'free') : worth(move.piece) < worth(move.captured) ? 'cheaper' : 'outnumbered'
    return { kind: 'capture', how, prize: move.to, piece: move.captured, by: move.piece, crowd: attackers(before, move.to, winner).length, guards }
  }

  if (!prize || prize.victim === undefined) return null
  const { victim, taker, piece } = prize, king = kingSquare(after, loser)
  const about = { prize: victim, piece, move: prize.move }
  // The piece that falls has to have been there when the idea was played.
  if (after.board[victim] !== piece) return null

  if (move.captured && attackers(before, victim, loser).includes(move.to) && taker !== undefined && attackers(before, victim, winner).includes(taker))
    return { kind: 'guard', guard: move.captured, ...about }
  const hits = reach(after, move.to).filter(sq => colorOf(after.board[sq]) === loser && after.board[sq].toLowerCase() !== 'p' &&
    (worth(after.board[sq]) > worth(move.piece) || !attackers(after, sq, loser).length))
  if (taker === move.to && hits.includes(victim) && hits.length > 1) return { kind: 'fork', hits, ...about }
  if (taker === move.to && victim !== king) {
    const front = reach(after, move.to).find(sq => sq !== victim && colorOf(after.board[sq]) === loser && worth(after.board[sq]) > worth(piece) && behind(after, move.to, sq, victim))
    if (front !== undefined) return { kind: 'skewer', front, ...about }
  }
  if (taker !== undefined && taker !== move.to && attackers(after, victim, winner).includes(taker) && !attackers(before, victim, winner).includes(taker))
    return { kind: 'discovered', from: taker, check: inCheck(after), ...about }
  if (attackers(after, victim, winner).includes(move.to)) {
    const pin = pinnedTo(after, victim)
    if (pin) return { kind: 'pinned', back: pin.back, ...about }
    if (!inCheck(after) && piece.toLowerCase() !== 'p' && stuck(after, victim)) return { kind: 'trapped', ...about }
    if (!inCheck(after)) return { kind: 'attack', hits: [victim], ...about }
    return attackers(after, king, winner).includes(move.to) ? { kind: 'fork', hits: [king, victim], ...about } : { kind: 'unveiled', ...about }
  }
  return null
}

// What a move does, in a few words that anyone can check on the board.
export function caption({ move, before, after }, me, prior) {
  const mover = before.turn, whose = mover === me ? 'their' : 'your', own_ = mover === me ? 'your' : 'their'
  if (inCheck(after) && !legalMoves(after).length) return 'checkmate'
  const bits = []
  if (move.castle) bits.push('castles')
  if (move.captured) bits.push(prior?.move.captured && prior.move.to === move.to ? `takes back on ${name(move.to)}` : `takes ${whose} ${word(move.captured)}`)
  if (move.promo) bits.push(`makes a ${WORD[move.promo]}`)
  if (inCheck(after)) bits.push('check')
  const hits = reach(after, move.to).filter(sq => colorOf(after.board[sq]) === other(mover) && !'pk'.includes(after.board[sq].toLowerCase()) &&
    (worth(after.board[sq]) > worth(move.piece) || !attackers(after, sq, other(mover)).length))
  if (hits.length && !(move.captured && recapture(after, move.to) >= 1)) bits.push(`hits ${list(hits.map(sq => `${whose} ${word(after.board[sq])}`))}`)
  if (!bits.length && move.piece.toLowerCase() !== 'k' && attackers(before, move.from, other(mover)).some(from => worth(before.board[from]) < worth(move.piece) || !attackers(before, move.from, mover).length)) bits.push(`moves ${own_} ${word(move.piece)} out of danger`)
  return bits.slice(0, 2).join(', ')
}
export { toUci, file, rank }
