// The screens. Each one draws itself into <main>; every button names the action it runs.
import { parseFen, play, fromUci, toUci } from './chess.js'
import { parsePgn } from './pgn.js'
import { Engine } from './engine.js'
import { follow, LESSONS } from './explain.js'
import { review, study, positions } from './review.js'
import { fetchGames, pasted, outcome } from './games.js'
import { SAMPLES } from './samples.js'
import { Board, picture } from './board.js'
import * as store from './store.js'

const { data } = store
const main = document.querySelector('main')
const $ = selector => main.querySelector(selector)
const esc = text => String(text ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt()};`)
const many = (n, one, more = one + 's') => `${n} ${n === 1 ? one : more}`
const day = at => new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
const side = color => (color === 'w' ? 'White' : 'Black')
const wait = ms => new Promise(done => setTimeout(done, ms))

let started
const engine = () => (started ??= Engine.start())
let busy = null // the bulk check, while it runs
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

const SHOWN = 12

function showGames(note = '', all = false) {
  const games = store.games()
  if (!games.length) return welcome(note)
  const open = games.filter(g => !g.review), slow = open.filter(g => g.speed !== 'bullet')
  const next = slow.find(g => outcome(g) === 'lost') || slow[0] || open[0]
  const waiting = store.due().length
  draw('games', `
    <section class="lead${next ? ' pictured' : ''}">
      ${next ? `${picture(positions(parsePgn(next.pgn)).at(-1), next.color)}<h1>${outcome(next) === 'lost' ? 'Learn from this loss' : 'Your next game to review'}</h1>
        <p>Against ${versus(next)}. Replay the moments that cost you most.</p>
        <button class="main" data-do="open" data-id="${esc(next.id)}">Start the review</button>`
      : waiting ? `<h1>${many(waiting, 'position')} to practice</h1><p>All your games are reviewed. These are moves you got wrong before.</p><button class="main" data-do="practice">Practice now</button>`
      : `<h1>All caught up</h1><p>Go play a game, then bring it in here.</p>`}
    </section>
    ${note ? `<p class="note" role="status">${esc(note)}</p>` : ''}
    <div class="row head"><h2>Your games</h2>
      ${store.names().length ? '<button data-do="refresh">Get new games</button>' : '<button data-do="add">Add games</button>'}</div>
    <ul class="games">${games.slice(0, all ? Infinity : SHOWN).map(gameRow).join('')}</ul>
    ${!all && games.length > SHOWN ? `<button data-do="all">Show all ${games.length}</button>` : ''}`)
}

function gameRow(game) {
  const how = outcome(game), found = game.review?.moments.length
  return `<li><button data-do="open" data-id="${esc(game.id)}">
    <span class="how ${how}">${{ won: 'Won', lost: 'Lost', drew: 'Draw' }[how] || 'Open'}</span>
    <span class="who"><b>${versus(game)}</b><span>${[day(game.at), game.speed, game.opening].filter(Boolean).map(esc).join(' · ')}</span></span>
    <span class="state${game.review ? '' : ' new'}">${game.review ? (found ? many(found, 'moment') : 'Clean') : 'Review'}</span></button></li>`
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

async function bringIn(names) {
  const button = $('.name .main') || $('[data-do=refresh]')
  if (button) Object.assign(button, { disabled: true, textContent: 'Getting your games…' })
  const tried = await Promise.allSettled(Object.entries(names).filter(([, name]) => name).map(([site, name]) => fetchGames(site, name)))
  const found = tried.flatMap(({ value }) => value || []), failed = tried.find(({ reason }) => reason)?.reason.message
  if (!found.length) return names === data.names ? showGames(failed) : store.games().length ? addGames(failed, names) : welcome(failed, names)
  Object.assign(data.names, names)
  const fresh = store.add(found)
  showGames([fresh ? `${many(fresh, 'new game')} added.` : 'No new games since last time.', failed].filter(Boolean).join(' '))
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
  if (!game.review) {
    draw('games', `<section class="lead thinking"><h1>Looking through your game</h1>
      <p>Against ${versus(game)}. The engine is checking every move on this device.</p>
      <progress max="1" value="0"></progress><button data-do="games">Not now</button></section>`)
    let here = true
    leave = () => (here = false)
    try {
      const found = await review(parsePgn(game.pgn), game.color, engine(), part => { const bar = here && $('progress'); if (bar) bar.value = part })
      store.keepReview(game, found)
    } catch (error) {
      started = null
      if (here) showGames(error.message)
      return
    }
    if (!here) return
  }
  game.review.moments.length ? walk(game) : wholeGame(game)
}

function walk(game, i = 0, own = 0) {
  const { moments } = game.review
  if (i === moments.length) return summary(game, own)
  const moment = moments[i]
  draw('games', `<button class="back" data-do="games">Games</button><div class="lesson"></div>`)
  lesson($('.lesson'), {
    game, moment, id: `${game.id}#${moment.ply}`,
    label: `Moment ${i + 1} of ${moments.length}`,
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

${game.pgn}

${game.review.moments.map((m, i) => `${i + 1}. Position: ${m.fen}\nI played ${m.played}. Better was ${m.best}.\nBetter line: ${m.line.best}\nWhat I ran into: ${m.line.reply || 'n/a'}`).join('\n\n')}`
}

// One position to solve. Used by a review and by practice.
function lesson(el, { game, moment, id, label, next, done }) {
  const before = parseFen(moment.fen), color = before.turn
  const played = fromUci(before, moment.uci), best = fromUci(before, moment.good[0] || moment.pv.best[0])
  let first = true, hinted = false, alive = true
  const reached = positions(parsePgn(game.pgn)).at(moment.ply - 1), came = moment.ply ? parsePgn(game.pgn).moves[moment.ply - 1] : null
  const last = came && fromUci(reached, came.uci)
  leave = () => (alive = false)

  el.innerHTML = `<div class="place"><b>${esc(label)}</b><span>Move ${before.full}, you’re ${side(color)}</span></div><div class="slot"></div><div class="words" aria-live="polite"></div>`
  const words = el.querySelector('.words')
  const board = new Board(el.querySelector('.slot'), { color, onMove: attempt })
  const ask = (note = '') => {
    board.show(before, { last, movable: true })
    words.innerHTML = `<p class="ask">You played <b>${esc(moment.played)}</b> here. Find something better.</p>${note}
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
    if (uci === moment.uci) return again(`That’s the move you played. ${esc(moment.wrong)}`)
    if (moment.good.includes(uci)) return answer(move, uci === moment.good[0] ? 'Yes, that’s it.' : 'Yes, that works too.')
    words.innerHTML = '<p class="ask">Checking your move…</p>'
    try {
      const tried = await study(engine(), before, move)
      if (!alive) return
      if (tried.drop < 5) return answer(move, 'Yes, that works too.')
      again(esc(tried.wrong))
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
    const after = play(before, move)
    board.show(after, { last: move, trail: { moves: [move], kind: 'good' } })
    const { title, habit } = LESSONS[moment.lesson]
    words.innerHTML = `
      ${praise ? `<p class="hit">${praise}</p>` : ''}
      <p><b>What went wrong.</b> ${esc(moment.wrong)}</p>
      <p><b>Better.</b> ${esc(moment.better)}</p>
      ${moment.seconds !== undefined && moment.seconds <= 10 ? `<p>You spent ${moment.seconds ? many(moment.seconds, 'second') : 'under a second'} on ${esc(moment.played)}.</p>` : ''}
      <div class="ways">${moment.pv.reply.length ? '<button data-line="reply">My line</button>' : ''}<button data-line="best">Better line</button></div>
      <section class="habit"><h2>${title}</h2><p>${habit}</p></section>
      <button class="main">${next}</button>`
    words.querySelector('.main').onclick = () => done(right ? 1 : 0)
    words.querySelectorAll('[data-line]').forEach(b => (b.onclick = () => playOut(b.dataset.line)))
  }

  let run = 0
  async function playOut(which) {
    const mine = ++run
    const steps = which === 'best' ? follow(before, moment.pv.best) : [{ move: played, after: play(before, played) }, ...follow(play(before, played), moment.pv.reply)]
    board.show(before, { arrows: [{ ...(which === 'best' ? steps[0].move : played), kind: which === 'best' ? 'good' : 'bad' }] })
    el.scrollIntoView({ block: 'start', behavior: 'smooth' })
    for (const [i, { move, after }] of steps.entries()) {
      await wait(1100)
      if (!alive || mine !== run) return
      board.show(after, { last: move, slide: true, trail: { moves: steps.slice(0, i + 1).map(s => s.move), kind: which === 'best' ? 'good' : 'bad' } })
    }
  }

  ask()
}

function wholeGame(game) {
  const pgn = parsePgn(game.pgn), all = positions(pgn), { review: r } = game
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
    $('output').innerHTML = at ? `<b>${pgn.moves[at - 1].san}</b> ${{ blunder: 'Big mistake', mistake: 'Mistake', slip: 'Small slip' }[mark] || ''}${moment ? `<span>${esc(moment.better)}</span>` : ''}` : 'The start'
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
  const { id, game, moment } = queue[0]
  draw('practice', '<button class="back" data-do="games">Stop for now</button><div class="lesson"></div>')
  lesson($('.lesson'), { game, moment, id, label: `${many(queue.length, 'position')} left`, next: queue.length > 1 ? 'Next position' : 'Finish', done: () => practice(count + 1) })
}

// ---- You ----

function you(note = '') {
  const games = store.reviewed(), moments = games.flatMap(g => g.review.moments)
  const left = store.games().length - games.length
  const counts = Object.keys(LESSONS).map(lesson => [lesson, moments.filter(m => m.lesson === lesson).length]).filter(([, n]) => n).sort((a, b) => b[1] - a[1])
  const top = counts.find(([lesson, n]) => lesson !== 'quiet' && n > 1)
  const timed = moments.filter(m => m.seconds !== undefined), rushed = timed.filter(m => m.seconds <= 5).length
  const phases = ['opening', 'middlegame', 'endgame'].map(p => [p, moments.filter(m => m.phase === p).length])
  const samples = store.games().some(isSample)
  draw('you', `
    <section class="lead">${top ? `<h1>Work on this first: ${LESSONS[top[0]].title.toLowerCase()}</h1><p>${LESSONS[top[0]].habit}</p>`
      : '<h1>Your habits show up here</h1><p>Review a few games and you’ll see which kind of mistake keeps coming back.</p>'}</section>
    ${counts.length ? `<h2>What costs you games</h2>
      <ul class="bars">${counts.map(([lesson, n]) => `<li><span>${LESSONS[lesson].title}</span><b>${n}</b><i style="width:${(n / counts[0][1]) * 100}%"></i></li>`).join('')}</ul>
      <p>From ${many(moments.length, 'moment')} in ${many(games.length, 'reviewed game')}: ${phases.filter(([, n]) => n).map(([p, n]) => `${n} in the ${p}`).join(', ')}.</p>
      ${timed.length > 2 ? `<p class="fact"><b>${rushed} of ${timed.length}</b> were played in 5 seconds or less.</p>` : ''}
      ${games.length > 1 ? `<h2>Accuracy, oldest to newest</h2><div class="trend">${games.slice(0, 20).reverse().map(g => `<i style="height:${g.review.accuracy}%" title="${g.review.accuracy}"></i>`).join('')}</div><p class="fine">Latest: ${games[0].review.accuracy} out of 100.</p>` : ''}`
    : ''}
    ${note ? `<p class="note" role="status">${esc(note)}</p>` : ''}
    ${left ? `<div class="bulk"></div>` : ''}
    <h2>Your app</h2>
    <div class="ways"><button data-do="add">Add games</button><button data-do="backup">Back up</button>
      <label class="button">Restore a backup<input type="file" id="restore-file" accept=".json,application/json" hidden></label>
      ${samples ? '<button data-do="unsample">Remove sample games</button>' : ''}</div>
    <p class="fine">Everything lives on this device, so back up now and then. The engine is <a href="https://github.com/nmrugg/stockfish.js" target="_blank" rel="noopener noreferrer">Stockfish</a>, free software under the GPL.</p>`)
  if (left) drawBulk(left)
}

const isSample = game => game.white === 'Sample player' || game.black === 'Sample player'

function drawBulk(left = store.games().filter(g => !g.review).length) {
  const el = $('.bulk')
  if (!el) return
  el.innerHTML = busy
    ? `<p>Checking your games, ${many(left, 'game')} to go. Keep the app open.</p><progress max="1" value="${busy.part}"></progress><button data-do="stop">Stop</button>`
    : left ? `<p>${many(left, 'game')} not checked yet. More games make this picture truer.</p><button class="main" data-do="bulk">Check ${left === 1 ? 'it' : 'them'} now</button>` : ''
}

async function checkAll() {
  busy = { part: 0 }
  drawBulk()
  for (const game of store.games().filter(g => !g.review)) {
    if (!busy) break
    try {
      const found = await review(parsePgn(game.pgn), game.color, engine(), part => { if (busy) busy.part = part; const bar = $('.bulk progress'); if (bar) bar.value = part })
      if (!game.review && data.games[game.id]) store.keepReview(game, found)
    } catch (error) { started = busy = null; return $('.bulk') && you(error.message) }
    drawBulk()
  }
  busy = null
  if ($('.bulk')) you()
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
  refresh: () => bringIn(data.names),
  open: ({ id }) => open(id),
  again: ({ id }) => walk(data.games[id]),
  whole: ({ id }) => wholeGame(data.games[id]),
  bulk: checkAll,
  stop: () => { busy = null; you() },
  backup: saveBackup,
  unsample: () => { store.games().filter(isSample).forEach(g => store.remove(g.id)); you('Sample games removed.') },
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
  if (form.dataset.do === 'fetch') bringIn({ [form.site.value]: form.player.value.trim().replace(/^@/, '') })
  if (form.dataset.do === 'read') readPaste(form.querySelector('textarea').value)
})
document.addEventListener('change', async e => {
  const [file] = e.target.files || []
  if (!file) return
  const text = await file.text()
  if (e.target.id === 'pgn-file') return readPaste(text)
  try { you(store.restore(text) ? 'Your backup is back.' : 'There wasn’t room to keep that backup.') }
  catch { you('That file isn’t a Chess Coach backup.') }
})

if (location.protocol === 'https:') navigator.serviceWorker?.register('sw.js').catch(() => {})
navigator.storage?.persist?.().catch(() => {})
showGames()
