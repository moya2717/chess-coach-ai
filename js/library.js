// Goes through your whole history once, newest games first, and saves after each one.
// Close the app or lock the phone and it carries on from there next time.
import { Engine } from './engine.js'
import { review, coach, VERSION, WORDS } from './review.js'
import * as store from './store.js'

// A phone has two fast cores and gets warm; a computer can do more at once.
const HANDS = Math.max(1, Math.min(6, Math.floor((navigator.hardwareConcurrency || 2) / 2)))

export const fresh = game => game.review?.version === VERSION
export const left = () => store.games().filter(game => !fresh(game))
export const library = { running: null, pace: 0, want: () => false } // pace: seconds a game has been taking lately. want: which games go first

// Sorts the mistakes in saved reviews into today's kinds. No engine needed: the lines are saved.
export async function reword() {
  for (const game of store.games()) {
    if (!game.review || game.review.words === WORDS) continue
    for (const moment of game.review.moments) if (moment.found) moment.lesson = coach(moment).lesson
    game.review.words = WORDS
    await store.save([game])
    await new Promise(go => setTimeout(go))
  }
}

let holds = 0, resume = []
// While you review a game yourself, the library waits.
export async function first(work) {
  holds++
  try { return await work() } finally { if (!--holds) { resume.forEach(go => go()); resume = [] } }
}
const turn = () => (holds ? new Promise(go => resume.push(go)) : null)

let awake = null
const stayAwake = async () => { try { awake = await navigator.wakeLock?.request('screen') } catch { awake = null } }
document.addEventListener('visibilitychange', () => { if (library.running && document.visibilityState === 'visible') stayAwake() })

export function stop() {
  library.running = null
  awake?.release().catch(() => {})
  awake = null
}

export async function analyze(tell) {
  if (library.running) return
  const run = {} // pausing and carrying on starts a new one, and the old one lets go
  Object.assign(library, { running: run, pace: 0 })
  stayAwake()
  tell()
  const taken = new Set(), saved = []
  const next = () => { const rest = left().filter(game => !taken.has(game.id)); return rest.find(library.want) || rest[0] }
  const work = async () => {
    const engine = Engine.start(), patient = { look: async (...asked) => { await turn(); return engine.look(...asked) } }
    try {
      for (let game; library.running === run && (game = next());) {
        taken.add(game.id)
        const found = await review(store.replay(game), game.color, patient, { light: true, also: store.practiced(game) })
        if (!store.data.games[game.id] || fresh(game)) continue
        if (!await store.keepReview(game, found, false)) throw new Error('This device has no room left to save more.')
        if (saved.push(Date.now()) > 30) saved.shift()
        if (saved.length > 3) library.pace = (saved.at(-1) - saved[0]) / 1000 / (saved.length - 1)
        tell()
      }
    } finally { engine.quit() }
  }
  try { await Promise.all(Array.from({ length: HANDS }, work)) } finally { if (library.running === run) stop(); tell() }
}
