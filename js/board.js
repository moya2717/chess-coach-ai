// The board you see. Tap a piece then a square, or drag it.
import { name, colorOf, legalMoves, play, kingSquare, inCheck } from './chess.js'

const SHAPES = {
  p: '<circle cx="20" cy="12.5" r="5.3"/><path d="M14.8 18.5h10.4l-1.3 2.5c.3 3.8 1.9 6.3 4.3 8.8H11.8c2.4-2.5 4-5 4.3-8.8z"/>',
  r: '<path d="M10.5 7h4.4v3h2.9V7h4.4v3h2.9V7h4.4v7.2l-3.2 2.6 1.2 13H12.5l1.2-13-3.2-2.6z"/>',
  n: '<path d="M12 29.8c0-6 3.6-8.3 5.7-11.5-2 .3-3.7 1.5-5.5 3.1-1.3 1.1-3.3.5-3.8-1.1-.4-1.2 0-2.4.8-3.4l4.6-5.9.5-5 4.2 3C25.3 9 30 14 30 22c0 3-.5 5.4-1.4 7.8z"/><circle class="dot" cx="16.3" cy="13.3" r="1.1"/>',
  b: '<circle cx="20" cy="6.4" r="2.1"/><path d="M20 8.8c4.6 3 7.2 6.9 7.2 10.4 0 3.2-1.9 5.4-4.2 6.7l1.3 3.9h-8.6l1.3-3.9c-2.3-1.3-4.2-3.5-4.2-6.7 0-3.5 2.6-7.4 7.2-10.4z"/><path class="cut" d="M20 14.5v6.6M16.7 17.8h6.6"/>',
  q: '<path d="M8.5 12.5l5 6.5 1.9-9.5L20 17.5l4.6-8 1.9 9.5 5-6.5-3.3 17.3H11.8z"/><circle cx="8.5" cy="10.8" r="1.9"/><circle cx="15.4" cy="7.6" r="1.9"/><circle cx="24.6" cy="7.6" r="1.9"/><circle cx="31.5" cy="10.8" r="1.9"/>',
  k: '<path class="cross" d="M20 3.3v7M17 6.2h6"/><path d="M20 12.5c3-4 11.3-3.3 11.3 3.2 0 5.3-4.9 7.3-5.4 14.1H14.1C13.6 23 8.7 21 8.7 15.7c0-6.5 8.3-7.2 11.3-3.2z"/>',
}
const BASE = '<path d="M10.7 30.3h18.6c1 0 1.9.8 1.9 1.9v2.6H8.8v-2.6c0-1.1.9-1.9 1.9-1.9z"/>'
const NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }

export const drawing = piece => `<svg viewBox="0 0 40 40" class="${colorOf(piece)}" aria-hidden="true">${SHAPES[piece.toLowerCase()]}${BASE}</svg>`

// A small still picture of a position.
export const picture = ({ board }, color) => `<svg class="picture" viewBox="0 0 320 320" aria-hidden="true">${board.map((piece, sq) => {
  const [x, y] = color === 'w' ? [sq & 7, 7 - (sq >> 3)] : [7 - (sq & 7), sq >> 3]
  return `<g transform="translate(${x * 40} ${y * 40})"><path class="${(sq + (sq >> 3)) % 2 ? 'light' : 'dark'}" d="M0 0h40v40H0z"/>${piece ? `<g class="${colorOf(piece)}">${SHAPES[piece.toLowerCase()]}${BASE}</g>` : ''}</g>`
}).join('')}</svg>`

export class Board {
  constructor(el, { color = 'w', onMove } = {}) {
    Object.assign(this, { el, color, onMove, picked: null })
    el.classList.add('board')
    el.innerHTML = '<div class="squares"></div><div class="pieces"></div><svg class="arrows" viewBox="0 0 8 8" aria-hidden="true"></svg><div class="promo" hidden></div>'
    ;[this.squares, this.pieces, this.arrows, this.promo] = el.children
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

  // last: the move that led here. arrows: [{from, to, kind}]. movable: whether you may play.
  show(pos, { last, arrows = [], movable = false, slide = false } = {}) {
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
    this.pieces.innerHTML = pos.board.map((piece, sq) => (piece ? `<div data-on="${sq}" style="${this.place(sq)}">${drawing(piece)}</div>` : '')).join('')
    if (slide && last) this.glide(last)
    this.arrows.innerHTML = arrows.map(a => this.arrow(a)).join('')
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
    return `<g class="${kind}"><path class="shaft" d="M${x1 + dx * 0.25} ${y1 + dy * 0.25}L${nx} ${ny}"/><path class="head" d="M${x2 - dx * 0.08} ${y2 - dy * 0.08}L${nx - dy * 0.24} ${ny + dx * 0.24}L${nx + dy * 0.24} ${ny - dx * 0.24}z"/></g>`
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
