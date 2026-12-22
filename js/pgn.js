// Reads the text of a game, the way Chess.com and Lichess export it.
import { START, parseFen, play, fromSan, toSan, toUci } from './chess.js'

export function splitGames(text) {
  return text.replace(/\r/g, '').split(/\n(?=\s*\[Event\s)/).map(t => t.trim()).filter(t => /\d+\s*\./.test(t))
}

export function parsePgn(text) {
  const tags = {}
  const body = text.replace(/^\s*\[(\w+)\s+"((?:[^"\\]|\\.)*)"\]\s*$/gm, (_, key, value) => ((tags[key] = value), ''))
  const words = withoutSidelines(body.replace(/\{[^}]*\[%clk (\d+):(\d+):([\d.]+)\][^}]*\}/g, (_, h, m, s) => ` @${Math.round(h * 3600 + m * 60 + +s)} `))
    .replace(/\d+\s*\.+/g, ' ')
    .split(/\s+/)
    .filter(w => w && !/^(\$\d+|1-0|0-1|1\/2-1\/2|\*|[?!]+)$/.test(w))

  const start = tags.FEN || START
  let pos = parseFen(start)
  const moves = []
  for (const word of words) {
    if (word[0] === '@') {
      if (moves.length) moves.at(-1).clock = +word.slice(1)
      continue
    }
    const move = fromSan(pos, word)
    if (!move) throw new Error(`I couldn't read the move "${word.slice(0, 12)}" after move ${Math.ceil(moves.length / 2)}.`)
    moves.push({ san: toSan(pos, move), uci: toUci(move) })
    pos = play(pos, move)
  }
  if (!moves.length) throw new Error('There are no moves in that text.')
  return { tags, start, moves }
}

// A saved game keeps its moves and clock times, and none of the rest of its text.
export function pack({ pgn, ...game }, { tags, start, moves } = parsePgn(pgn)) {
  const clocks = moves.map(m => m.clock ?? '')
  return { ...game, moves: moves.length, line: moves.map(m => m.san).join(' '),
    ...(clocks.some(c => c !== '') && { clocks: clocks.join(' ') }), ...(start !== START && { start }), ...(tags.TimeControl && { control: tags.TimeControl }) }
}

export function replay({ line, clocks, start = START, control }) {
  const times = clocks?.split(' ') || []
  let pos = parseFen(start)
  const moves = line.split(' ').map((san, i) => {
    const move = fromSan(pos, san)
    pos = play(pos, move)
    return { san, uci: toUci(move), ...(times[i] && { clock: +times[i] }) }
  })
  return { start, moves, tags: { TimeControl: control } }
}

export function unpack(game) {
  const { line, start, control, white, black, whiteElo, blackElo, result } = game
  const tags = { White: white, Black: black, WhiteElo: whiteElo, BlackElo: blackElo, Result: result, TimeControl: control, FEN: start }
  const first = start ? parseFen(start) : { turn: 'w', full: 1 }, odd = first.turn === 'b' ? 1 : 0
  const text = line.split(' ').map((san, i) => ((i + odd) % 2 ? (i ? san : `${first.full}... ${san}`) : `${first.full + (i + odd) / 2}. ${san}`)).join(' ')
  return `${Object.entries(tags).filter(([, v]) => v).map(([k, v]) => `[${k} "${v}"]`).join('\n')}\n\n${text} ${result}`
}

// Drops {comments}, ; comments and (sidelines), which can sit inside each other.
function withoutSidelines(text) {
  let out = '', depth = 0
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === '{') { const end = text.indexOf('}', i); i = end < 0 ? text.length : end; out += ' ' }
    else if (c === ';') { const end = text.indexOf('\n', i); i = end < 0 ? text.length : end; out += ' ' }
    else if (c === '(') depth++
    else if (c === ')') depth = Math.max(0, depth - 1)
    else if (!depth) out += c
  }
  return out
}
