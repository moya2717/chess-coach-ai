// Turns the engine's lines into sentences a club player can use.
// Every claim here is read off the board, never guessed. When there is no
// tactic to point at, it says so.
import { VALUE, name, play, fromUci, toSan, attackers, colorOf, other, material, legalMoves, inCheck, kingSquare, rank, file } from './chess.js'

const WORD = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }
const word = piece => WORD[piece.toLowerCase()]
const worth = piece => (piece.toLowerCase() === 'k' ? 100 : VALUE[piece.toLowerCase()])
const list = things => (things.length < 2 ? things.join('') : `${things.slice(0, -1).join(', ')} and ${things.at(-1)}`)

export const LESSONS = {
  loose: { title: 'Pieces left hanging', habit: 'Before you let go of a piece, look at every capture they could make next.' },
  greedy: { title: 'Free pieces you missed', habit: 'At the start of your turn, check every capture you have, even the ones that look odd.' },
  fork: { title: 'Forks against you', habit: 'Look at where their knight or queen could land with check. Two targets on its path means trouble.' },
  missedFork: { title: 'Forks you missed', habit: 'When two of their pieces are loose, look for one square that hits both.' },
  mated: { title: 'Checkmates you allowed', habit: 'Check your king first: what checks do they have after your move?' },
  missedMate: { title: 'Checkmates you missed', habit: 'When their king is short of squares, try every check before anything else.' },
  tactic: { title: 'Threats you didn’t see', habit: 'Ask what their last move threatens before you start on your own idea.' },
  missedTactic: { title: 'Winning moves you missed', habit: 'Checks, captures, threats: run through all three, in that order, every turn.' },
  king: { title: 'Your king left open', habit: 'Leave the pawns in front of your king alone unless you’ve looked at every check it allows.' },
  quiet: { title: 'Drifting without a plan', habit: 'When nothing is hanging, find your worst-placed piece and improve it.' },
}

// Follows a line of engine moves from a position.
export function follow(pos, pv, most = 10) {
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

// Points won or lost for a color by the end of a line, with the last trade played out.
function swing(pos, steps, color) {
  const last = steps.at(-1)
  if (!last) return 0
  const pending = last.move.captured ? recapture(last.after, last.move.to) : 0
  const end = material(last.after) + (last.after.turn === 'w' ? pending : -pending)
  return (end - material(pos)) * (color === 'w' ? 1 : -1)
}

// What the side to move gains by taking back on a square, cheapest piece first.
function recapture(pos, sq) {
  const [taker] = legalMoves(pos).filter(m => m.to === sq).sort((a, b) => worth(a.piece) - worth(b.piece))
  return taker ? Math.max(0, worth(taker.captured) - recapture(play(pos, taker), sq)) : 0
}

const guards = (pos, sq) => attackers(pos, sq, colorOf(pos.board[sq])).length

// Pieces that the one on sq hits and could profit from taking.
function targets(pos, sq) {
  const piece = pos.board[sq]
  return pos.board.flatMap((victim, at) =>
    victim && colorOf(victim) === other(colorOf(piece)) && victim.toLowerCase() !== 'p' &&
    attackers(pos, at, colorOf(piece)).includes(sq) && (worth(victim) > worth(piece) || !guards(pos, at)) ? [at] : [])
}

function forks({ move, after }) {
  if (attackers(after, move.to, after.turn).some(from => worth(after.board[from]) <= worth(move.piece) && from !== after.board.indexOf(after.turn === 'w' ? 'K' : 'k'))) return []
  const hit = targets(after, move.to)
  return hit.length > 1 ? hit : []
}

const hitList = (pos, squares, whose) => list(squares.sort((a, b) => worth(pos.board[b]) - worth(pos.board[a])).map(sq => `${whose} ${word(pos.board[sq])}`))
const points = n => (n >= 8.5 ? 'about a queen' : n >= 4.5 ? 'about a rook' : n >= 2.5 ? 'about a piece' : n >= 1.5 ? 'about two pawns' : 'a pawn')

// before: the position you faced. move: what you played.
// best: the engine's line instead. reply: its line for them after your move.
export function explain({ before, move, best, reply }) {
  const me = before.turn
  const after = play(before, move)
  const san = toSan(before, move)
  const mine = follow(before, best.pv), theirs = follow(after, reply?.pv || [])
  const [idea] = mine, [answer] = theirs
  const line = { best: written(mine.slice(0, 5)), reply: written(theirs.slice(0, 5)) }
  const tell = (lesson, wrong, better) => ({ lesson, wrong, better, line, played: san, best: idea.san })

  if (reply?.mate > 0 && !(best.mate < 0)) {
    return tell('mated',
      reply.mate === 1 ? `${san} allows ${answer.san}, and that’s checkmate.`
        : reply.mate < 4 ? `${san} lets them force checkmate in ${reply.mate} moves, starting with ${answer.san}.`
        : `${san} opens your king to an attack that ends in checkmate. It starts with ${answer.san}.`,
      `${idea.san} keeps your king safe.`)
  }
  if (best.mate > 0 && best.mate < 4 && !(reply?.mate < 0)) {
    return tell('missedMate',
      best.mate === 1 ? 'You had checkmate in one move here.' : `You had a forced checkmate in ${best.mate} moves here.`,
      best.mate === 1 ? `${idea.san} ends the game.` : `It starts with ${idea.san}: ${line.best}.`)
  }

  const lost = answer ? -swing(before, [{ move, before, after }, ...theirs], me) : 0
  const won = swing(before, mine, me)

  if (answer && lost >= 1 && lost >= won) {
    const cost = answer.move.captured ? hanging({ before, after, move, answer: answer.move, san: answer.san }) : null
    if (cost) return tell('loose', cost, instead(before, idea, won))
    const hit = forks(answer)
    if (hit.length) return tell('fork', `${answer.san} hits ${hitList(answer.after, hit, 'your')} at the same time, and you can’t save both.`, instead(before, idea, won))
    return tell('tactic', `${san} runs into ${answer.san}. The line goes ${line.reply}, and it costs you ${points(lost)}.`, instead(before, idea, won))
  }

  if (won >= 1 && lost > -won) {
    if (idea.move.captured) {
      const free = !attackers(idea.after, idea.move.to, other(me)).length
      const prize = `their ${word(idea.move.captured)} on ${name(idea.move.to)}`
      return tell('greedy',
        free ? `You could have taken ${prize} for free. Nothing was guarding it.` : `You could have taken ${prize} and come out ahead by ${points(won)}.`,
        free ? `${idea.san} just wins it.` : `It goes ${line.best}.`)
    }
    const hit = forks(idea)
    if (hit.length) return tell('missedFork', `There was a fork here: one move hits ${hitList(idea.after, hit, 'their')} at once.`, `${idea.san} does it. They can only save one.`)
    return tell('missedTactic', `There was a way to win ${points(won)} here.`, `It starts with ${idea.san}: ${line.best}.`)
  }

  if (answer && uncovers(before, after) && !uncovers(before, idea.after))
    return tell('king', `${san} opens the file in front of your king. They answer with ${answer.san}.`, `${idea.san} was stronger: it keeps your king covered.`)

  const safe = !theirs.some(step => step.before.turn !== me && step.move.captured && step.move.captured.toLowerCase() !== 'p')
  return tell('quiet',
    `${san} ${safe ? 'doesn’t lose a piece, but it' : ''} makes your position worse.${answer ? ` They answer with ${answer.san}.` : ''}`.replace('  ', ' '),
    `${idea.san} was stronger${purpose(before, idea)}.`)
}

// Why the piece they take first was there to be taken.
function hanging({ before, after, move, answer, san }) {
  const me = before.turn, them = other(me)
  const victim = after.board[answer.to]
  if (!victim) return null
  const piece = `your ${word(victim)} on ${name(answer.to)}`
  const guarded = guards(after, answer.to)
  if (guarded && worth(answer.piece) >= worth(victim)) {
    const crowd = attackers(after, answer.to, them).length
    return crowd > guarded ? `They can take ${piece} with ${san}. It’s attacked ${times(crowd)} and guarded only ${times(guarded)}.` : null
  }
  const why = guarded ? `a ${word(answer.piece)} for a ${word(victim)} is a good trade for them` : 'nothing is guarding it'

  if (answer.to === move.to) {
    return `You put ${piece} where their ${word(answer.piece)} can take it, and ${why}.`
  }
  const couldBefore = attackers(before, answer.to, them).includes(answer.from)
  const wasGuarding = attackers(before, answer.to, me).includes(move.from)
  if (wasGuarding && !guarded) return `Your ${word(move.piece)} was guarding ${piece}. Once it moved, ${san} takes it for free.`
  if (couldBefore) return `${capital(piece)} was already under attack, and this move doesn’t help it. ${san} takes it, and ${why}.`
  return `Moving your ${word(move.piece)} opened the way to ${piece}. ${san} takes it, and ${why}.`
}

const times = n => ['', 'once', 'twice', 'three times', 'four times'][n] || `${n} times`
const capital = text => text[0].toUpperCase() + text.slice(1)

function instead(before, idea, won) {
  const { move, san } = idea
  if (move.captured && won >= 1) return `${san} was better: you come out ahead by ${points(won)}.`
  return `${san} was better${purpose(before, idea)}.`
}

// Whether the file in front of a tucked-away king has lost its pawn.
function uncovers(before, after) {
  const me = before.turn, king = kingSquare(before, me), up = me === 'w' ? 8 : -8
  if (rank(king) !== (me === 'w' ? 0 : 7) || [3, 4].includes(file(king)) || phase(before) === 'endgame') return false
  const covered = pos => [king + up, king + 2 * up].some(sq => pos.board[sq] === (me === 'w' ? 'P' : 'p'))
  return covered(before) && !covered(after)
}

// What a move does that anyone can see on the board. Empty when nothing stands out.
function purpose(before, { move, after }) {
  const me = before.turn, them = other(me)
  const type = move.piece.toLowerCase()
  const threatened = sq => attackers(before, sq, them).some(from => !guards(before, sq) || worth(before.board[from]) < worth(before.board[sq]))
  if (move.castle) return ': it tucks your king away and brings a rook out'
  if (move.captured) return `: it takes their ${word(move.captured)}`
  if (inCheck(before)) return ': it’s the best way out of check'
  if (type !== 'p' && threatened(move.from)) return `: it gets your ${word(move.piece)} out of danger`

  const saved = before.board.findIndex((piece, sq) => colorOf(piece) === me && sq !== move.from && !'pk'.includes(piece.toLowerCase()) &&
    attackers(before, sq, them).length && !guards(before, sq) && guards(after, sq))
  if (saved >= 0) return `: it guards your ${word(before.board[saved])} on ${name(saved)}`
  if (inCheck(after)) return ': the check comes first'
  const hits = targets(after, move.to).filter(sq => !attackers(before, sq, me).length)
  if (hits.length) return `: it attacks their ${word(after.board[hits[0]])} on ${name(hits[0])}`
  if ('nb'.includes(type) && rank(move.from) === (me === 'w' ? 0 : 7)) return `: it brings your ${word(move.piece)} into the game`
  if (type === 'r' && !after.board.some((p, sq) => p.toLowerCase() === 'p' && file(sq) === file(move.to))) return ': your rook gets an open file'
  if (type === 'p' && [27, 28, 35, 36].includes(move.to)) return ': it takes space in the center'
  if (type === 'k' && phase(before) === 'endgame') return ': the king is a strong piece in the endgame'
  return ''
}

export function phase(pos) {
  const pieces = pos.board.filter(p => p && !'pk'.includes(p.toLowerCase())).length
  return pieces <= 6 ? 'endgame' : pos.full <= 10 ? 'opening' : 'middlegame'
}
