// The board you see. Tap a piece then a square, or drag it.
import { name, colorOf, legalMoves, play, kingSquare, inCheck } from './chess.js'

// Cut from straight edges, like the board. "cut" is the light inside a piece.
const SHAPES = {
  p: '<path d="M17.4 7.6h5.2l3.3 4.7-3.3 4.7h-5.2l-3.3-4.7z"/><path d="M16.8 19.4h6.4l4 9.6H12.8z"/><path class="cut" d="M17.9 25.2h4.2"/>',
  r: '<path d="M10.4 6.6h5v3.6h2.4V6.6h4.4v3.6h2.4V6.6h5v7.2l-3.4 3v9.2l1.8 3H12.4l1.8-3v-9.2l-3.4-3z"/><path class="cut" d="M14.2 14.2h11.6M20 18.8v6"/>',
  n: '<path d="M21.6 4.4l1 3.9 5.6 5.2 2.6 7.9L29.6 29H12.4l.8-4.7 6-6.3-5.4.9-2.9 2.7-3-3.3 1.3-4.3 6.2-5.3z"/><path class="cut" d="M14.2 13.9l3.4-1.5M24.2 12.8l2.3 6.2-.9 6.2"/>',
  b: '<path d="M20 1.9l2.1 2.5L20 6.9l-2.1-2.5z"/><path d="M20 8.4l7.2 9-3 6.2 1.9 5.4H13.9l1.9-5.4-3-6.2z"/><path class="cut" d="M19 18.6l4.4-6M17.2 24.4h5.6"/>',
  q: '<path d="M8 11l5.5 7 1.7-10.4L20 16l4.8-8.4L26.5 18l5.5-7-4 18H12z"/><path d="M8 6.9l1.7 2L8 10.9l-1.7-2zM15.2 3.4l1.7 2-1.7 2-1.7-2zM24.8 3.4l1.7 2-1.7 2-1.7-2zM32 6.9l1.7 2-1.7 2-1.7-2z"/><path class="cut" d="M14.6 24.6h10.8"/>',
  k: '<path class="cross" d="M20 2.6v8.6M16.5 5.9h7"/><path d="M20 14.6l3.6-3.6h5.8l3 5-5.2 8.2.6 4.8H12.2l.6-4.8-5.2-8.2 3-5h5.8z"/><path class="cut" d="M20 18.6v6.2M16.4 24.8h7.2"/>',
}
const BASE = '<path d="M11.4 30.8h17.2l2.6 4.2H8.8z"/>'
const NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }

// The glow is the same shape again with a wide faint edge, which costs a phone far less than a blur.
const lit = piece => { const shape = SHAPES[piece.toLowerCase()] + BASE; return `<g class="glow">${shape}</g>${shape}` }
export const drawing = piece => `<svg viewBox="0 0 40 40" class="${colorOf(piece)}" aria-hidden="true">${lit(piece)}</svg>`

// A small still picture of a position.
export const picture = ({ board }, color) => `<svg class="picture" viewBox="0 0 320 320" aria-hidden="true">${board.map((piece, sq) => {
  const [x, y] = color === 'w' ? [sq & 7, 7 - (sq >> 3)] : [7 - (sq & 7), sq >> 3]
  return `<g transform="translate(${x * 40} ${y * 40})"><path class="${(sq + (sq >> 3)) % 2 ? 'light' : 'dark'}" d="M0 0h40v40H0z"/>${piece ? `<g class="${colorOf(piece)}">${lit(piece)}</g>` : ''}</g>`
}).join('')}</svg>`

export class Board {
  constructor(el, { color = 'w', onMove } = {}) {
    Object.assign(this, { el, color, onMove, picked: null })
    el.classList.add('board')
    el.innerHTML = '<div class="squares"></div><svg class="trails" viewBox="0 0 8 8" aria-hidden="true"></svg><div class="pieces"></div><svg class="arrows" viewBox="0 0 8 8" aria-hidden="true"></svg><div class="promo" hidden></div>'
    ;[this.squares, this.trails, this.pieces, this.arrows, this.promo] = el.children
    this.squares.innerHTML = [...Array(64).keys()].map(i => {
      const sq = this.at(i % 8, i >> 3), dark = (sq + (sq >> 3)) % 2 === 0
      const labels = (i % 8 === 0 ? `<i class="r" aria-hidden="true">${name(sq)[1]}</i>` : '') + (i > 55 ? `<i class="f" aria-hidden="true">${name(sq)[0]}</i>` : '')
      return `<button data-sq="${sq}" class="${dark ? 'dark' : 'light'}">${labels}</button>`
    }).join('')
    this.cells = Object.fromEntries([...this.squares.children].map(cell => [cell.dataset.sq, cell]))
    this.squares.addEventListener('pointerdown', e => this.press(e))
    this.squares.addEventListener('click', e => { if (!e.detail) this.tap(+e.target.closest('button').dataset.sq) })
  }

  at(col, row) { return this.color === 'w' ? (7 - row) * 8 + col : row * 8 + 7 - col }
  spot(sq) { return this.color === 'w' ? [sq & 7, 7 - (sq >> 3)] : [7 - (sq & 7), sq >> 3] }

  // last: the move that led here, and mark: how it was judged. arrows: [{from, to, kind}].
  // trail: {moves, kind}, the line that led here. movable: whether you may play.
  show(pos, { last, mark, arrows = [], trail, movable = false, slide = false } = {}) {
    Object.assign(this, { pos, movable, legal: movable ? legalMoves(pos) : [] })
    this.pick(null)
    this.promo.hidden = true
    this.squares.classList.toggle('movable', movable)
    const checked = inCheck(pos) ? kingSquare(pos, pos.turn) : -1
    for (const [sq, cell] of Object.entries(this.cells)) {
      const piece = pos.board[sq]
      cell.classList.toggle('last', last?.from === +sq || last?.to === +sq)
      cell.classList.toggle('check', checked === +sq)
      cell.setAttribute('aria-label', name(+sq) + (piece ? `, ${colorOf(piece) === 'w' ? 'white' : 'black'} ${NAMES[piece.toLowerCase()]}` : ''))
    }
    this.pieces.innerHTML = pos.board.map((piece, sq) => (piece ? `<div data-on="${sq}"${mark && last?.to === sq ? ` data-mark="${mark}"` : ''} style="${this.place(sq)}">${drawing(piece)}</div>` : '')).join('')
    if (slide && last) this.glide(last)
    this.arrows.innerHTML = arrows.map(a => this.arrow(a)).join('')
    this.trails.innerHTML = trail ? trail.moves.slice(-3).map((move, i, { length }) => this.trail(move, trail.kind, length - 1 - i)).join('') : ''
  }

  // Light left behind by a move, fainter the older it is. Knights turn a corner.
  trail({ from, to }, kind, age) {
    const [x1, y1] = this.spot(from).map(n => n + 0.5), [x2, y2] = this.spot(to).map(n => n + 0.5)
    const [dx, dy] = [Math.abs(x2 - x1), Math.abs(y2 - y1)], corner = dx && dy && dx !== dy ? (dx > dy ? `H${x2}` : `V${y2}`) : ''
    const d = `M${x1} ${y1}${corner}L${x2} ${y2}`
    return `<g class="${kind}${age ? '' : ' new'}" style="opacity:${[1, 0.5, 0.25][age]}"><path class="halo" d="${d}"/><path class="beam" pathLength="1" d="${d}"/><circle cx="${x1}" cy="${y1}" r=".11"/></g>`
  }

  place(sq) {
    const [x, y] = this.spot(sq)
    return `transform:translate(${x * 100}%,${y * 100}%)`
  }

  glide({ from, to }) {
    const piece = this.pieces.querySelector(`[data-on="${to}"]`), [x, y] = this.spot(from), [x2, y2] = this.spot(to)
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    piece?.animate?.([{ transform: `translate(${x * 100}%,${y * 100}%)` }, { transform: `translate(${x2 * 100}%,${y2 * 100}%)` }], { duration: 220, easing: 'ease-out' })
  }

  arrow({ from, to, kind }) {
    const [x1, y1] = this.spot(from).map(n => n + 0.5), [x2, y2] = this.spot(to).map(n => n + 0.5)
    const far = Math.hypot(x2 - x1, y2 - y1), dx = (x2 - x1) / far, dy = (y2 - y1) / far
    const [nx, ny] = [x2 - dx * 0.42, y2 - dy * 0.42]
    return `<g class="${kind}">${['halo', 'shaft'].map(part => `<path class="${part}" d="M${x1 + dx * 0.25} ${y1 + dy * 0.25}L${nx} ${ny}"/>`).join('')}<path class="head" d="M${x2 - dx * 0.08} ${y2 - dy * 0.08}L${nx - dy * 0.24} ${ny + dx * 0.24}L${nx + dy * 0.24} ${ny - dx * 0.24}z"/></g>`
  }

  pick(sq) {
    this.picked = sq
    for (const cell of Object.values(this.cells)) cell.classList.remove('picked', 'open', 'take')
    if (sq === null) return
    this.cells[sq].classList.add('picked')
    for (const move of this.legal.filter(m => m.from === sq)) this.cells[move.to].classList.add(move.captured ? 'take' : 'open')
  }

  tap(sq) {
    if (this.picked !== null && this.legal.some(m => m.from === this.picked && m.to === sq)) return this.go(this.picked, sq)
    this.pick(this.legal.some(m => m.from === sq) && sq !== this.picked ? sq : null)
  }

  press(e) {
    const cell = e.target.closest('button')
    if (!cell || !this.movable) return
    e.preventDefault()
    const sq = +cell.dataset.sq
    if (this.legal.some(m => m.from === this.picked && m.to === sq)) return this.go(this.picked, sq)
    const wasPicked = this.picked === sq
    this.pick(this.legal.some(m => m.from === sq) ? sq : null)
    if (this.picked === null) return

    const piece = this.pieces.querySelector(`[data-on="${sq}"]`), size = cell.offsetWidth
    let dragged = false
    const drag = ({ clientX, clientY }) => {
      if (!dragged && Math.hypot(clientX - e.clientX, clientY - e.clientY) < 8) return
      dragged = true
      const box = this.el.getBoundingClientRect()
      piece.classList.add('held')
      piece.style.transform = `translate(${clientX - box.left - size / 2}px,${clientY - box.top - size}px) scale(1.5)`
    }
    const drop = ({ clientX, clientY, type }) => {
      removeEventListener('pointermove', drag)
      removeEventListener('pointerup', drop)
      removeEventListener('pointercancel', drop)
      if (!dragged) return wasPicked && this.pick(null)
      const to = type === 'pointerup' && document.elementsFromPoint(clientX, clientY).find(el => el.dataset?.sq)?.dataset.sq
      if (to && this.legal.some(m => m.from === sq && m.to === +to)) return this.go(sq, +to)
      piece.classList.remove('held')
      piece.style.cssText = this.place(sq)
    }
    addEventListener('pointermove', drag)
    addEventListener('pointerup', drop)
    addEventListener('pointercancel', drop)
  }

  go(from, to) {
    const moves = this.legal.filter(m => m.from === from && m.to === to)
    if (moves.length === 1) return this.played(moves[0])
    this.promo.hidden = false
    this.promo.innerHTML = moves.map((m, i) => `<button data-i="${i}" aria-label="${NAMES[m.promo]}">${drawing(this.pos.turn === 'w' ? m.promo.toUpperCase() : m.promo)}</button>`).join('')
    this.promo.onclick = e => { const button = e.target.closest('button'); if (button) this.played(moves[button.dataset.i]) }
  }

  played(move) {
    const before = this.pos
    this.show(play(before, move), { last: move })
    this.onMove?.(move, before)
  }
}
