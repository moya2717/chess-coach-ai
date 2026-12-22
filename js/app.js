// The screens. Each one draws itself into <main>; every button names the action it runs.
import { START, parseFen, toFen, play, fromSan, fromUci, toSan, toUci, legalMoves } from './chess.js'
import { unpack } from './pgn.js'
import { Engine, chance } from './engine.js'
import { spoken } from './explain.js'
import { LESSONS } from './habits.js'
import { review, study, complete, single, weigh, verdict, coach, positions } from './review.js'
import { history, nothing, pasted, outcome } from './games.js'
import { library, analyze, stop, first as ahead, left, fresh, reword } from './library.js'
import * as stats from './stats.js'
import * as lessons from './lessons.js'
import { planAt, plansAfter } from './plans.js'
import { SAMPLES } from './samples.js'
import { Board, picture } from './board.js'
import * as store from './store.js'

const { data, replay } = store
const main = document.querySelector('main')
const $ = selector => main.querySelector(selector)
const esc = text => String(text ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt()};`)
const many = (n, one, more = one + 's') => `${n} ${n === 1 ? one : more}`
const day = at => new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
const side = color => (color === 'w' ? 'White' : 'Black')
const wait = ms => new Promise(done => setTimeout(done, ms))

let started
const engine = () => (started ??= Engine.start())
let bringing = null // the import of your history, while it runs
let leave = () => {} // stops whatever the last screen left running

function draw(tab, html) {
  leave()
  leave = () => {}
  document.querySelectorAll('nav button').forEach(b => b.toggleAttribute('aria-current', b.dataset.do === tab))
  const waiting = store.due().length
  document.querySelector('nav .count').textContent = waiting || ''
  main.innerHTML = html
  scrollTo(0, 0)
}

const opponent = game => (game.color === 'w' ? { name: game.black, elo: game.blackElo } : { name: game.white, elo: game.whiteElo })
const versus = game => { const { name, elo } = opponent(game); return `${esc(name)}${elo ? ` <small>${elo}</small>` : ''}` }

// ---- Games ----

const SHOWN = 12, MOST = 200

function showGames(note = '', all = false) {
  const games = store.games()
  if (!games.length) return welcome(note)
  const open = games.filter(g => !data.seen[g.id]), slow = open.filter(g => g.speed !== 'bullet')
  const next = slow.find(g => outcome(g) === 'lost') || slow[0] || open[0]
  const waiting = store.due().length
  draw('games', `
    <section class="lead${next ? ' pictured' : ''}">
      ${next ? `${picture(positions(replay(next)).at(-1), next.color)}<h1>${outcome(next) === 'lost' ? 'Learn from this loss' : 'Your next game to review'}</h1>
        <p>Against ${versus(next)}. Replay the moments that cost you most.</p>
        <button class="main" data-do="open" data-id="${esc(next.id)}">Start the review</button>`
      : waiting ? `<h1>${many(waiting, 'position')} to practice</h1><p>All your games are reviewed. These are moves you got wrong before.</p><button class="main" data-do="practice">Practice now</button>`
      : `<h1>All caught up</h1><p>Go play a game, then bring it in here.</p>`}
    </section>
    ${note ? `<p class="note" role="status">${esc(note)}</p>` : ''}
    <div class="working"></div>
    <div class="row head"><h2>Your games</h2>
      ${store.names().length ? '<button data-do="refresh">Get new games</button>' : '<button data-do="add">Add games</button>'}</div>
    <ul class="games">${games.slice(0, all ? MOST : SHOWN).map(gameRow).join('')}</ul>
    ${!all && games.length > SHOWN ? `<button data-do="all">Show ${games.length > MOST ? `the latest ${MOST} of ${games.length}` : `all ${games.length}`}</button>` : ''}`)
  working()
}

// What's going on in the background: your history coming in, then being analyzed.
function working() {
  const el = $('.working')
  if (!el) return
  const all = store.games().length, rest = left().length, checked = all - rest
  const time = !bringing && library.pace && spell(library.pace * rest)
  const coming = bringing && `<section class="bulk"><p><b>Bringing in your history.</b> ${many(all, 'game')} so far${bringing.back ? `, back to ${month(bringing.back)}` : ''}.${bringing.waiting ? ' The site asked for a short break, so this waits a minute.' : ''}</p>
      <progress ${bringing.part ? `max="1" value="${bringing.part}"` : ''}></progress><button data-do="halt">Stop for now</button></section>`
  const looking = library.running
    ? `<section class="bulk"><p><b>Analyzing your games.</b> ${checked} of ${all} done${time ? `, ${time} to go` : ''}. Keep the app open. If you close it, it carries on from here next time.</p>
      <progress max="${all}" value="${checked}"></progress><button data-do="stop">Pause</button></section>`
    : rest > 1 && !bringing
    ? `<section class="bulk"><p>${checked ? `<b>${checked} of ${all} games analyzed.</b> Once they’re all done, only new games need it.` : `<b>Analyze all ${all} games once.</b> Then the app knows what you repeat, and only new games need it.`} It works while the app is open, so plug in your phone first.</p>
      <button class="main" data-do="analyze">${checked ? 'Carry on' : 'Analyze my games'}</button></section>` : ''
  el.innerHTML = (coming || '') + looking
}

const month = at => new Date(at).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
const spell = seconds => (seconds < 90 ? 'about a minute' : seconds < 5400 ? `about ${Math.round(seconds / 60)} minutes` : `about ${Math.round(seconds / 3600)} hours`)

async function analyzeAll() {
  if (library.running) return
  data.auto = true
  store.save()
  try { await analyze(refresh) } catch (error) { if ($('.working')) showGames(error.message) }
}
const refresh = () => { working(); if ($('.numbers') && !library.running) you() }

function gameRow(game) {
  const how = outcome(game), found = fresh(game) ? game.review.moments.length : undefined
  return `<li><button data-do="open" data-id="${esc(game.id)}">
    <span class="how ${how}">${{ won: 'Won', lost: 'Lost', drew: 'Draw' }[how] || 'Open'}</span>
    <span class="who"><b>${versus(game)}</b><span>${[day(game.at), game.speed, game.opening].filter(Boolean).map(esc).join(' · ')}</span></span>
    <span class="state${found === undefined ? ' new' : ''}">${found !== undefined ? (found ? many(found, 'moment') : 'Clean') : 'Review'}</span></button></li>`
}

function welcome(note = '', typed) {
  draw('games', `
    <section class="lead">
      <h1>Learn from the games you already played</h1>
      <p>Bring in your games. You’ll replay the moments that cost you most, find the better move yourself, and see why.</p>
    </section>
    ${note ? `<p class="note" role="status">${esc(note)}</p>` : ''}
    ${nameForm(typed)}
    <div class="ways"><button data-do="paste">Paste a game</button><button data-do="sample">Sample games</button></div>
    <p class="fine">Your games and reviews stay on this device. The chess engine runs here too.</p>`)
}

const nameForm = (names = data.names) => `
  <form class="name" data-do="fetch">
    <fieldset><legend>Where do you play?</legend>
      ${[['chesscom', 'Chess.com'], ['lichess', 'Lichess']].map(([id, label]) => `<label><input type="radio" name="site" id="site-${id}" value="${id}" ${(names.lichess && !names.chesscom ? 'lichess' : 'chesscom') === id ? 'checked' : ''}><span>${label}</span></label>`).join('')}
    </fieldset>
    <label for="player">Your username there</label>
    <input id="player" name="player" value="${esc(names.chesscom || names.lichess)}" autocapitalize="none" autocorrect="off" autocomplete="off" spellcheck="false" required>
    <button class="main">Get my games</button>
  </form>`

function addGames(note = '', typed) {
  draw('games', `<button class="back" data-do="games">Games</button><h1>Add games</h1>
    ${note ? `<p class="note" role="status">${esc(note)}</p>` : ''}${nameForm(typed)}
    <div class="ways"><button data-do="paste">Paste a game</button><button data-do="sample">Sample games</button></div>`)
}

// Asks each site for what isn't here yet: everything the first time, only new games after that.
async function bringIn(names) {
  if (bringing) return
  const button = $('.name .main') || $('[data-do=refresh]')
  if (button) Object.assign(button, { disabled: true, textContent: 'Getting your games…' })
  const work = (bringing = { part: 0 }), before = store.games().length
  let failed
  for (const [site, name] of Object.entries(names).filter(([, name]) => name)) {
    const seen = data.history[site]?.name === name.toLowerCase() ? data.history[site] : { name: name.toLowerCase() }
    let any = Boolean(seen.whole)
    try {
      for await (const { found, part } of history(site, name, seen, () => { work.waiting = true; working(); return !work.stopped })) {
        any ||= found.length > 0
        if (!found.length) continue
        data.names[site] = name
        data.history[site] = seen
        store.add(found)
        Object.assign(work, { part, back: Math.min(...found.map(g => g.at)), waiting: false })
        if (button?.isConnected) showGames()
        working()
        if (data.auto) analyzeAll()
        if (work.stopped) break
      }
      if (!any) throw nothing(site, name)
    } catch (error) { failed = error.message }
    if (work.stopped) break
  }
  bringing = null
  store.save()
  const fresh = store.games().length - before
  if (!store.games().length) return welcome(failed, names)
  if ($('.name') && failed && !fresh) return addGames(failed, names)
  if ($('.working')) ($('.numbers') ? you : showGames)([fresh ? `${many(fresh, 'new game')} added.` : failed ? '' : 'No new games since last time.', failed].filter(Boolean).join(' '))
  if (data.auto && left().length) analyzeAll()
}

function pasteGame(note = '', text = '') {
  draw('games', `<button class="back" data-do="games">Games</button><h1>Paste a game</h1>
    <p>In Chess.com, open the game, tap Share, and copy the PGN. Several games at once are fine.</p>
    ${note ? `<p class="note" role="status">${esc(note)}</p>` : ''}
    <form data-do="read"><label for="pgn">Game text (PGN)</label>
      <textarea id="pgn" rows="9" spellcheck="false" autocapitalize="none" required>${esc(text)}</textarea>
      <button class="main">Add it</button>
      <label class="file">Or pick a PGN file<input type="file" id="pgn-file" accept=".pgn,.txt,text/plain"></label></form>`)
}

function readPaste(text) {
  try {
    const found = pasted(text, store.names()), unsure = found.filter(g => !g.color)
    if (unsure.length) return askSide(found, unsure[0])
    store.add(found)
    found.length === 1 ? open(found[0].id) : showGames(`${many(found.length, 'game')} added.`)
  } catch (error) { pasteGame(error.message, text) }
}

function askSide(found, game) {
  const names = [game.white, game.black]
  draw('games', `<h1>Which one is you?</h1><p>${many(found.length, 'game')} to add.</p>
    <div class="ways">${names.map((name, i) => `<button class="main" data-side="${i}">${esc(name)} <small>${side('wb'[i])}</small></button>`).join('')}</div>`)
  main.querySelectorAll('[data-side]').forEach(button => button.onclick = () => {
    const me = names[button.dataset.side]
    for (const g of found) g.color ||= g.white === me ? 'w' : g.black === me ? 'b' : 'wb'[button.dataset.side]
    store.add(found)
    found.length === 1 ? open(found[0].id) : showGames(`${many(found.length, 'game')} added.`)
  })
}

function trySamples() {
  store.add(pasted(SAMPLES, ['You']).map((g, i) => ({ ...g, at: Date.now() - i * 864e5 })))
  showGames('These are made-up games to try the app with. Remove them any time under You.')
}

// ---- Review ----

async function open(id) {
  const game = data.games[id]
  if (!fresh(game)) {
    draw('games', `<section class="lead thinking"><h1>Looking through your game</h1>
      <p>Against ${versus(game)}. The engine is checking every move on this device.</p>
      <progress max="1" value="0"></progress><button data-do="games">Not now</button></section>`)
    let here = true
    leave = () => (here = false)
    try {
      const found = await ahead(() => review(replay(game), game.color, engine(), { also: store.practiced(game), tick: part => { const bar = here && $('progress'); if (bar) bar.value = part } }))
      store.keepReview(game, found)
    } catch (error) {
      started = null
      if (here) showGames(error.message)
      return
    }
    if (!here) return
  }
  data.seen[id] = 1
  store.save()
  game.review.moments.length ? walk(game) : wholeGame(game)
}

function walk(game, i = 0, own = 0, said = new Set()) {
  const { moments } = game.review, past = i ? '' : stats.context(game, store.games())
  if (i === moments.length) return summary(game, own)
  const moment = moments[i]
  draw('games', `<button class="back" data-do="games">Games</button><div class="lesson"></div>`)
  lesson($('.lesson'), {
    game, moment, id: `${game.id}#${moment.ply}`,
    label: `Moment ${i + 1} of ${moments.length}`, past,
    next: i + 1 < moments.length ? 'Next moment' : 'Finish',
    said, done: right => walk(game, i + 1, own + right, said),
  })
}

function summary(game, own) {
  const { moments, accuracy } = game.review
  const worst = moments.reduce((a, b) => (b.drop > a.drop ? b : a))
  draw('games', `<button class="back" data-do="games">Games</button>
    <section class="lead"><h1>You found ${own} of ${moments.length} on your own</h1>
      <p>Your accuracy against ${versus(game)} was ${accuracy} out of 100.</p></section>
    <section class="habit"><h2>Take this into your next game</h2><p>${LESSONS[worst.lesson].habit}</p></section>
    <p>These positions come back under Learn, starting ${own === moments.length ? 'in three days' : 'tomorrow'}.</p>
    <button class="main" data-do="games">Back to my games</button>
    <div class="ways"><button data-do="whole" data-id="${esc(game.id)}">Whole game</button>${copyButton(game)}</div>`)
}

const copyButton = game => `<button data-do="copy" data-id="${esc(game.id)}">Copy for Claude</button>`

function forClaude(game) {
  const { name, elo } = opponent(game), mine = game.color === 'w' ? game.whiteElo : game.blackElo
  return `I'm learning chess${mine ? ` and I'm rated about ${mine}` : ''}. I played ${side(game.color)} against ${name}${elo ? ` (${elo})` : ''}. Here is the game, and the moments where Stockfish says I lost the most. Help me understand the ideas behind them in plain words, one at a time, and ask me a question before you give each answer.

${unpack(game)}

${game.review.moments.map((m, i) => { const { played, best, line } = coach(m); return `${i + 1}. Position: ${m.fen}\nI played ${played}. Better was ${best}.\nBetter line: ${line.best}\nWhat I ran into: ${line.reply || 'n/a'}` }).join('\n\n')}`
}

// One position to solve. Used by a review and by practice.
// said: the habits this sitting already spelled out, so each one is told once.
async function lesson(el, { game, moment, id, label, past, next, said, done }) {
  let alive = true
  leave = () => (alive = false)
  if (!moment.full) {
    el.innerHTML = '<p class="ask">Taking a closer look at this move…</p>'
    try { if (await ahead(() => complete(engine(), moment))) store.save([game]) } catch (error) { started = null; return alive && showGames(error.message) }
    if (!alive) return
  }
  const before = parseFen(moment.fen), color = before.turn
  const told = coach(moment), best = fromUci(before, moment.found.best.pv[0])
  let first = true, hinted = false
  const played = replay(game), reached = positions(played).at(moment.ply - 1), came = moment.ply ? played.moves[moment.ply - 1] : null
  const last = came && fromUci(reached, came.uci)

  el.innerHTML = `<div class="place"><b>${esc(label)}</b><span>Move ${before.full}, you’re ${side(color)}</span></div>${past ? `<p class="fine past">${esc(past)}</p>` : ''}<div class="slot"></div><div class="words" aria-live="polite"></div>`
  const words = el.querySelector('.words')
  const board = new Board(el.querySelector('.slot'), { color, onMove: attempt })
  const ask = (note = '') => {
    board.show(before, { last, movable: true })
    words.innerHTML = `<p class="ask">You played <b>${esc(told.played)}</b> here. Find something better.</p>${note}
      <div class="ways"><button data-do="hint">Hint</button><button data-do="tell">Show me</button></div>`
    words.querySelector('[data-do=hint]').onclick = () => {
      hinted = true
      board.pick(best.from)
      words.querySelector('[data-do=hint]').replaceWith(Object.assign(document.createElement('span'), { className: 'fine', textContent: 'Try the piece that’s lit up.' }))
    }
    words.querySelector('[data-do=tell]').onclick = () => { first = false; answer(best, '') }
  }

  async function attempt(move) {
    const uci = toUci(move)
    if (uci === moment.uci) return again(`That’s the move you played. ${esc(told.wrong)}`)
    if (moment.good.includes(uci)) return answer(move, uci === moment.good[0] ? 'Yes, that’s it.' : 'Yes, that works too.')
    words.innerHTML = '<p class="ask">Checking your move…</p>'
    try {
      const tried = await ahead(() => study(engine(), before, move))
      if (!alive) return
      if (tried.drop < 5) return answer(move, 'Yes, that works too.')
      again(esc(coach(tried).wrong))
    } catch { alive && again('I couldn’t check that one. Try another.') }
  }

  async function again(note) {
    first = false
    words.innerHTML = `<p class="miss">Not this one. ${note}</p>`
    await wait(400)
    if (!alive) return
    ask(`<p class="miss">Not this one. ${note}</p>`)
  }

  function answer(move, praise) {
    const right = first && !hinted
    store.answered(id, right)
    const after = play(before, move), { more } = told
    board.show(after, { last: move, trail: { moves: [move], kind: 'good' } })
    const { title, habit } = LESSONS[told.lesson], heard = said.has(told.lesson)
    said.add(told.lesson)
    words.innerHTML = `
      ${praise ? `<p class="hit">${praise}</p>` : ''}
      <p><b>What went wrong.</b> ${esc(told.wrong)}</p>
      <p><b>Better.</b> ${esc(told.better)}</p>
      ${moment.seconds !== undefined && moment.seconds <= 10 ? `<p>You spent ${moment.seconds ? many(moment.seconds, 'second') : 'under a second'} on ${esc(told.played)}.</p>` : ''}
      <div class="ways"><button data-line="mine">My line</button><button data-line="best">Better line</button></div>
      <details class="why"><summary>Compare the two lines</summary>
        ${more.first ? `<p><b>Before you moved.</b> ${esc(more.first)}</p>` : ''}
        ${lineCard('mine', 'Your move', told.played, more.mine)}${lineCard('best', 'Better', told.best, more.best)}
        <p><b>The difference.</b> ${esc(more.gap)}</p>
        ${more.also.length ? `<p><b>Also good.</b> ${more.also.map(esc).join(' or ')}.</p>` : ''}
      </details>
      <section class="habit"><h2>What to look for</h2><p>${esc(more.look)}</p><p class="fine"><b>${title}.</b> ${heard ? 'The same habit as one you just looked at.' : habit} ${esc(stats.repeats(told.lesson, store.games()))}</p></section>
      <button class="main">${next}</button>`
    words.querySelector('.main').onclick = () => done(right ? 1 : 0)
    words.querySelectorAll('[data-line]').forEach(b => (b.onclick = () => playOut(b.dataset.line)))
    words.querySelectorAll('[data-step]').forEach(b => (b.onclick = () => { run++; stepTo(b.closest('.line').dataset.which, +b.dataset.step) }))
  }

  // One line of moves you can tap through, with what each move does.
  const lineCard = (which, label, san, { steps, chance, end }) => `<section class="line ${which}" data-which="${which}">
    <h3>${label}: ${esc(san)}<span>${chance} in 100</span></h3>
    <div class="walk">${steps.map((s, i) => `<button data-step="${i}" class="${s.mine ? 'me' : ''}">${esc(s.san)}</button>`).join('')}</div>
    <output></output><p>${esc(end)}</p></section>`

  function stepTo(which, i) {
    const { steps } = told.more[which], card = words.querySelector(`.line.${which}`), { san, note, mine, move, after } = steps[i]
    words.querySelector('.why').open = true
    words.querySelectorAll('.walk button').forEach(b => b.toggleAttribute('aria-current', b.closest('.line') === card && +b.dataset.step === i))
    words.querySelectorAll('.line output').forEach(o => (o.textContent = ''))
    card.querySelector('output').textContent = `${mine ? 'You play' : 'They play'} ${san}${note ? `: ${note}` : ''}.`
    board.show(after, { last: move, slide: true, trail: { moves: steps.slice(0, i + 1).map(s => s.move), kind: which === 'best' ? 'good' : 'bad' } })
  }

  let run = 0
  async function playOut(which) {
    const mine = ++run, { steps } = told.more[which]
    words.querySelector('.why').open = true
    board.show(before, { arrows: [{ ...steps[0].move, kind: which === 'best' ? 'good' : 'bad' }] })
    words.querySelector(`.line.${which}`).scrollIntoView({ block: 'start', behavior: 'smooth' })
    for (const i of steps.keys()) {
      await wait(i ? 1500 : 1000)
      if (!alive || mine !== run) return
      stepTo(which, i)
    }
  }

  ask()
}

function wholeGame(game) {
  const pgn = replay(game), all = positions(pgn), { review: r } = game
  const height = c => 100 - (game.color === 'w' ? c : 100 - c)
  const spots = r.chances.map((c, i) => `${(i / (all.length - 1)) * 100} ${height(c)}`), path = spots.join('L')
  let at = r.moments[0]?.ply + 1 || all.length - 1
  draw('games', `<button class="back" data-do="games">Games</button>
    <div class="place"><b>Against ${versus(game)}</b><span>Accuracy ${r.accuracy}</span></div>
    ${r.moments.length ? '' : '<p class="note">No costly mistakes in this one. Step through it if you like.</p>'}
    <div class="slot"></div>
    <div class="steps"><button data-step="-1" aria-label="Back one move">Back</button><output></output><button data-step="1" aria-label="Forward one move">Next</button></div>
    <figure class="graph"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="area" d="M0 100L${path}L100 100z"/><line class="mid" x1="0" x2="100" y1="50" y2="50"/><path class="halo" d="M${path}"/><path class="trace" d="M${path}"/>${Object.entries(r.marks).map(([i, mark]) => `<path class="${mark}" d="M${spots[+i + 1]}h0"/>`).join('')}<line class="now" y1="0" y2="100"/></svg>
      <figcaption>Your chance of winning, move by move. Tap to jump.</figcaption></figure>
    <ol class="moves">${pgn.moves.map(({ san }, i) => `${i % 2 ? '' : `<li><span>${all[i].full}.</span>`}<button data-at="${i + 1}" class="${r.marks[i] || ''}">${san}</button>`).join('')}</ol>
    <div class="ways">${r.moments.length ? `<button data-do="again" data-id="${esc(game.id)}">Replay the ${many(r.moments.length, 'moment')}</button>` : ''}${copyButton(game)}</div>
    ${game.link ? `<p><a href="${esc(game.link)}" target="_blank" rel="noopener noreferrer">Open the original game</a></p>` : ''}`)
  const board = new Board($('.slot'), { color: game.color })

  const go = (to, slide) => {
    at = Math.max(0, Math.min(all.length - 1, to))
    const move = at ? fromUci(all[at - 1], pgn.moves[at - 1].uci) : null, moment = r.moments.find(m => m.ply === at - 1)
    const mark = r.marks[at - 1]
    board.show(all[at], { last: move, slide, mark, trail: move && { moves: [move], kind: mark ? 'bad' : 'calm' } })
    $('output').innerHTML = at ? `<b>${pgn.moves[at - 1].san}</b> ${{ blunder: 'Big mistake', mistake: 'Mistake', slip: 'Small slip' }[mark] || ''}${moment ? `<span>${esc(coach(moment).better)}</span>` : ''}` : 'The start'
    $('.now').setAttribute('x1', (at / (all.length - 1)) * 100)
    $('.now').setAttribute('x2', (at / (all.length - 1)) * 100)
    main.querySelectorAll('.moves button').forEach(b => b.toggleAttribute('aria-current', +b.dataset.at === at))
  }
  $('.steps').onclick = e => { const step = +e.target.closest('button')?.dataset.step; if (step) go(at + step, step > 0) }
  $('.moves').onclick = e => { const to = e.target.closest('button')?.dataset.at; if (to) { go(+to); $('.slot').scrollIntoView({ block: 'nearest' }) } }
  $('.graph svg').onclick = e => { const box = e.currentTarget.getBoundingClientRect(); go(Math.round(((e.clientX - box.left) / box.width) * (all.length - 1))) }
  const keys = e => ({ ArrowLeft: () => go(at - 1), ArrowRight: () => go(at + 1, true) })[e.key]?.()
  addEventListener('keydown', keys)
  leave = () => removeEventListener('keydown', keys)
  go(at)
}

// ---- Practice ----

function practice(count = 0, said) {
  const queue = store.due(), all = store.cards()
  if (!queue.length) {
    const next = all.map(({ card }) => card.due).sort()[0]
    return draw('learn', `<section class="lead"><h1>${count ? `Done, ${many(count, 'position')} practiced` : all.length ? 'Nothing to practice today' : 'Practice your own mistakes'}</h1>
      <p>${next ? `The next one comes back ${day(next + 'T12:00')}. Positions return just before you’d forget them.` : 'Review a game first. The moves you got wrong come back here until you know them.'}</p>
      <button class="main" data-do="learn">Back to Learn</button></section>`)
  }
  drill(queue, (_, said) => practice(count + 1, said), said)
}

function drill([{ id, game, moment }, ...rest], then, said = new Set()) {
  draw('learn', '<button class="back" data-do="learn">Stop for now</button><div class="lesson"></div>')
  lesson($('.lesson'), { game, moment, id, label: `${many(rest.length + 1, 'position')} left`, next: rest.length ? 'Next position' : 'Finish', said, done: () => then(rest, said) })
}

// ---- Learn ----

const latest = () => store.games().filter(g => g.review).slice(0, RECENT)
const row = (left, title, sub, right, does) => `<li><button ${does}>${left}<span class="who"><b>${title}</b><span>${sub}</span></span><span class="state">${right}</span></button></li>`
const rows = items => `<ul class="games picks">${items.join('')}</ul>`
const says = facts => (facts.length ? `<h2>What your games say</h2><ul class="says">${facts.map(fact => `<li>${esc(fact)}</li>`).join('')}</ul>` : '')
const openingRow = o => row('', esc(lessons.title(o.name)), `As ${o.as}, ${many(o.all, 'game')}`, `${o.rate}%`, `data-do="opening" data-name="${esc(o.name)}" data-color="${o.color}"`)

function learn(note = '') {
  const games = store.games(), plan = lessons.program(games, latest()), waiting = store.due().length
  const weak = [
    ...plan.habits.map(h => row('', LESSONS[h.lesson].title, h.losses > 1 ? `Turned ${h.losses} of your latest losses` : `${h.n} times in your latest games`, '', `data-do="habit" data-lesson="${h.lesson}"`)),
    ...(plan.escaped ? [row('', 'Won games that got away', `${plan.escaped} games you were winning`, '', 'data-do="escaped"')] : []),
    ...plan.weak.map(openingRow),
  ]
  draw('learn', `
    <section class="lead">${waiting ? `<h1>${many(waiting, 'position')} to practice</h1><p>Moves you got wrong before, back just before you’d forget them.</p><button class="main" data-do="practice">Practice now</button>`
      : `<h1>Learn from your own games</h1><p>${games.length ? 'Pick something below. Every lesson is made from games you played.' : 'Bring in your games first. Your lessons are made from them.'}</p>${games.length ? '' : '<button class="main" data-do="games">Go to my games</button>'}`}</section>
    ${note ? `<p class="note" role="status">${esc(note)}</p>` : ''}
    <div class="working"></div>
    ${plan.strong.length ? `<h2>Build on your strengths</h2>${rows(plan.strong.map(openingRow))}` : ''}
    ${weak.length ? `<h2>Work on your weak spots</h2>${rows(weak)}` : ''}
    ${plan.all.length ? `<h2>All your openings</h2>${rows(plan.all.slice(0, SOME).map(openingRow))}
      ${plan.all.length > SOME ? `<details class="rest"><summary>Show ${plan.all.length - SOME} more</summary>${rows(plan.all.slice(SOME).map(openingRow))}</details>` : ''}<p class="fine">The number is your score: wins, plus half your draws.</p>`
      : games.length ? `<p class="fine">An opening gets its own lesson once you’ve played it ${lessons.FEW} times with the same color.</p>` : ''}`)
  working()
}

// A position from one of your games, ready to solve. Looks at it closely when no review did.
async function toSolve({ game, ply, moment }) {
  moment ||= store.momentAt(game, ply)
  if (!moment) {
    moment = await ahead(() => single(engine(), replay(game), ply))
    store.keepSpot(game, moment)
  }
  return { id: `${game.id}#${ply}`, game, moment }
}

const playedRow = ({ game, ply }, i) => row(`<span class="how ${outcome(game)}">${{ won: 'Won', lost: 'Lost', drew: 'Draw' }[outcome(game)] || 'Open'}</span>`,
  esc(lessons.numbered(game.line.split(' ')[ply], ply)), `Against ${versus(game)} · ${day(game.at)}`, 'Look', `data-spot="${i}"`)

// Makes a list of positions from your games solvable, one at a time or as a set.
function solving(spots, back) {
  const go = async some => {
    draw('learn', '<section class="lead thinking"><h1>Setting up the board</h1></section>')
    let here = true
    leave = () => (here = false)
    const ready = []
    try { for (const one of some) ready.push(await toSolve(one)) } catch (error) { started = null; return here && learn(error.message) }
    const next = (rest, said) => (rest.length ? drill(rest, next, said) : back())
    if (here) next(ready)
  }
  main.querySelectorAll('[data-spot]').forEach(b => (b.onclick = () => go([spots[b.dataset.spot]])))
  $('[data-all]')?.addEventListener('click', () => go(spots.slice(0, FIVE)))
}

const FIVE = 5, LISTED = 6, SOME = 8

function habit(lesson) {
  const { spots, facts } = lessons.habit(latest(), lesson), { title, habit: rule, how } = LESSONS[lesson]
  // Positions you haven't practiced yet come first.
  spots.sort((a, b) => Boolean(data.cards[`${a.game.id}#${a.ply}`]) - Boolean(data.cards[`${b.game.id}#${b.ply}`]))
  draw('learn', `<button class="back" data-do="learn">Learn</button>
    <section class="lead"><h1>${title}</h1><p>${rule}</p>${spots.length ? `<button class="main" data-all>Practice ${many(Math.min(FIVE, spots.length), 'position')} from your games</button>` : ''}</section>
    <h2>How to train it</h2><ol class="todo">${how.map(step => `<li>${step}</li>`).join('')}</ol>
    ${says(facts)}
    ${spots.length ? `<h2>Where it happened</h2>${rows(spots.slice(0, LISTED).map(playedRow))}` : ''}`)
  solving(spots, () => habit(lesson))
}

function escaped() {
  const { had, slips } = lessons.escaped(store.games()), spots = slips.filter(s => s.ply !== undefined), draws = slips.filter(s => outcome(s.game) === 'drew').length, calm = slips.length - spots.length
  draw('learn', `<button class="back" data-do="learn">Learn</button>
    <section class="lead"><h1>Won games that got away</h1><p>Once you’re winning, the job changes: give them fewer chances, not yourself more.</p>
      ${spots.length ? `<button class="main" data-all>Practice ${many(Math.min(FIVE, spots.length), 'position')} from these games</button>` : ''}</section>
    <h2>How to train it</h2><ol class="todo"><li>When you’re ahead, trade pieces, not pawns. Every trade makes your lead bigger.</li><li>Before each move, find their best trick first. They only have tricks left.</li><li>Keep some time for this part. A won game still has to be played.</li></ol>
    ${says([`You had a winning position in ${had} of your analyzed games, and ${slips.length} of those weren’t wins${draws ? `: ${slips.length - draws} lost, ${draws} drawn` : ''}.`,
      calm > 1 && `In ${calm} of them no single move threw it away, so it slipped slowly or the clock decided.`].filter(Boolean))}
    ${spots.length ? `<h2>The moves that let them go</h2>${rows(spots.slice(0, LISTED).map(playedRow))}` : ''}`)
  solving(spots, escaped)
}

// ---- One opening ----

const RIGHT = 5 // a move that costs less than this is fine to play

async function opening({ name, color }) {
  const found = lessons.openings(store.games()).find(o => o.name === name && o.color === color)
  if (!found) return learn()
  const about = lessons.study(found), called = esc(lessons.title(name)), again = () => opening({ name, color })
  draw('learn', `<button class="back" data-do="learn">Learn</button><section class="lead thinking"><h1>Reading your ${many(found.all, 'game')}</h1><p>${called} as ${found.as}. The engine is checking the moves you repeat.</p><progress max="1" value="0"></progress></section>`)
  let here = true
  leave = () => (here = false)
  // Only moves the engine still dislikes after a close look get called wrong.
  const wrong = []
  try {
    for (const [i, move] of about.repeated.entries()) {
      const spot = await toSolve(move.visits[0])
      if (verdict(spot.moment) === 'wrong') wrong.push({ ...move, ...move.visits[0], spot, better: coach(spot.moment).best })
      if (here) $('progress').value = (i + 1) / about.repeated.length
    }
  } catch (error) { started = null; return here && learn(error.message) }
  if (!here) return

  const { turned, kind, branches, best, facts } = about, left = found.games.filter(g => !fresh(g)).length
  const hard = branches.filter(b => b.all >= lessons.FEW && b.rate < found.rate - 8).sort((a, b) => a.rate - b.rate)[0]
  const steps = [
    wrong[0] ? `Change one move. After ${lessons.written(wrong[0].path)}, play <b>${esc(wrong[0].better)}</b> instead of ${esc(wrong[0].san)}, which you’ve played ${many(wrong[0].visits.length, 'time')}.`
      : about.seen.length >= lessons.FEW && about.habitual > 2 && (about.early ? 'Keep the first moves you repeat, because they hold up. Your losses are already behind by move ten, so slow down as soon as a position is new to you.'
        : 'Keep your first moves. The ones you repeat hold up, so your points are further on in the game.'),
    kind && `Watch for this one: ${LESSONS[kind.lesson].title.toLowerCase()}. It turned ${kind.n} of your losses here. ${LESSONS[kind.lesson].habit}`,
    hard ? `Learn your plan after ${lessons.written(hard.path)}. That’s where you score lowest: ${hard.rate}% of ${hard.all} games.` : branches[0] && `Know your plan for what you meet most: ${lessons.written([...branches].sort((a, b) => b.visits.length - a.visits.length)[0].path)}.`,
  ].filter(Boolean)
  if (!steps.length) steps.push('There’s no clear pattern in these games yet. Learn one plan below, then play it a few more times.')
  // With few games to go on, plans you're likely to need fill the list.
  const known = new Set(branches.map(b => b.path.join(' ')))
  if (branches.length < 3) for (const { after: line } of plansAfter(about.root, color).filter(p => !known.has(p.after)).slice(0, 3 - branches.length)) branches.push({ pos: after(line.split(' ')), path: line.split(' '), visits: [], choices: [] })
  const spots = [...wrong, ...turned.slice(0, LISTED)]
  draw('learn', `<button class="back" data-do="learn">Learn</button>
    <section class="lead"><h1>${called}</h1><p>As ${found.as}: ${found.won} won, ${found.drew} drawn, ${found.lost} lost.</p><button class="main" data-play>Play through it</button></section>
    ${left ? `<p class="note">${left === found.all ? 'None of these games are analyzed so far. They' : `${found.all - left} of these ${found.all} games are analyzed so far. The rest`} go first when you analyze, and then this lesson knows more.</p><div class="working"></div>` : ''}
    <h2>How to get better at it</h2><ol class="todo">${steps.map(step => `<li>${step}</li>`).join('')}</ol>
    ${says(facts)}
    ${wrong.length ? `<h2>Moves to change</h2>${rows(wrong.map((w, i) => row('', `${esc(lessons.numbered(w.san, w.ply))}`, `${many(w.visits.length, 'time')}, better is ${esc(w.better)}`, 'Look', `data-spot="${i}"`)))}` : ''}
    ${branches.length ? `<h2>What they play, and your plan</h2>${rows(branches.map((b, i) => row('', esc(lessons.written(b.path)), b.visits.length ? many(b.visits.length, 'game') : 'Worth knowing', b.visits.length ? `${b.rate}%` : '', `data-branch="${i}"`)))}` : ''}
    ${turned.length ? `<h2>Where your losses turned</h2>${rows(turned.slice(0, LISTED).map((t, i) => playedRow(t, i + wrong.length)))}` : ''}
    <div class="ways">${spots.length > 1 ? `<button data-all>Practice ${many(Math.min(FIVE, spots.length), 'position')}</button>` : ''}${best ? `<button data-do="whole" data-id="${esc(best.id)}">See your best win</button>` : ''}</div>`)
  library.want = game => found.games.includes(game)
  working()
  solving(spots, again)
  $('[data-play]').onclick = () => rehearse(found, about.root, again)
  main.querySelectorAll('[data-branch]').forEach(b => (b.onclick = () => reply(found, branches[b.dataset.branch], again)))
}

// One reply you meet: what you've done there, what the engine thinks of it, and the plan.
async function reply(found, { pos, path, visits, rate, choices }, back) {
  const { color } = found, [usual] = choices, exact = planAt(pos, color), last = lastMove(path)
  const plan = exact || path.map((_, i) => planAt(after(path.slice(0, i)), color)).findLast(Boolean)
  draw('learn', `<button class="back">${esc(lessons.title(found.name))}</button>
    <div class="place"><b>${esc(lessons.written(path))}</b><span>${visits.length ? `${many(visits.length, 'game')}, ${rate}%` : ''}</span></div>
    <div class="slot"></div>
    ${plan ? `<h2>${esc(plan.name)}</h2><p>${esc(plan.idea)}</p>` : ''}
    <div class="line best walkable"></div>
    ${usual ? `<h2>What you’ve played</h2>
    <table><tbody>${choices.slice(0, 4).map(c => `<tr><th scope="row">${esc(c.san)}</th><td>${many(c.visits.length, 'time')}</td><td><b>${c.rate}%</b></td></tr>`).join('')}</tbody></table>
    <div class="verdict" aria-live="polite"><p class="fine">The engine is checking ${esc(usual.san)}…</p></div>` : ''}
    <button class="main" data-play>Play on from here</button>`)
  $('.back').onclick = back
  $('[data-play]').onclick = () => rehearse(found, path, () => reply(found, { pos, path, visits, rate, choices }, back))
  const board = new Board($('.slot'), { color })
  board.show(pos, { last })
  let here = true
  leave = () => (here = false)
  if (exact) model(board, pos, plan.moves.split(' '), 'A model line')
  if (!usual) return
  try {
    const { moment } = await toSolve(usual.visits[0])
    if (!here) return
    const told = coach(moment), how = verdict(moment)
    if (!exact) model(board, pos, told.more.best.steps.map(s => s.san.replace(/[+#]/, '')), 'The engine’s line')
    $('.verdict').innerHTML = how === 'playable' ? `<p class="hit">${esc(usual.san)} is playable.</p><p>${esc(told.best)} gives you more, so try it if you want a change.</p>` : how === 'good' ? `<p class="hit">${esc(usual.san)} is a good move here. Keep it.</p>${told.best !== usual.san ? `<p>The engine’s first choice is ${esc(told.best)}, by a hair.</p>` : ''}`
      : `<p class="miss">${esc(told.wrong)}</p><p>${esc(told.better)}</p>`
  } catch { started = null; if (here) $('.verdict').innerHTML = '<p class="fine">The engine couldn’t check this one. Open it again to retry.</p>' }
}

const after = path => path.reduce((pos, san) => play(pos, fromSan(pos, san)), parseFen(START))
const lastMove = path => path.length && fromSan(after(path.slice(0, -1)), path.at(-1))

// A line of moves you can tap through on the board above it.
function model(board, pos, sans, label) {
  const steps = [], card = $('.walkable')
  for (const san of sans) { const before = steps.at(-1)?.after || pos, move = fromSan(before, san); if (!move) break; steps.push({ move, san: toSan(before, move), before, after: play(before, move) }) }
  const told = spoken(steps, pos.turn)
  card.innerHTML = `<h3>${label}</h3><div class="walk">${told.map((s, i) => `<button data-step="${i}" class="${s.mine ? 'me' : ''}">${esc(s.san)}</button>`).join('')}</div><output>Tap the moves to see them.</output>`
  card.onclick = e => {
    const i = +(e.target.closest('[data-step]')?.dataset.step ?? NaN)
    if (Number.isNaN(i)) return
    const { san, note, mine, move } = told[i]
    card.querySelectorAll('button').forEach((b, n) => b.toggleAttribute('aria-current', n === i))
    card.querySelector('output').textContent = `${mine ? 'You play' : 'They play'} ${san}${note ? `: ${note}` : ''}.`
    board.show(told[i].after, { last: move, slide: true, trail: { moves: told.slice(0, i + 1).map(s => s.move), kind: 'good' } })
  }
}

// ---- Playing through an opening ----

const TEN = 20 // half-moves, so ten moves each

// They answer the way your opponents did. When none of your games got here, the engine answers.
function rehearse(found, from, back) {
  const { color } = found, games = found.games.map(g => g.line.split(' '))
  let path = [...from], alive = true, again = 0, last = lastMove(path)
  draw('learn', '<button class="back">Stop for now</button><div class="lesson"><div class="place"><b></b><span></span></div><div class="slot"></div><div class="words" aria-live="polite"></div></div>')
  leave = () => (alive = false)
  $('.back').onclick = back
  const words = $('.words'), here = () => games.filter(line => line.length > path.length && path.every((san, i) => line[i] === san))
  const board = new Board($('.slot'), { color, onMove: attempt })
  let pos = after(path)
  const step = move => { path.push(toSan(pos, move)); pos = play(pos, move); last = move }
  const failed = error => { started = null; if (alive) learn(error.message) }

  async function turn(note = '') {
    $('.place b').textContent = lessons.title(found.name)
    $('.place span').textContent = `Move ${pos.full}`
    if (path.length >= TEN || !legalMoves(pos).length) return finish(note)
    if (pos.turn === color) return ask(note)
    board.show(pos, { last })
    words.innerHTML = `${note}<p class="ask">They’re thinking…</p>`
    const known = here()
    try {
      const uci = known.length ? null : (await ahead(() => engine().look(toFen(pos), { nodes: 60000 })))[0].pv[0]
      await wait(700)
      if (!alive) return
      step(uci ? fromUci(pos, uci) : fromSan(pos, known[Math.floor(Math.random() * known.length)][path.length]))
      board.show(pos, { last, slide: true, trail: { moves: [last], kind: 'calm' } })
      turn(note)
    } catch (error) { failed(error) }
  }

  function ask(note) {
    const known = here(), plan = planAt(pos, color)
    board.show(pos, { last, movable: true })
    words.innerHTML = `${note}<p class="ask">Your move.${last ? ` They played <b>${esc(path.at(-1))}</b>.` : ''}</p>
      <p class="fine">${known.length ? `${known.length} of your games got here.` : 'None of your games got here, so this is new ground.'}</p>
      <div class="ways">${plan ? '<button data-plan>What’s the plan?</button>' : ''}<button data-tell>Show me</button></div>`
    if (plan) $('[data-plan]').onclick = e => e.target.replaceWith(Object.assign(document.createElement('p'), { className: 'idea', textContent: `${plan.name}. ${plan.idea}` }))
    $('[data-tell]').onclick = async () => {
      again++
      $('[data-tell]').disabled = true
      try { const [best] = await ahead(() => engine().look(toFen(pos), { nodes: 250000 })); if (alive) good(fromUci(pos, best.pv[0]), 'Play') } catch (error) { failed(error) }
    }
  }

  async function attempt(move) {
    words.innerHTML = '<p class="ask">Checking your move…</p>'
    try {
      const { drop, options } = await ahead(() => weigh(engine(), pos, move, 100000)), top = options[0].pv[0] === toUci(move)
      if (!alive) return
      if (drop < RIGHT) return good(move, top ? 'The engine’s first choice too:' : 'Good:')
      again++
      const told = coach(await ahead(() => study(engine(), pos, move)))
      if (alive) ask(`<p class="miss">Not ${esc(told.played)}. ${esc(told.wrong)}</p>`)
    } catch (error) { failed(error) }
  }

  function good(move, praise) {
    const known = here(), mine = known.filter(line => fromSan(pos, line[path.length]) && toUci(fromSan(pos, line[path.length])) === toUci(move)).length, san = toSan(pos, move)
    step(move)
    turn(`<p class="hit">${praise} ${esc(san)}.${mine ? ` You’ve played it here ${many(mine, 'time')} before.` : ''}</p>`)
  }

  async function finish(note) {
    board.show(pos, { last })
    words.innerHTML = `${note}<p class="ask">Adding it up…</p>`
    let chances
    try { const [look] = await ahead(() => engine().look(toFen(pos), { nodes: 100000 })); chances = look && Math.round(pos.turn === color ? chance(look) : 100 - chance(look)) } catch (error) { return failed(error) }
    if (!alive) return
    words.innerHTML = `<p class="ask">That’s the opening done.</p>
      <p>${chances === undefined ? '' : `You’d start the middlegame with ${chances} in 100. `}${again ? `${many(again, 'move')} needed another look.` : 'You didn’t need help once.'}</p>
      <p class="fine">Your opponents’ moves come from your own games, so the next time can go another way.</p>
      <button class="main" data-more>Play it again</button><div class="ways"><button data-end>Back to the lesson</button></div>`
    $('[data-more]').onclick = () => rehearse(found, from, back)
    $('[data-end]').onclick = back
  }

  turn()
}

// ---- You ----

const RECENT = 100 // analyzed games that say what you're like now

function you(note = '') {
  const all = store.games(), games = all.filter(g => g.review), lately = games.slice(0, RECENT), before = games.length >= RECENT * 1.5 ? games.slice(RECENT) : []
  const once = stats.habits(before), was = lesson => Math.round(((once.find(h => h.lesson === lesson)?.n || 0) / before.length) * RECENT)
  const habits = stats.habits(lately), top = habits.find(({ lesson, n }) => lesson !== 'quiet' && n > 1)
  const insights = stats.insights(all), samples = all.some(isSample), quick = lately.flatMap(g => g.review.moments).filter(m => m.seconds !== undefined), rushed = quick.filter(m => m.seconds <= 5).length
  draw('you', `
    <section class="lead">${top ? `<h1>Work on this first: ${LESSONS[top.lesson].title.toLowerCase()}</h1><p>${LESSONS[top.lesson].habit}</p>
        <button class="main" data-do="habit" data-lesson="${top.lesson}">Work on it</button>`
      : '<h1>Your habits show up here</h1><p>Review a few games and you’ll see which kind of mistake keeps coming back.</p>'}</section>
    ${note ? `<p class="note" role="status">${esc(note)}</p>` : ''}
    <div class="working"></div>
    <div class="numbers">
    ${insights.length ? `<h2>What your games say</h2><ul class="says">${insights.map(line => `<li>${esc(line)}</li>`).join('')}</ul>` : ''}
    ${habits.length ? `<h2>What costs you games</h2>
      <ul class="bars">${habits.slice(0, 6).map(({ lesson, n }) => `<li><span>${LESSONS[lesson].title}${before.length ? `<small>${was(lesson)} before that</small>` : ''}</span><b>${n}</b><i style="width:${(n / habits[0].n) * 100}%"></i></li>`).join('')}</ul>
      <p class="fine">Your costliest moves in ${lately.length < games.length ? `your latest ${lately.length} of ${games.length}` : many(lately.length, 'analyzed game')}${lately.length < games.length ? ' analyzed games' : ''}.${before.length ? ` “Before that” is your average for every ${RECENT} games in the ${before.length} before them.` : ''}</p>` : ''}
    ${whenItGoesWrong(lately, before)}
    ${quick.length > 2 ? `<p class="fact"><b>${rushed} of ${quick.length}</b> of those moves were played in 5 seconds or less.</p>` : ''}
    ${all.length > 9 ? record(all) : ''}
    ${games.length > 1 ? `<h2>Accuracy, oldest to newest</h2><div class="trend">${games.slice(0, 20).reverse().map(g => `<i style="height:${g.review.accuracy}%" title="${g.review.accuracy}"></i>`).join('')}</div><p class="fine">Latest: ${games[0].review.accuracy} out of 100.</p>` : ''}
    </div>
    <h2>Your app</h2>
    <div class="ways"><button data-do="add">Add games</button><button data-do="backup">Save a backup</button>
      <label class="button">Restore a backup<input type="file" id="restore-file" accept=".json,application/json" hidden></label>
      ${samples ? '<button data-do="unsample">Remove sample games</button>' : ''}</div>
    <p class="fine">Everything lives on this device. The backup holds your games, their analysis and your practice, so save one now and then. You can also analyze your games on a computer, save a backup there and restore it here. The engine is <a href="https://github.com/nmrugg/stockfish.js" target="_blank" rel="noopener noreferrer">Stockfish</a>, free software under the GPL.</p>`)
  working()
}

const isSample = game => game.white === 'Sample player' || game.black === 'Sample player'

// Costly moves by phase and by the clock, as "one in so many".
function whenItGoesWrong(games, before) {
  const pace = stats.pace(games), then = stats.pace(before), enough = key => pace[key]?.moves >= 60 && pace[key].bad >= 3
  const phases = ['opening', 'middlegame', 'endgame'].filter(enough), worst = Math.min(...phases.map(key => pace[key].every))
  if (phases.length < 2) return ''
  return `<h2>When it goes wrong</h2>
    <ul class="bars rates">${phases.map(key => `<li class="${pace[key].every === worst ? 'worst' : ''}"><span>${key[0].toUpperCase() + key.slice(1)}${then[key]?.bad >= 3 ? `<small>1 in ${then[key].every} before that</small>` : ''}</span><b>1 in ${pace[key].every} moves</b><i style="width:${(worst / pace[key].every) * 100}%"></i></li>`).join('')}</ul>
    ${enough('short') && enough('enough') ? `<p class="fact">With under a tenth of your time left, <b>1 in ${pace.short.every}</b> of your moves is costly. Before that it’s 1 in ${pace.enough.every}.</p>` : ''}`
}

const NAMED = { bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rapid', daily: 'Daily', classical: 'Classical', correspondence: 'Correspondence' }

// Results over your whole history. These need no engine.
function record(games) {
  const row = ({ name, won, drew, lost, rate, link }, extra = '') => `<tr><th scope="row">${link ? `<button class="link" ${link}>${esc(name)}</button>` : esc(name)}${extra}</th><td>${won}</td><td>${drew}</td><td>${lost}</td><td><b>${rate}%</b></td></tr>`
  const table = (title, rows) => (rows.length ? `<h2>${title}</h2><table><thead><tr><th></th><th>Won</th><th>Drew</th><th>Lost</th><th>Score</th></tr></thead><tbody>${rows.join('')}</tbody></table>` : '')
  const openings = color => stats.groups(games.filter(g => g.color === color), stats.family, 3).slice(0, 5).map(g => {
    const footing = g.games.filter(x => x.review).length > 2 ? stats.footing(g.games) : null
    return row({ ...g, name: lessons.title(g.name), link: g.all >= lessons.FEW && `data-do="opening" data-name="${esc(g.name)}" data-color="${color}"` }, footing === null ? '' : `<small>${footing} in 100 after ten moves</small>`)
  })
  return `${table(`All ${games.length} games`, [...stats.groups(games, g => side(g.color)), ...stats.groups(games, g => NAMED[g.speed], 3)].map(g => row(g)))}
    ${table('Your openings as White', openings('w'))}${table('Your openings as Black', openings('b'))}`
}

async function saveBackup() {
  const file = new File([store.backup()], `chess-coach-${store.today()}.json`, { type: 'application/json' })
  if (navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file] }).catch(() => {})
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name })
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

// ---- Wiring ----

const actions = {
  games: () => showGames(),
  all: () => showGames('', true),
  learn: () => learn(),
  practice: () => practice(),
  opening: chosen => opening(chosen),
  habit: ({ lesson }) => habit(lesson),
  escaped: () => escaped(),
  you: () => you(),
  add: () => addGames(),
  paste: () => pasteGame(),
  sample: trySamples,
  refresh: () => bringIn({ ...data.names }),
  open: ({ id }) => open(id),
  again: ({ id }) => walk(data.games[id]),
  whole: ({ id }) => wholeGame(data.games[id]),
  analyze: analyzeAll,
  stop: () => { stop(); data.auto = false; store.save(); working() },
  halt: () => { if (bringing) bringing.stopped = true },
  backup: saveBackup,
  unsample: () => { store.remove(store.games().filter(isSample).map(g => g.id)); you('Sample games removed.') },
  copy: async ({ id }, button) => {
    try { await navigator.clipboard.writeText(forClaude(data.games[id])); button.textContent = 'Copied, now paste it to Claude' }
    catch { button.textContent = 'Copying isn’t allowed here' }
  },
}

document.addEventListener('click', e => {
  const button = e.target.closest('button[data-do]')
  if (button) actions[button.dataset.do]?.(button.dataset, button)
})
document.addEventListener('submit', e => {
  e.preventDefault()
  const form = e.target
  if (form.dataset.do === 'fetch') { const typed = new FormData(form); bringIn({ [typed.get('site')]: typed.get('player').trim().replace(/^@/, '') }) }
  if (form.dataset.do === 'read') readPaste(form.querySelector('textarea').value)
})
document.addEventListener('change', async e => {
  const [file] = e.target.files || []
  if (!file) return
  const text = await file.text()
  if (e.target.id === 'pgn-file') return readPaste(text)
  try { you(await store.restore(text) ? 'Your backup is back.' : 'There wasn’t room to keep that backup.'); reword() }
  catch { you('That file isn’t a Chess Coach backup.') }
})

if (location.protocol === 'https:') navigator.serviceWorker?.register('sw.js').catch(() => {})
navigator.storage?.persist?.().catch(() => {})
await store.load()
showGames()
reword()
if (Object.values(data.history).some(site => !site.whole)) bringIn({ ...data.names })
if (data.auto && left().length) analyzeAll()
