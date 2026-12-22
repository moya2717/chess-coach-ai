// What a player can count on a board: safe kings, busy pieces, healthy pawns.
// The weights say how much each one moved a long engine search, measured over
// real games between players rated 1000 to 1400. See tests/README.md.
import { attackers, reach, colorOf, other, kingSquare, file, rank } from './chess.js'

const FILES = [0, 1, 2, 3, 4, 5, 6, 7]
const near = f => [f - 1, f, f + 1].filter(x => x >= 0 && x < 8)
const kingFiles = f => near(Math.max(1, Math.min(6, f)))

export function phase(pos) {
  const pieces = pos.board.filter(p => p && !'pk'.includes(p.toLowerCase())).length
  return pieces <= 6 ? 'endgame' : pos.full <= 10 ? 'opening' : 'middlegame'
}

export const own = (pos, color, types) =>
  pos.board.flatMap((piece, sq) => (piece && colorOf(piece) === color && types.includes(piece.toLowerCase()) ? [sq] : []))

// How far up the board a square is, seen from one side: 0 is its own back rank.
export const height = (sq, color) => (color === 'w' ? rank(sq) : 7 - rank(sq))

// Squares a piece could go to without a pawn chasing it off.
export const room = (pos, sq) => {
  const color = colorOf(pos.board[sq])
  return reach(pos, sq).filter(to => colorOf(pos.board[to]) !== color &&
    !attackers(pos, to, other(color)).some(from => pos.board[from].toLowerCase() === 'p')).length
}

const HOMES = { w: { n: [1, 6], b: [2, 5] }, b: { n: [57, 62], b: [58, 61] } }
export const atHome = (pos, color) => ['n', 'b'].flatMap(type => HOMES[color][type].filter(sq => pos.board[sq].toLowerCase() === type && colorOf(pos.board[sq]) === color))

export const pawnsOn = (pos, color, f) => own(pos, color, 'p').filter(sq => file(sq) === f)

// Pawns close in front of the king, 0 to 3.
export const cover = (pos, color) => {
  const king = kingSquare(pos, color)
  return kingFiles(file(king)).filter(f => pawnsOn(pos, color, f).some(sq => {
    const ahead = height(sq, color) - height(king, color)
    return ahead > 0 && ahead < 3
  })).length
}

export const doubled = (pos, color) => FILES.filter(f => pawnsOn(pos, color, f).length > 1)
export const passed = (pos, color) => own(pos, color, 'p').filter(sq =>
  !near(file(sq)).some(f => pawnsOn(pos, other(color), f).some(foe => height(foe, color) > height(sq, color))))
export const openRooks = (pos, color) => own(pos, color, 'r').filter(sq => !pawnsOn(pos, color, file(sq)).length)
const toMiddle = sq => 3.5 - Math.max(Math.abs(file(sq) - 3.5), Math.abs(rank(sq) - 3.5))

// Pieces under attack that nothing guards, or that something cheaper attacks.
const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 }
const worth = (pos, sq) => VALUE[pos.board[sq].toLowerCase()]
export const uneasy = (pos, color) => own(pos, color, 'nbrq').filter(sq => {
  const foes = attackers(pos, sq, other(color))
  return foes.length && (!attackers(pos, sq, color).length || foes.some(from => worth(pos, from) < worth(pos, sq)))
})

export function count(pos, color) {
  const when = phase(pos), queens = own(pos, other(color), 'q').length > 0, sum = sqs => sqs.reduce((n, sq) => n + room(pos, sq), 0)
  const king = kingSquare(pos, color), tucked = height(king, color) === 0 && ![3, 4].includes(file(king))
  return {
    exposed: when !== 'endgame' && queens && !tucked ? 1 : 0,
    cover: when !== 'endgame' && queens && tucked ? cover(pos, color) - 3 : 0,
    minors: sum(own(pos, color, 'nb')),
    rooks: sum(own(pos, color, 'r')),
    queen: sum(own(pos, color, 'q')),
    openRooks: openRooks(pos, color).length,
    doubled: doubled(pos, color).length,
    passed: passed(pos, color).reduce((n, sq) => n + (height(sq, color) - 1) ** 2 / 9, 0),
    pair: own(pos, color, 'b').length > 1 ? 1 : 0,
    uneasy: uneasy(pos, color).length,
    kingUp: when === 'endgame' ? toMiddle(king) : 0,
  }
}
