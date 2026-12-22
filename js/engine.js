// Talks to Stockfish, which runs on this device. No position ever leaves it.
// Scores come back from the point of view of whoever is to move.

const STUCK = 'The chess engine didn’t start. Close the app, open it again and retry.'

export class Engine {
  constructor(port) {
    this.port = port
    this.queue = Promise.resolve()
    this.lines = []
    port.onmessage = ({ data }) => this.hear(String(data))
    port.onerror = () => this.fail?.(new Error(STUCK))
    const slow = setTimeout(() => this.fail(new Error(STUCK)), 45000)
    this.ready = this.ask('uci', 'uciok').then(() => this.ask('isready', 'readyok')).finally(() => clearTimeout(slow))
  }

  static start(url = 'engine/stockfish.js') {
    return new Engine(new Worker(url))
  }

  quit() { this.port.terminate?.() }

  look(fen, { nodes = 40000, lines = 1 } = {}) {
    const turn = this.queue.then(() => this.ready).then(async () => {
      this.lines = []
      this.port.postMessage(`setoption name MultiPV value ${lines}`)
      this.port.postMessage(`position fen ${fen}`)
      await this.ask(`go nodes ${nodes}`, 'bestmove')
      return this.lines.filter(Boolean)
    })
    this.queue = turn.catch(() => {})
    return turn
  }

  ask(command, answer) {
    return new Promise((resolve, reject) => {
      this.waiting = answer
      this.done = resolve
      this.fail = reject
      this.port.postMessage(command)
    })
  }

  hear(text) {
    for (const line of text.split('\n')) {
      const found = line.match(/ multipv (\d+) score (cp|mate) (-?\d+) (?!\w*bound).* pv (.+)/)
      if (found) this.lines[found[1] - 1] = { [found[2]]: +found[3], pv: found[4].trim().split(' ') }
      if (this.waiting && line.startsWith(this.waiting)) {
        this.waiting = null
        this.done()
      }
    }
  }
}

// The chance of winning, 0 to 100, for the side the score belongs to.
export function chance({ cp, mate }) {
  if (mate !== undefined) return mate > 0 ? 100 : 0
  return 100 / (1 + Math.exp(-0.00368208 * Math.max(-1000, Math.min(1000, cp))))
}
