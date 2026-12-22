// Why one position is easier to play than another when no piece has fallen.
// Compares the two lines at the same moment, and ranks what differs by how much
// it mattered in a long engine search (see WEIGHT). It names counts you can check.
import { name, other, inCheck, kingSquare, file } from './chess.js'
import { count, own, room, atHome, doubled, passed, openRooks, uneasy } from './position.js'
import { pending, word } from './lines.js'

// Pawns' worth of each, fitted to long searches of 828 quiet positions from 30 rated
// games between players around 1000 to 1400. What didn't hold up there was left out.
export const WEIGHT = { exposed: -0.71, cover: 0.58, minors: 0.13, rooks: 0.08, queen: 0.08, openRooks: 0.75, doubled: -0.57, passed: 0.24, pair: 0.77, uneasy: -0.63, kingUp: 0.36 }
const ENOUGH = 0.3 // in pawns: anything smaller isn't worth naming

// The same number of moves into both lines, at a point where nothing is hanging.
function level(good, bad) {
  const calm = step => !inCheck(step.after) && pending(step.after) < 1
  const most = Math.min(good.length, bad.length, 8)
  for (let n = most; n > 1; n--) if (calm(good[n - 1]) && calm(bad[n - 1])) return [good[n - 1].after, bad[n - 1].after, n]
}

// Gives the reasons, and how many moves into the lines you have to go to see them.
export function reasons(good, bad, me) {
  const [g, b, far] = level(good, bad) || []
  if (!g) return [[], 0]
  const found = []
  for (const [side, sign] of [[me, 1], [other(me), -1]]) {
    const inGood = count(g, side), inBad = count(b, side)
    for (const key in WEIGHT) {
      const size = WEIGHT[key] * (inGood[key] - inBad[key]) * sign
      const told = size >= ENOUGH && SAY[key]?.({ g, b, side, mine: side === me, good: inGood[key], bad: inBad[key] })
      if (told) found.push({ key, size, mine: side === me, ...told })
    }
  }
  return [found.sort((x, y) => y.size - x.size), far]
}

const fresh = (now, then) => now.filter(sq => !then.includes(sq))
const spot = (pos, sq) => `${word(pos.board[sq])} on ${name(sq)}`
const least = (pos, side, types) => own(pos, side, types).sort((x, y) => room(pos, x) - room(pos, y))[0]
const most = (pos, side, types) => own(pos, side, types).sort((x, y) => room(pos, y) - room(pos, x))[0]
const squares = n => `${n} square${n === 1 ? '' : 's'}`

// Each says what you'd see, and what to look for next time.
const SAY = {
  exposed: ({ b, g, side, mine }) => {
    const pos = mine ? b : g, king = kingSquare(pos, side), home = king === (side === 'w' ? 4 : 60)
    return mine
      ? { lesson: home ? 'castle' : 'king', text: home ? 'Your king is still in the middle. In the better line it’s already safe.' : `Your king ends up on ${name(king)}, out in the open. The better line keeps it tucked away.`, look: home ? 'A king in the middle with the queens still on. That’s the time to castle before anything else.' : 'Your king’s last safe square. With queens on the board, every step forward gives them a new check.' }
      : { text: `It lets their king get to safety. The better line ${home ? 'keeps it in the middle' : 'drags it out into the open'}.`, look: 'Their king stuck in the middle. Open lines toward it while it’s there, before it gets away.' }
  },
  cover: ({ mine, good, bad }) => mine
    ? { text: `Your king is left with ${bad + 3} of the 3 pawns that shield it. The better line keeps ${good + 3}.`, look: 'The three pawns in front of your king. Each one that moves or gets traded leaves a door open.' }
    : { text: `Their king keeps ${bad + 3} of its 3 shielding pawns. The better line leaves it with ${good + 3}.`, look: 'Chances to pull away the pawns in front of their king, by trading them or making them move.' },
  minors: facts => {
    const { b, g, side, mine } = facts, home = fresh(atHome(b, side), atHome(g, side))
    if (mine && home.length) return { lesson: 'develop', text: `Your ${spot(b, home[0])} is still at home. In the better line it’s already in the game.`, look: 'Knights and bishops still on the back row. Count them before you move the same piece twice.' }
    return said('nb', 'knights and bishops')(facts)
  },
  uneasy: ({ b, g, side, mine }) => {
    const [pos, than] = mine ? [b, g] : [g, b], sq = fresh(uneasy(pos, side), uneasy(than, side))[0]
    if (sq === undefined) return
    return mine ? { text: `Your ${spot(b, sq)} is left under attack without enough cover, so you have to spend time on it.`, look: 'Your own pieces under attack. Before you make a plan, check that each one is guarded.' }
      : { text: `The better line leaves their ${spot(g, sq)} under attack, so they have to spend time on it.`, look: 'Moves that attack something. They improve your position while the other side has to react.' }
  },
  rooks: said('r', 'rooks'),
  queen: said('q', 'queen'),
  openRooks: ({ b, g, side, mine }) => {
    const [pos, other_] = mine ? [g, b] : [b, g]
    const rook = fresh(openRooks(pos, side), openRooks(other_, side))[0] ?? openRooks(pos, side)[0]
    if (rook === undefined) return
    const f = 'abcdefgh'[file(rook)]
    return { text: mine ? `The better line gives your rook the ${f}-file, with no pawn of yours in the way.` : `Their rook gets the ${f}-file, with no pawn of theirs in the way.`, look: 'Files with no pawns. Rooks belong there, and whoever gets there first usually keeps it.' }
  },
  doubled: ({ b, g, side, mine }) => {
    const [pos, other_] = mine ? [b, g] : [g, b], f = fresh(doubled(pos, side), doubled(other_, side))[0]
    if (f === undefined) return
    return mine ? { text: `You end up with two pawns on the ${'abcdefgh'[f]}-file, where they can’t guard each other.`, look: 'Trades where you’d have to take back with a pawn. Check which file it lands on.' }
      : { text: `The better line gives them two pawns on the ${'abcdefgh'[f]}-file, where they can’t guard each other.`, look: 'Trades where they have to take back with a pawn and spoil their own pawns.' }
  },
  passed: ({ b, g, side, mine }) => {
    const [pos, other_] = mine ? [g, b] : [b, g], pawn = (fresh(passed(pos, side), passed(other_, side))[0] ?? passed(pos, side).at(-1))
    if (pawn === undefined) return
    return mine ? { text: `The better line gets you a passed pawn on ${name(pawn)}: no pawn of theirs can stop it any more.`, look: 'A pawn with no enemy pawn ahead of it or beside its path. Push it when it’s guarded.' }
      : { text: `They get a passed pawn on ${name(pawn)}: no pawn of yours can stop it any more.`, look: 'Their pawns with a clear road ahead. Put a piece in front before they get moving.' }
  },
  pair: ({ mine }) => mine ? { text: 'You give up one of your two bishops. The better line keeps both.', look: 'Bishop for knight trades. Two bishops cover both colors, so ask what you get for giving one up.' }
    : { text: 'It lets them keep both bishops. The better line trades one off.', look: 'A chance to swap a knight for one of their two bishops.' },
  kingUp: ({ mine, b, g, side }) => mine ? { text: `Your king is left on ${name(kingSquare(b, side))}, far from the action. In the better line it gets to ${name(kingSquare(g, side))}.`, look: 'Queens off and few pieces left. That’s when your king becomes a fighting piece, so walk it to the middle.' }
    : { text: `Their king gets to ${name(kingSquare(b, side))}, close to the action. The better line keeps it away.`, look: 'Ways to keep their king from crossing the middle once the queens are off.' },
}

function said(types, words) {
  return ({ b, g, side, mine, good, bad }) => {
    const pieces = own(b, side, types)
    if (!pieces.length || pieces.length !== own(g, side, types).length) return
    const one = pieces.length === 1, what = one ? spot(b, pieces[0]) : words, them = one ? 'it' : 'them'
    const worst = least(b, side, types), top = most(b, side, types)
    return mine
      ? { text: `Your ${what} ${one ? 'has' : 'have'} less to do: ${squares(bad)} to go to, against ${good} in the better line.${!one && room(b, worst) < 4 ? ` The ${spot(b, worst)} is the most stuck.` : ''}`, look: 'Your least useful piece. Count where each one can go, then find a better square for the one with the lowest number.' }
      : { text: `Their ${what} ${one ? 'gets' : 'get'} more to do: ${squares(bad)} to go to, where the better line holds ${them} to ${good}.${one ? '' : ` The ${spot(b, top)} is the strongest.`}`, look: 'Their best placed piece. Trade it off, chase it with a pawn, or take the square it wants.' }
  }
}
