// The rules of chess, and nothing else.
// Squares are 0 to 63: a1 is 0, h1 is 7, a8 is 56. Uppercase pieces are White's.
// A position is never changed in place: play() hands back a new one.

export const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
export const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }

const KNIGHT = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]]
const DIAGONAL = [[1, 1], [1, -1], [-1, -1], [-1, 1]]
const STRAIGHT = [[1, 0], [0, -1], [-1, 0], [0, 1]]
const ALL = [...DIAGONAL, ...STRAIGHT]
const SLIDES = { b: DIAGONAL, r: STRAIGHT, q: ALL }

export const file = sq => sq & 7
export const rank = sq => sq >> 3
export const name = sq => 'abcdefgh'[file(sq)] + (rank(sq) + 1)
export const square = text => 'abcdefgh'.indexOf(text[0]) + (text[1] - 1) * 8
export const colorOf = piece => (piece ? (piece < 'a' ? 'w' : 'b') : '')
export const other = color => (color === 'w' ? 'b' : 'w')

const step = (sq, [df, dr]) => {
  const f = file(sq) + df, r = rank(sq) + dr
  return f < 0 || f > 7 || r < 0 || r > 7 ? -1 : r * 8 + f
}
const paint = (type, color) => (color === 'w' ? type.toUpperCase() : type)

export function parseFen(fen) {
  const [rows, turn = 'w', castling = '-', ep = '-', half = 0, full = 1] = fen.trim().split(/\s+/)
  const board = Array(64).fill('')
  rows.split('/').forEach((row, i) => {
    let f = 0
    for (const c of row) {
      if (c > '0' && c < '9') f += +c
      else board[(7 - i) * 8 + f++] = c
    }
  })
  return { board, turn, castling: castling.replace('-', ''), ep: ep === '-' ? -1 : square(ep), half: +half, full: +full }
}

export function toFen({ board, turn, castling, ep, half, full }) {
  const rows = []
  for (let r = 7; r >= 0; r--) {
    let row = '', gap = 0
    for (let f = 0; f < 8; f++) {
      const piece = board[r * 8 + f]
      if (!piece) { gap++; continue }
      row += (gap || '') + piece
      gap = 0
    }
    rows.push(row + (gap || ''))
  }
  return `${rows.join('/')} ${turn} ${castling || '-'} ${ep < 0 ? '-' : name(ep)} ${half} ${full}`
}

// Every square where a piece of this color bears on sq, pinned or not.
export function attackers({ board }, sq, color) {
  const found = []
  const back = color === 'w' ? -1 : 1
  for (const df of [-1, 1]) {
    const from = step(sq, [df, back])
    if (from >= 0 && board[from] === paint('p', color)) found.push(from)
  }
  for (const d of KNIGHT) {
    const from = step(sq, d)
    if (from >= 0 && board[from] === paint('n', color)) found.push(from)
  }
  for (const d of ALL) {
    let from = step(sq, d), near = true
    while (from >= 0 && !board[from]) { from = step(from, d); near = false }
    if (from < 0 || colorOf(board[from]) !== color) continue
    const type = board[from].toLowerCase()
    if (type === 'k' ? near : SLIDES[type]?.includes(d)) found.push(from)
  }
  return found
}

// Every square the piece on sq bears on, pinned or not.
export function reach({ board }, sq) {
  const piece = board[sq], type = piece.toLowerCase(), found = []
  if (type === 'p') return [-1, 1].map(df => step(sq, [df, piece === 'P' ? 1 : -1])).filter(to => to >= 0)
  for (const d of type === 'n' ? KNIGHT : SLIDES[type] || ALL) {
    let to = step(sq, d)
    while (to >= 0) {
      found.push(to)
      if (board[to] || type === 'n' || type === 'k') break
      to = step(to, d)
    }
  }
  return found
}

// The same position with the other side to move, as if you had skipped your turn.
export const pass = pos => ({ ...pos, turn: other(pos.turn), ep: -1 })

export const kingSquare = (pos, color) => pos.board.indexOf(paint('k', color))
export const inCheck = (pos, color = pos.turn) => attackers(pos, kingSquare(pos, color), other(color)).length > 0

function* roughMoves(pos) {
  const { board, turn, castling, ep } = pos
  const up = turn === 'w' ? 1 : -1
  for (let from = 0; from < 64; from++) {
    const piece = board[from]
    if (colorOf(piece) !== turn) continue
    const type = piece.toLowerCase()

    if (type === 'p') {
      const push = function* (to, captured = '') {
        if (rank(to) === 0 || rank(to) === 7) for (const promo of 'qrbn') yield { from, to, piece, captured, promo }
        else yield { from, to, piece, captured }
      }
      const one = step(from, [0, up])
      if (!board[one]) {
        yield* push(one)
        const two = step(one, [0, up])
        if (rank(from) === (turn === 'w' ? 1 : 6) && !board[two]) yield { from, to: two, piece, captured: '' }
      }
      for (const df of [-1, 1]) {
        const to = step(from, [df, up])
        if (to < 0) continue
        if (colorOf(board[to]) === other(turn)) yield* push(to, board[to])
        else if (to === ep) yield { from, to, piece, captured: paint('p', other(turn)), enPassant: true }
      }
      continue
    }

    for (const d of type === 'n' ? KNIGHT : SLIDES[type] || ALL) {
      let to = step(from, d)
      while (to >= 0) {
        if (colorOf(board[to]) !== turn) yield { from, to, piece, captured: board[to] }
        if (board[to] || type === 'n' || type === 'k') break
        to = step(to, d)
      }
    }

    if (type === 'k') {
      const safe = sq => !attackers(pos, sq, other(turn)).length
      if (castling.includes(paint('k', turn)) && !board[from + 1] && !board[from + 2] && [0, 1].every(i => safe(from + i)))
        yield { from, to: from + 2, piece, captured: '', castle: 'O-O' }
      if (castling.includes(paint('q', turn)) && !board[from - 1] && !board[from - 2] && !board[from - 3] && [0, 1].every(i => safe(from - i)))
        yield { from, to: from - 2, piece, captured: '', castle: 'O-O-O' }
    }
  }
}

export const legalMoves = pos => [...roughMoves(pos)].filter(move => !inCheck(play(pos, move), pos.turn))

const HOME = { 0: 'Q', 7: 'K', 4: 'KQ', 56: 'q', 63: 'k', 60: 'kq' }

export function play(pos, { from, to, piece, captured, promo, enPassant, castle }) {
  const board = pos.board.slice()
  board[to] = promo ? paint(promo, pos.turn) : piece
  board[from] = ''
  if (enPassant) board[to + (pos.turn === 'w' ? -8 : 8)] = ''
  if (castle) {
    const [rook, home] = castle === 'O-O' ? [to + 1, to - 1] : [to - 2, to + 1]
    board[home] = board[rook]
    board[rook] = ''
  }
  const lost = (HOME[from] || '') + (HOME[to] || '')
  const pawn = piece.toLowerCase() === 'p'
  return {
    board,
    turn: other(pos.turn),
    castling: [...pos.castling].filter(c => !lost.includes(c)).join(''),
    ep: pawn && Math.abs(to - from) === 16 ? (from + to) / 2 : -1,
    half: pawn || captured ? 0 : pos.half + 1,
    full: pos.full + (pos.turn === 'b' ? 1 : 0),
  }
}

export const isMate = pos => inCheck(pos) && !legalMoves(pos).length
export const isStalemate = pos => !inCheck(pos) && !legalMoves(pos).length

export function toSan(pos, move) {
  const type = move.piece.toUpperCase()
  const next = play(pos, move)
  const check = inCheck(next) ? (legalMoves(next).length ? '+' : '#') : ''
  if (move.castle) return move.castle + check
  const takes = move.captured ? 'x' : ''
  const promo = move.promo ? '=' + move.promo.toUpperCase() : ''
  if (type === 'P') return (takes && name(move.from)[0]) + takes + name(move.to) + promo + check

  const twins = legalMoves(pos).filter(m => m.piece === move.piece && m.to === move.to && m.from !== move.from)
  let which = ''
  if (twins.length) {
    const [f, r] = name(move.from)
    if (!twins.some(m => file(m.from) === file(move.from))) which = f
    else if (!twins.some(m => rank(m.from) === rank(move.from))) which = r
    else which = f + r
  }
  return type + which + takes + name(move.to) + check
}

export function fromSan(pos, text) {
  const san = text.replace(/[+#?!]+$/, '').replace(/^0-0-0$/, 'O-O-O').replace(/^0-0$/, 'O-O')
  const moves = legalMoves(pos)
  if (san.startsWith('O-')) return moves.find(m => m.castle === san)
  const parts = san.match(/^([KQRBN])?([a-h])?([1-8])?x?([a-h][1-8])(?:=?([QRBN]))?$/)
  if (!parts) return
  const [, type = 'P', f, r, to, promo] = parts
  return moves.find(m =>
    m.piece.toUpperCase() === type && m.to === square(to) && !m.castle &&
    (!f || name(m.from)[0] === f) && (!r || name(m.from)[1] === r) &&
    (m.promo || '') === (promo || '').toLowerCase())
}

export const toUci = m => name(m.from) + name(m.to) + (m.promo || '')
export const fromUci = (pos, text) => legalMoves(pos).find(m => toUci(m) === text)

// What White has minus what Black has, in pawns.
export const material = pos => pos.board.reduce((sum, p) => sum + (p ? VALUE[p.toLowerCase()] * (p < 'a' ? 1 : -1) : 0), 0)
