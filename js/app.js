// The screens. Each one draws itself into <main>; every button names the action it runs.
import { parseFen, play, fromUci, toUci } from './chess.js'
import { unpack } from './pgn.js'
import { Engine } from './engine.js'
import { LESSONS } from './explain.js'
import { review, study, complete, coach, positions } from './review.js'
import { history, nothing, pasted, outcome } from './games.js'
import { library, analyze, stop, first as ahead, left, fresh } from './library.js'
import * as stats from './stats.js'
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
  const pace = library.done > 2 ? library.seconds / library.done : 0, time = pace && spell(pace * rest)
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
  if ($('.working')) showGames([fresh ? `${many(fresh, 'new game')} added.` : failed ? '' : 'No new games since last time.', failed].filter(Boolean).join(' '))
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

function walk(game, i = 0, own = 0) {
  const { moments } = game.review, past = i ? '' : stats.context(game, store.games())
  if (i === moments.length) return summary(game, own)
  const moment = moments[i]
  draw('games', `<button class="back" data-do="games">Games</button><div class="lesson"></div>`)
  lesson($('.lesson'), {
    game, moment, id: `${game.id}#${moment.ply}`,
    label: `Moment ${i + 1} of ${moments.length}`, past,
    next: i + 1 < moments.length ? 'Next moment' : 'Finish',
    done: right => walk(game, i + 1, own + right),
  })
}

function summary(game, own) {
  const { moments, accuracy } = game.review
  const worst = moments.reduce((a, b) => (b.drop > a.drop ? b : a))
  draw('games', `<button class="back" data-do="games">Games</button>
    <section class="lead"><h1>You found ${own} of ${moments.length} on your own</h1>
      <p>Your accuracy against ${versus(game)} was ${accuracy} out of 100.</p></section>
    <section class="habit"><h2>Take this into your next game</h2><p>${LESSONS[worst.lesson].habit}</p></section>
    <p>These positions come back in Practice, starting ${own === moments.length ? 'in three days' : 'tomorrow'}.</p>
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
async function lesson(el, { game, moment, id, label, past, next, done }) {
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
    const { title, habit } = LESSONS[told.lesson]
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
      <section class="habit"><h2>What to look for</h2><p>${esc(more.look)}</p><p class="fine"><b>${title}.</b> ${habit} ${esc(stats.repeats(told.lesson, store.games()))}</p></section>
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

function practice(count = 0) {
  const queue = store.due(), all = store.cards()
  if (!queue.length) {
    const next = all.map(({ card }) => card.due).sort()[0]
    return draw('practice', `<section class="lead"><h1>${count ? `Done, ${many(count, 'position')} practiced` : all.length ? 'Nothing to practice today' : 'Practice your own mistakes'}</h1>
      <p>${next ? `The next one comes back ${day(next + 'T12:00')}. Positions return just before you’d forget them.` : 'Review a game first. The moves you got wrong come back here until you know them.'}</p>
      <button class="main" data-do="games">Go to my games</button></section>`)
  }
  drill(queue, () => practice(count + 1))
}

function drill([{ id, game, moment }, ...rest], then) {
  draw('practice', '<button class="back" data-do="games">Stop for now</button><div class="lesson"></div>')
  lesson($('.lesson'), { game, moment, id, label: `${many(rest.length + 1, 'position')} left`, next: rest.length ? 'Next position' : 'Finish', done: () => then(rest) })
}

// Five positions from your own games on the mistake you make most, newest first.
const FIVE = 5
const material = lesson => store.games().flatMap(game => (game.review?.moments || []).filter(m => m.lesson === lesson && !data.cards[`${game.id}#${m.ply}`]).map(moment => ({ id: `${game.id}#${moment.ply}`, game, moment })))
function focus(lesson) {
  const next = rest => (rest.length ? drill(rest, next) : you('Done. These come back in Practice until you know them.'))
  next(material(lesson).slice(0, FIVE))
}

// ---- You ----

const RECENT = 100 // analyzed games that say what you're like now

function you(note = '') {
  const all = store.games(), games = all.filter(g => g.review), lately = games.slice(0, RECENT), before = games.length >= RECENT * 1.5 ? games.slice(RECENT) : []
  const once = stats.habits(before), was = lesson => Math.round(((once.find(h => h.lesson === lesson)?.n || 0) / before.length) * RECENT)
  const habits = stats.habits(lately), top = habits.find(({ lesson, n }) => lesson !== 'quiet' && n > 1), ready = top ? material(top.lesson).length : 0
  const insights = stats.insights(all), samples = all.some(isSample), quick = lately.flatMap(g => g.review.moments).filter(m => m.seconds !== undefined), rushed = quick.filter(m => m.seconds <= 5).length
  draw('you', `
    <section class="lead">${top ? `<h1>Work on this first: ${LESSONS[top.lesson].title.toLowerCase()}</h1><p>${LESSONS[top.lesson].habit}</p>
        ${ready ? `<button class="main" data-do="focus" data-lesson="${top.lesson}">Practice ${many(Math.min(FIVE, ready), 'position')} from your games</button>` : ''}`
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
  const row = ({ name, won, drew, lost, rate }, extra = '') => `<tr><th scope="row">${esc(name)}${extra}</th><td>${won}</td><td>${drew}</td><td>${lost}</td><td><b>${rate}%</b></td></tr>`
  const table = (title, rows) => (rows.length ? `<h2>${title}</h2><table><thead><tr><th></th><th>Won</th><th>Drew</th><th>Lost</th><th>Score</th></tr></thead><tbody>${rows.join('')}</tbody></table>` : '')
  const openings = color => stats.groups(games.filter(g => g.color === color), stats.family, 3).slice(0, 5).map(g => {
    const footing = g.games.filter(x => x.review).length > 2 ? stats.footing(g.games) : null
    return row(g, footing === null ? '' : `<small>${footing} in 100 after ten moves</small>`)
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
  practice: () => practice(),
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
  focus: ({ lesson }) => focus(lesson),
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
  try { you(await store.restore(text) ? 'Your backup is back.' : 'There wasn’t room to keep that backup.') }
  catch { you('That file isn’t a Chess Coach backup.') }
})

if (location.protocol === 'https:') navigator.serviceWorker?.register('sw.js').catch(() => {})
navigator.storage?.persist?.().catch(() => {})
await store.load()
showGames()
if (Object.values(data.history).some(site => !site.whole)) bringIn({ ...data.names })
if (data.auto && left().length) analyzeAll()
