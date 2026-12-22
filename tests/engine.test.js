import test from 'node:test'
import assert from 'node:assert/strict'
import { Engine } from '../js/engine.js'

test('a score the engine only knows the edge of is skipped, never cut short', async () => {
  const port = { postMessage: text => queueMicrotask(() => port.onmessage({ data: {
    uci: 'uciok', isready: 'readyok',
    'go nodes 40000': 'info depth 13 multipv 1 score cp 190 nodes 9 nps 9 pv f3e5\ninfo depth 14 multipv 1 score cp 206 lowerbound nodes 9 nps 9 pv f3e5\nbestmove f3e5',
  }[text] || '' })) }
  assert.deepEqual(await new Engine(port).look('any'), [{ cp: 190, pv: ['f3e5'] }])
})
