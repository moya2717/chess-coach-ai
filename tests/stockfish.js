// The same engine the app ships, run from Node so tests grade real positions.
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { copyFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Engine } from '../js/engine.js'

export function startEngine() {
  // This package is made of ES modules, and Node needs the engine file read as CommonJS.
  const home = mkdtempSync(join(tmpdir(), 'engine-'))
  for (const [from, to] of [['stockfish.js', 'stockfish.cjs'], ['stockfish.wasm', 'stockfish.wasm']])
    copyFileSync(fileURLToPath(new URL(`../engine/${from}`, import.meta.url)), join(home, to))
  const child = spawn(process.execPath, [join(home, 'stockfish.cjs')])
  const port = { postMessage: text => child.stdin.write(text + '\n') }
  let rest = ''
  child.stdout.on('data', chunk => {
    const lines = (rest + chunk).split('\n')
    rest = lines.pop()
    port.onmessage({ data: lines.join('\n') })
  })
  return Object.assign(new Engine(port), { stop: () => child.kill() })
}
