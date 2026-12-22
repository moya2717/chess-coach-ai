// Turns the engine's lines into what a coach would say about one move: what went
// wrong, what was better, what separates the two lines, and what to look for.
// Every claim is read off the board. When no reason stands out, it says so.
import { name, play, toSan, fromUci, attackers, reach, colorOf, other, legalMoves, inCheck, kingSquare, rank, file, pass } from './chess.js'
import { follow, written, settle, net, points, pending, spoils, trade, haul, reverse, standing, recapture, takeBack, motif, caption, word, worth, list } from './lines.js'
import { phase, own, height } from './position.js'
import { reasons } from './reasons.js'
import { chance } from './engine.js'

// before: the position you faced. move: what you played. best: the engine's line
// instead. reply: its line for them after your move. threat: its line for them if
// you had skipped your turn. sting and point: what their answer and the better move
// threaten next. options: other moves the engine liked.
export function explain({ before, move, best, reply, threat, sting, point, back, options = [] }) {
  const me = before.turn, them = other(me), after = play(before, move), san = toSan(before, move)
  const whole = { best: follow(before, best.pv), mine: [{ move, san, before, after }, ...follow(after, reply?.pv || [])] }
  const good = best.mate > 0 ? whole.best : credible(settle(whole.best), best, me)
  const bad = reply?.mate > 0 ? whole.mine : !reply ? settle(whole.mine) : [whole.mine[0], ...credible(settle(whole.mine).slice(1), reply, them, whole.mine[0])]
  const [idea] = good, answer = bad[1]
  // The board says what changes hands. It only counts when the score agrees with it.
  const won = backed(good, best, me) ? net(good, me) : Math.min(0, net(good, me)), given = -net(bad, me), lost = !reply || backed(bad.slice(1), given > 0 ? reply : { cp: -reply.cp }, given > 0 ? them : me) ? given : 0
  const trap = back && answer && { san: toSan(answer.after, fromUci(answer.after, back.uci)), ...strike(play(answer.after, fromUci(answer.after, back.uci)), back) }
  const danger = looming(before, threat), coming = !danger && brewing(before, won >= 1 ? -100 * points([{ after: before }], me) : -best.cp, best, threat), theirs = answer && !(answer.move.captured && recapture(answer.after, answer.move.to)) && looming(answer.after, sting), ours = looming(idea.after, point)
  const slack = best.mate || !reply || reply.mate ? 9 : Math.min(9, (best.cp + reply.cp) / 100)
  const story = { trap: trap?.text && trap, theirs, ours, slack, before, move, san, after, me, them, best, reply, good, bad, idea, answer, won, lost, given, danger }
  const told = matePart(story) || materialPart(story) || quietPart(story, whole)
  // A reason you can only see further on needs a line that gets there.
  const shown = { good: good.length < told.far ? whole.best.slice(0, told.far) : good, bad: bad.length < told.far ? whole.mine.slice(0, told.far) : bad }
  return {
    lesson: told.lesson, wrong: told.wrong, better: told.better, played: san, best: idea.san,
    line: { best: written(shown.good), reply: written(shown.bad.slice(1)) },
    more: {
      first: danger ? `They were threatening ${danger.text}.` : inCheck(before) ? 'You were in check, so only moves that deal with it count.'
        : coming ? `They had ${coming} coming, and a free move for it would have helped them a lot.`
        : threat ? `They weren’t threatening to win anything, so you had ${won >= 1 || best.mate > 0 ? 'time to attack' : 'a free move to improve your position'}.` : '',
      mine: { chance: Math.round(100 - chance(reply || { cp: 0 })), steps: spoken(shown.bad, me), end: ending(shown.bad, reply?.mate > 0, me, them) },
      best: { chance: Math.round(chance(best)), steps: spoken(shown.good, me), end: ending(shown.good, best.mate > 0, me, me) },
      gap: told.gap,
      look: told.look,
      also: options.filter(o => o.san !== idea.san && o.san !== san).map(o => o.san),
    },
  }
}

// ---- Checkmates ----

const room = (pos, color) => legalMoves(pos.turn === color ? pos : pass(pos)).filter(m => m.from === kingSquare(pos, color) && !m.castle).length
const inMoves = n => (n === 1 ? 'one move' : `${n} moves`)

function matePart(story) {
  const { before, san, after, me, them, best, reply, good, idea, answer, danger } = story
  if (reply?.mate > 0 && reply.mate < 6 && !(best.mate < 0)) {
    const squares = room(after, me)
    return {
      lesson: 'mated',
      wrong: reply.mate === 1 ? `${san} allows ${answer.san}, and that’s checkmate.`
        : `${san} lets them force checkmate in ${inMoves(reply.mate)}, starting with ${answer.san}.`,
      better: `${idea.san} ${good.length > 1 || best.mate > 0 ? 'stops that' : 'was the way to stop it'}${purpose({ ...story, danger: null })}.`,
      gap: `Your move ends in checkmate by force. ${idea.san} doesn’t.`,
      look: `${danger?.mate ? 'The mate was already threatened before your move, so stopping it came first. ' : ''}After ${san} your king has ${squares ? `only ${many(squares, 'square')}` : 'no square'} to go to. When a king is that short of squares, count every check they have.`,
    }
  }
  if (!legalMoves(after).length && !inCheck(after)) return {
    lesson: 'stalemate',
    wrong: `${san} is stalemate. They have no legal move and aren’t in check, so the game is a draw.`,
    better: `${idea.san} keeps the win${purpose(story)}.`,
    gap: `After ${san} it’s a draw on the spot. After ${idea.san} you’re still winning.`,
    look: 'A king with no moves left, and nothing else of theirs that can move. Leave it a square until you can give check.',
  }
  if (best.mate > 0 && best.mate < 6 && !(reply?.mate < 0)) {
    const checks = legalMoves(before).filter(m => inCheck(play(before, m))).length, squares = room(before, them)
    return {
      lesson: 'missedMate',
      wrong: best.mate === 1 ? 'You had checkmate in one move here.' : `You had a forced checkmate in ${best.mate} moves here.`,
      better: best.mate === 1 ? `${idea.san} ends the game.` : `It starts with ${idea.san}: ${written(good)}.`,
      gap: `${idea.san} ends the game by force. After ${san} they can still play on.`,
      look: `Their king had ${squares ? `only ${many(squares, 'square')}` : 'no square'} to go to, and you had ${many(checks, 'check')} to try. That’s the moment to work through every check.`,
    }
  }
}

const many = (n, thing) => `${n} ${thing}${n === 1 ? '' : 's'}`

// The first moves of a line. The rest is there when you compare the two.
const opening = steps => written(steps.slice(0, 5)) + (steps.length > 5 ? ' and so on' : '')

// ---- Pieces won and lost ----

function materialPart(story) {
  const { before, me, move, san, good, bad, idea, answer, won, lost, danger } = story
  if (won + lost < 1) return
  const cost = trade(bad, me), prize = trade(good, me)
  const gap = apart(story, cost, prize)

  if (answer && lost >= 1 && lost >= won) {
    const how = motif(bad.slice(1)), late = !how && !story.trap && !story.theirs && later(bad.slice(1), cost)
    const seen = danger && (danger.move === plain(answer.san) || (answer.move.captured && danger.to === answer.move.to))
    const lesson = seen ? 'tactic' : how?.kind === 'capture' ? HUNG[left(story, how)] : HURT[(how || late)?.kind] || (story.trap ? 'guards' : inCheck(answer.after) ? 'checked' : 'reply')
    return { lesson, wrong: blow(story, how, cost, late), better: instead(story, prize, how || late), gap,
      look: how?.kind === 'capture' ? spotted(story, how) : sign(how || late, late ? late.step : answer, true, story) }
  }
  if (won < 1) return
  const how = motif(good), late = !how && later(good, reverse(prize)), free = how?.kind === 'capture'
  const lesson = free ? 'greedy' : (how || late)?.kind === 'fork' ? 'missedFork' : inCheck(idea.after) ? 'missedCheck' : idea.move.captured ? 'missedTactic' : 'missedThreat'
  const wins = haul(reverse(prize))
  if (move.captured && idea.move.to === move.to) return { lesson: 'quiet', gap, look: 'Two ways to take on one square. Picture the board after each one, and what they take back with.',
    wrong: `Taking on ${name(move.to)} was right, but with the wrong piece.`, better: `${idea.san} wins ${wins}.` }
  if (free) {
    const target = `their ${word(how.piece)} on ${name(how.prize)}`, taker = `Your ${word(how.by)} on ${name(idea.move.from)}`
    return { lesson, gap,
      wrong: how.how === 'free' ? `You could have taken ${target} for free. Nothing was guarding it.`
        : how.how === 'pinnedGuard' ? `You could have taken ${target} for free. It looks guarded, but the guard can’t legally take back.`
        : how.how === 'cheaper' ? `You could have taken ${target} with your ${word(how.by)}. Even if they take back, you win ${wins}.`
        : `You could have taken ${target}. ${how.crowd > how.guards ? `You attack it ${times(how.crowd)} and they guard it ${times(how.guards)}` : 'It has a guard, but taking back costs them more'}.`,
      better: `${idea.san} wins ${wins}.`,
      look: how.how === 'free' ? `${taker} was already looking at ${name(how.prize)}. When a piece of yours points at one of theirs, ask who guards it.`
        : how.how === 'cheaper' ? `${taker} is worth less than the ${word(how.piece)} it attacks. Then it doesn’t matter whether they can take back.`
        : how.how === 'outnumbered' && how.crowd > how.guards ? `Count both sides on ${name(how.prize)}: ${how.crowd} of yours against ${how.guards} of theirs. One more than they have is enough.`
        : how.how === 'outnumbered' ? `The guard on ${name(how.prize)}. Ask what they lose if it takes back.`
        : `The piece guarding ${name(how.prize)}. It couldn’t move, so it wasn’t guarding anything.` }
  }
  return { lesson, gap, look: sign(how || late, late ? late.step : idea, false, story),
    wrong: how?.kind === 'fork' ? `There was a fork here: one move hits ${hitList(idea.after, how.hits, 'their')} at once.` : `You missed ${idea.san}, which wins ${wins}.`,
    better: how ? `${blowText(how, idea, 'their')} You win ${wins}.` : late ? `It starts with ${idea.san}. ${late.when}, ${blowText(late, late.step, 'their')}` : chain(good, me, idea) }
}

const plain = san => san.replace(/[+#]/, '')

// Which habit would have saved the piece, by how it came to be there and by the idea that won it.
const HUNG = { put: 'put', outnumbered: 'guards', pinnedGuard: 'guards', already: 'tactic', unguarded: 'loose', opened: 'loose' }
const HURT = { fork: 'fork', skewer: 'lines', pinned: 'lines', discovered: 'lines', unveiled: 'lines', guard: 'guards', trapped: 'trapped' }

// How the piece they take came to be there to take.
function left({ before, move, me, them, answer }, { how, prize }) {
  if (prize === move.to) return 'put'
  if (how === 'outnumbered') return how
  if (attackers(before, prize, me).includes(move.from) && how === 'free') return 'unguarded'
  if (attackers(before, prize, them).includes(answer.move.from)) return 'already'
  if (reach({ board: before.board.with(move.from, '') }, answer.move.from).includes(prize)) return 'opened'
  return how === 'pinnedGuard' ? how : 'already'
}

// What you could have seen on the board before you moved.
function spotted(story, how) {
  const { before, after, move, me, answer } = story, { prize } = how, sq = name(prize)
  const taker = `their ${word(answer.move.piece)} on ${name(answer.move.from)}`, piece = word(after.board[prize] || after.board[answer.move.to])
  return {
    put: () => attackers(before, prize, other(me)).includes(answer.move.from)
      ? `The square ${sq} itself. ${capital(taker)} already covered it before your ${word(move.piece)} got there.` : `Your move opened the way for ${taker}. Look at the new square again with your ${word(move.piece)} gone from the old one.`,
    outnumbered: () => how.crowd > how.guards ? `Count both sides on ${sq}: ${how.crowd} of theirs against ${how.guards} of yours. You need as many guards as they have attackers.`
      : `Your guard on ${sq}. Taking back there costs you more than it gets you, so it isn’t really a guard.`,
    pinnedGuard: () => `The piece you counted on to guard ${sq}. It can’t legally move, so it isn’t guarding anything.`,
    unguarded: () => `What your ${word(move.piece)} was doing on ${name(move.from)}: it was the only guard your ${piece} on ${sq} had.`,
    opened: () => `The line behind your ${word(move.piece)}. ${capital(taker)} was looking at your ${piece} the whole time, with only the ${word(move.piece)} in between.`,
    already: () => attackers(before, prize, other(me)).includes(answer.move.from) ? `${capital(taker)} was pointing at your ${piece} on ${sq} before you moved. Find that first, then choose.` : `${capital(taker)} could reach your ${piece} on ${sq} in one move.`,
  }[left(story, how)]()
}

// The first moves of a win and the piece that falls, told in order.
function chain(steps, me, first) {
  const says = caption(first, me), falls = spoils(steps)[0], start = says && !falls?.first ? `${first.san} ${verb(says)}.` : ''
  const end = falls && !falls.first ? `${falls.soon ? 'Then' : 'A few moves later'} ${plain(falls.san)} takes their ${word(falls.piece)}.` : `The line goes ${opening(steps)}.`
  return start || falls?.first ? `${start || `It starts with ${first.san}.`} ${end}` : `It starts with ${first.san}. ${end}`
}

// An idea that only lands a few moves into the line, when it explains the main loss.
function later(steps, { lost: [most] }) {
  for (let i = 2; i < steps.length - 1; i += 2) {
    const how = motif(steps.slice(i))
    if (how && how.kind !== 'capture' && most !== 'p' && how.piece.toLowerCase() === most) return { ...how, step: steps[i], when: `${i > 2 ? 'A few moves later, after' : 'After'} ${steps[i - 1].san}` }
  }
}

const times = n => ['no times', 'once', 'twice', 'three times', 'four times'][n] || `${n} times`
const capital = text => text[0].toUpperCase() + text.slice(1)
const hitList = (pos, squares, whose) => {
  const hit = [...squares].map(sq => word(pos.board[sq])).sort((a, b) => RANK.indexOf(a) - RANK.indexOf(b))
  return list([...new Set(hit)].map(piece => (hit.indexOf(piece) < hit.lastIndexOf(piece) ? `both ${piece}s` : `${whose} ${piece}`)))
}
const RANK = ['king', 'queen', 'rook', 'bishop', 'knight', 'pawn']
const at = (pos, sq, whose) => `${whose} ${word(pos.board[sq])} on ${name(sq)}`

// The idea behind a winning move, told from the loser's side ("your") or the winner's ("their").
function blowText(how, { san, after }, whose) {
  const target = `${whose} ${word(how.piece)} on ${name(how.prize)}`
  return {
    fork: () => `${san} hits ${hitList(after, how.hits, whose)} at the same time, and ${whose === 'your' ? 'you' : 'they'} can’t save ${how.hits.length > 2 ? 'them all' : 'both'}.`,
    skewer: () => `${san} hits ${at(after, how.front, whose)} first. When it moves away, ${whose} ${word(how.piece)} behind it falls.`,
    discovered: () => `${san} opens the line for ${whose === 'your' ? 'their' : 'your'} ${word(after.board[how.from])}, which now hits ${target}${how.check ? '. The check comes first, so there’s no time to save it' : ''}.`,
    unveiled: () => `${san} uncovers a check from the piece behind it and attacks ${target}. The check has to be answered, so there’s no time to save it.`,
    guard: () => `${san} takes the ${word(how.guard)} that was guarding ${target}, and then the ${word(how.piece)} falls too.`,
    pinned: () => `${san} attacks ${target}. It’s pinned: if it moves, the ${word(after.board[how.back])} behind it is exposed.`,
    trapped: () => `${san} attacks ${target}, and it has no safe square to go to.`,
    attack: () => `${san} attacks ${target}, and there’s no good way to keep it.`,
  }[how.kind]?.()
}

// How your move lost something: their idea, and what your move had to do with it.
function blow(story, how, cost, late) {
  const { before, move, san, after, me, answer, danger, theirs, trap } = story
  const says = caption(answer, me, { move })
  if (late) return `${san} runs into ${answer.san}${answer.move.captured && says ? `, which ${verb(says)}` : ''}. ${late.when}, ${blowText(late, late.step, 'your')} In the end you lose ${haul(cost)}.`
  if (!how) {
    const falls = spoils(story.bad.slice(1))[0], more = falls && !falls.first ? ` ${falls.soon ? 'Then' : 'A few moves later'} ${plain(falls.san)} takes your ${word(falls.piece)}.` : ''
    const then = trap ? ` You can’t take back with ${trap.san}, because of ${trap.text}.` : theirs ? ` That threatens ${theirs.text}.` : more
    return `${san} runs into ${answer.san}${says && !theirs ? `, which ${verb(says)}` : ''}.${then} In the end you lose ${haul(cost)}.`
  }
  if (how.kind === 'capture') return hanging(story, how)
  const text = blowText(how, answer, 'your')
  if (how.prize === move.to) return `${text}`
  const guarded = attackers(before, how.prize, me).includes(move.from) && !attackers(after, how.prize, me).includes(move.to)
  if (guarded) return `${text} Your ${word(move.piece)} had been guarding it.`
  if (danger?.move === answer.san.replace(/[+#]/, '')) return `${text} They were already threatening this, and ${san} doesn’t stop it.`
  return text
}

// Why the piece they take first was there to be taken.
function hanging(story, how) {
  const { move, after, answer } = story, { prize, crowd, guards } = how
  const victim = after.board[prize] || after.board[answer.move.to], san = answer.san, mover = word(move.piece)
  const piece = `your ${word(victim)} on ${name(prize)}`
  const why = how.how === 'free' ? 'nothing is guarding it' : how.how === 'pinnedGuard' ? 'the piece guarding it can’t legally take back'
    : how.how === 'outnumbered' ? (crowd > guards ? `it’s attacked ${times(crowd)} and guarded only ${times(guards)}` : 'taking back doesn’t get it back') : `a ${word(answer.move.piece)} for a ${word(victim)} is a good trade for them`
  return {
    put: () => `You put ${piece} where their ${word(answer.move.piece)} can take it, and ${why}.`,
    outnumbered: () => `They can take ${piece} with ${san}: ${why}.`,
    unguarded: () => `Your ${mover} was guarding ${piece}. Once it moved, ${san} takes it for free.`,
    already: () => attackers(story.before, prize, story.them).includes(answer.move.from) ? `${capital(piece)} was already under attack, and this move doesn’t help it. ${san} takes it, and ${why}.` : `${san} takes ${piece}, and ${why}.`,
    opened: () => `Moving your ${mover} opened the way to ${piece}. ${san} takes it, and ${why}.`,
    pinnedGuard: () => `${san} takes ${piece}, and ${why}.`,
  }[left(story, how)]()
}

function instead(story, prize, how) {
  const { idea, won } = story
  if (won >= 1) return `${idea.san} was better: you win ${haul(reverse(prize))}.`
  if (won <= -1) return `Something had to go here. ${idea.san} was better${purpose(story)}, and it costs you less.`
  return `${idea.san} was better${purpose(story) || safe(story, how)}.`
}

// What the better move does for the piece you lost.
function safe({ idea, move, me, them }, how) {
  const from = how?.prize === move.to ? move.from : how?.prize, piece = from !== undefined && word(how.piece), { after } = idea
  if (idea.move.from === from) return `: it moves your ${piece} to a square where they can’t win it`
  if (from === undefined || !after.board[from]) return ': it avoids that'
  if (!attackers(after, from, them).length) return `: your ${piece} stays on ${name(from)}, where nothing attacks it`
  return attackers(after, from, me).length ? `: your ${piece} on ${name(from)} stays guarded` : ': it avoids that'
}

// The two lines side by side, in one or two sentences.
function apart({ san, idea, won, lost, slack }, cost, prize) {
  const mine = lost >= 1 ? `After ${san} you lose ${haul(cost)}.` : lost <= -1 ? `After ${san} you win ${haul(reverse(cost))}.` : `After ${san} nothing changes hands.`
  const theirs = won >= 1 ? `After ${idea.san} you win ${haul(reverse(prize))}.` : won <= -1 ? `After ${idea.san} you lose ${haul(prize)}.` : `After ${idea.san} you lose nothing.`
  return [mine, theirs, won + lost < slack * 0.35 && PARTLY].filter(Boolean).join(' ')
}
const PARTLY = 'That’s only part of it: the engine sees more coming than this line shows.'

// What on the board gives an idea like this away, so you can spot the next one.
function sign(how, step, mine, story) {
  const { trap, theirs, good, bad } = story
  const { before, after, move, san } = step
  const whose = mine ? 'your' : 'their', loser = after.turn
  if (!how) {
    if (mine && trap) return `The guard you counted on. Before you rely on taking back, look at what they can do right after ${trap.san}.`
    if (mine && theirs) return aim(story)
    const steps = mine ? bad.slice(1) : good, falls = spoils(steps)[0], checks = steps.filter(s => s.before.turn !== loser && inCheck(s.after)).length
    if (!falls) return ''
    const free = falls.victim !== undefined && !attackers(after, falls.victim, loser).length
    const who = `${capital(whose)} ${word(falls.piece)}${falls.victim !== undefined ? ` on ${name(falls.victim)}` : ''}`
    return `${who} is what falls in the end${free ? ', and nothing guarded it' : ''}. ${checks ? `${checks > 1 ? `The ${checks} checks` : 'The check'} on the way ${checks > 1 ? 'make' : 'makes'} it work: ${mine ? 'you have' : 'they have'} to answer, and there’s no time to save the ${word(falls.piece)}.` : free ? 'A piece like that is what makes the moves before it work.' : `Play the line through and find the move where ${mine ? 'you' : 'they'} could still have saved it.`}`
  }
  const { kind, prize } = how, piece = word(how.piece), target = `${whose} ${piece} on ${name(prize)}`
  const loose = !attackers(before, prize, loser).length
  if (kind === 'fork') return `${how.hits.length > 2 ? 'Three' : 'Two'} targets one move apart. ${capital(hitList(after, how.hits, whose))} could all be hit from ${name(move.to)}.${loose ? ` The ${piece} had no guard, which is what makes a fork work.` : ''}`.replace('all be', how.hits.length > 2 ? 'all be' : 'both be')
  if (kind === 'skewer') return `Two pieces on one line. ${capital(whose)} ${word(after.board[how.front])} on ${name(how.front)} stood in front of the ${piece} on ${name(prize)}.`
  if (kind === 'discovered') return `A piece standing in the way of another. Once the ${word(move.piece)} on ${name(move.from)} moves, the ${word(after.board[how.from])} on ${name(how.from)} looks straight at ${target}.`
  if (kind === 'unveiled') return `A piece standing between ${mine ? 'your' : 'their'} king and a ${mine ? 'piece of theirs' : 'piece of yours'}. When it moves away it can go anywhere, because the check behind it comes first.`
  if (kind === 'guard') return `A piece with only one guard. ${capital(target)} leaned on the ${word(how.guard)} on ${name(move.to)}. Take the guard and the piece hangs.`
  if (kind === 'pinned') return `A piece that can’t move. ${capital(target)} stands in front of the ${word(after.board[how.back])}, so anything that attacks it again wins it.`
  if (kind === 'trapped') return `A piece running out of squares. ${capital(target)} had nowhere safe left, so any attack on it wins it.`
  return loose ? `A piece nobody guards. ${capital(target)} was loose, so any move that attacks it gains something.`
    : move.captured ? `One move that does two jobs. ${san} takes a ${word(move.captured)} and attacks the ${piece} at the same time.`
    : `An attack with no good answer. Ask what each ${mine ? 'of their pieces' : 'of your pieces'} could attack with its next move.`
}

// ---- When nothing falls ----

const LESSON_FOR = { cover: 'king', minors: 'active', rooks: 'active', queen: 'active', openRooks: 'active', kingUp: 'active', uneasy: 'loose', doubled: 'pawns', passed: 'pawns' }
const lessonFor = ({ mine, lesson, key }) => (mine ? lesson || LESSON_FOR[key] : 'ease')

function quietPart(story, whole) {
  const { move, san, me, good, idea, answer, theirs, won, lost, given, slack } = story
  const [all, far] = reasons(whole.best, whole.mine, me), found = all.slice(0, 2), [top] = found
  const wins = move.captured && lost <= -1 && lost + won <= -1, says = answer && caption(answer, me, { move: story.move })
  const start = wins ? `${san} wins ${haul(reverse(trade(story.bad, me)))}, but it isn’t worth it.`
    : lost >= 1 ? `You lose something either way, and ${san} makes it worse.`
    : given >= 1 ? `${san} gives up ${haul(trade(story.bad, me))}, and what you get for it isn’t enough.` : ''
  const hit = theirs ? `${start ? 'They' : `After ${san} they`} answer with ${answer.san}, which threatens ${theirs.text}.` : answer ? `They answer with ${answer.san}${says ? `, which ${verb(says)}` : ''}.` : ''
  const named = found.reduce((sum, r) => sum + r.size, 0), clear = top && named >= slack * 0.35
  const why = found.map(r => r.text).join(' ')
  return {
    far: !theirs && clear ? far : 0,
    lesson: wins ? 'bait' : theirs ? 'reply' : (clear && lessonFor(top)) || 'quiet',
    wrong: `${start || (theirs ? '' : clear ? '' : `${san} doesn’t lose anything in the end, but it makes your position worse.`)} ${theirs || !clear ? hit : start ? top.text : after(san, top.text)}`.trim(),
    better: `${idea.san} was stronger${purpose(story) || (good[2] && !good[2].move.captured ? `. The engine follows it with ${good[2].san}` : '')}.`,
    gap: theirs ? [`${answer.san} threatens ${theirs.text}.`, 'You have to spend your next move on that.', why].filter(Boolean).join(' ')
      : clear ? `${why} ${hit}`.trim()
      : `I can’t name one clear reason here. ${found.length ? `This is part of it: ${why} ` : ''}${slack < 1.5 ? 'The difference is small, so either move is playable.' : 'The difference is real, but it only shows several moves later, so play both lines through and compare where they end.'}`,
    look: theirs ? aim(story) : clear ? top.look : `Put ${san} and ${idea.san} side by side. What does each one attack, what does it guard, and what does it leave behind?`,
  }
}

// "After Nc6 their rook gets the d-file": a reason told as what the move did.
const after = (san, text) => /^(You|Your|Their|They) /.test(text) ? `After ${san} ${text[0].toLowerCase()}${text.slice(1)}` : text.startsWith('It ') ? `${san} ${text.slice(3)}` : `${san} passes up something. ${text}`

// Captions read "takes your knight" or "check"; make each fit after "which".
const verb = text => text.replace(/^check$/, 'is check').replace(/^check, /, 'is check and ').replace(/, check$/, ' with check').replace(', hits', ' and hits')

// ---- The two lines, move by move ----

export const spoken = (steps, me) => steps.map((step, i) => ({ san: step.san, note: caption(step, me, steps[i - 1]), mine: step.before.turn === me, move: step.move, after: step.after }))

// Where a line leaves you.
function ending(steps, mate, me, winner) {
  const last = steps.at(-1)
  if (!last) return ''
  if (inCheck(last.after) && !legalMoves(last.after).length) return winner === me ? 'It ends in checkmate.' : 'You’re checkmated.'
  if (mate) return winner === me ? 'Checkmate can’t be stopped.' : 'You can’t stop checkmate.'
  const change = net(steps, me), swap = trade(steps, me), now = standing(last.after, me)
  const first = change >= 1 ? `You win ${haul(reverse(swap))}` : change <= -1 ? `You lose ${haul(swap)}` : 'Nobody wins anything'
  const { lost, got } = now
  return `${first}, and you’re ${!lost.length && !got.length ? 'level' : total(now) < 0 ? `down ${haul(now)}` : `up ${haul(reverse(now))}`}.`
}
const total = ({ lost, got }) => got.reduce((n, t) => n + worth(t), 0) - lost.reduce((n, t) => n + worth(t), 0)

// What the side that just moved would do with a second move in a row.
const looming = (pos, line) => (inCheck(pos) ? undefined : strike(pass(pos), line))

// What the side to move wins with a line, if it wins anything.
function strike(pos, line) {
  if (!line) return
  const them = pos.turn, all = follow(pos, line.pv, 5), steps = line.mate > 0 ? all : settle(all), [first] = steps
  if (!first) return
  const move = first.san.replace(/[+#]/, '')
  if (line.mate > 0 && line.mate < 4) return { move, mate: true, text: line.mate === 1 ? `checkmate with ${first.san}` : `a forced checkmate that starts with ${first.san}` }
  if (net(steps, them) < 1 || !(line.cp > 0 || line.mate > 0) || first.move.piece.toLowerCase() === 'k') return
  if (!backed(steps, line, them)) return
  return { move, to: first.move.to, falls: spoils(steps)[0], text: `${first.san}, winning ${haul(reverse(trade(steps, them)))}` }
}

// Whether the engine's score for a line agrees with the pieces it wins. A line can end on a
// capture that nobody would allow, and then the score knows better.
const backed = (steps, line, side) => {
  if (!steps.length || !line || line.mate !== undefined) return true
  const end = points(steps, side)
  return line.cp / 100 >= end - 1.5 - Math.abs(end) / 5
}

// The longest part of a line whose winnings the score agrees with. All of it when none does.
function credible(steps, line, side, prior) {
  const lead = prior ? [prior] : [], won = part => net([...lead, ...part], side)
  if (won(steps) < 1 || backed(steps, line, side)) return steps
  for (let n = steps.length - 1; n > 0; n--) {
    const part = steps.slice(0, n)
    if (pending(part.at(-1).after) < 1 && won(part) >= 1 && backed(part, line, side)) return part
  }
  return steps
}

// What they'd play with a free move, when it helps them a lot without winning a piece you can name.
// now: how they stand if nothing changes.
function brewing(before, now, best, threat) {
  if (!threat || inCheck(before) || best.mate || threat.mate < 0) return
  if (threat.mate === undefined && threat.cp - now < 150) return
  return follow(pass(before), threat.pv, 1)[0]?.san
}

// What a threat is aimed at, and why it works there.
function aim({ answer, theirs, me }) {
  const pos = answer.after, falls = theirs.falls, sq = falls?.victim ?? falls?.move.to
  if (theirs.mate) return `Your king. After ${answer.san} it has ${many(room(pos, me), 'square')} to go to, so one more check can be the end.`
  if (sq === undefined || !pos.board[sq] || colorOf(pos.board[sq]) !== me) return `Moves like ${answer.san}, that attack something and leave you no time. Look for them before you start your own plan.`
  const guards = attackers(pos, sq, me).length
  return `${answer.san} is aimed at your ${word(pos.board[sq])} on ${name(sq)}, which ${guards ? `has ${many(guards, 'guard')}, and that isn’t enough here` : 'nothing guards'}. Ask which of your pieces they could attack next.`
}

// ---- What a good move does ----

// Up to two things anyone can see on the board. Empty when nothing stands out.
function purpose({ before, idea: { move, after }, danger, ours, won, good, answer }) {
  const me = before.turn, them = other(me), type = move.piece.toLowerCase(), found = []
  const easy = (pos, sq) => attackers(pos, sq, them).some(from => !attackers(pos, sq, me).length || worth(pos.board[from]) < worth(pos.board[sq]))
  const swap = move.captured && worth(move.captured) === worth(move.piece) && takeBack(after, move.to)
  if (move.castle) return ': it tucks your king away and brings a rook out'
  if (move.captured) found.push(swap ? (word(move.piece) === word(move.captured) ? `it trades ${word(move.piece)}s` : `it trades your ${word(move.piece)} for their ${word(move.captured)}`) : `it takes their ${word(move.captured)}`)
  else if (type !== 'pk'[0] && type !== 'k' && easy(before, move.from) && !easy(after, move.to)) found.push(`it gets your ${word(move.piece)} out of danger`)

  if (inCheck(before) && !move.captured) found.push(type === 'k' ? 'your king gets out of check on a better square' : `it blocks the check with your ${word(move.piece)}`)
  const saved = own(before, me, 'nbrq').find(sq => sq !== move.from && easy(before, sq) && !easy(after, sq))
  if (saved !== undefined) found.push(`it guards your ${word(before.board[saved])} on ${name(saved)}`)
  if (inCheck(after)) found.push('it gives check')
  if (answer && bars(after, move.to, answer)) found.push(`it covers ${name(answer.move.to)}, so ${plain(answer.san) === name(answer.move.to) ? 'that push' : answer.san} no longer works`)
  const hits = reach(after, move.to).filter(sq => colorOf(after.board[sq]) === them && !'pk'.includes(after.board[sq].toLowerCase()) &&
    !attackers(before, sq, me).length && (worth(after.board[sq]) > worth(move.piece) || !attackers(after, sq, them).length))
  if (hits.length) found.push(`it attacks ${list(hits.map(sq => `their ${word(after.board[sq])} on ${name(sq)}`))}`)
  if (danger && won > -1 && good[1]?.san.replace(/[+#]/, '') !== danger.move && (danger.mate || !found.length) && stops(after, danger)) found.unshift(`it stops ${danger.mate ? danger.text : `their threat of ${danger.move}`}`)
  if (ours && !inCheck(after) && won < 1 && !hits.some(sq => ours.move.endsWith('x' + name(sq)))) found.push(`it threatens ${ours.text}`)
  if (!found.length) {
    if ('nb'.includes(type) && height(move.from, me) === 0 && phase(before) !== 'endgame') found.push(`it brings your ${word(move.piece)} into the game`)
    else if (type === 'r' && open(before, file(move.to)) && file(move.from) !== file(move.to)) found.push('your rook gets an open file')
    else if (type === 'p' && [27, 28, 35, 36].includes(move.to) && phase(before) !== 'endgame') found.push('it takes space in the center')
    else if (type === 'p' && phase(before) === 'endgame' && height(move.to, me) > 4) found.push('it gets your pawn closer to becoming a queen')
    else if (type === 'k' && phase(before) === 'endgame' && middle(move.to) > middle(move.from)) found.push('the king is a strong piece in the endgame, and this brings it closer to the middle')
  }
  return found.length ? `: ${found.slice(0, 2).join(', and ')}` : ''
}

// Whether a piece now guards the square their answer needed, and taking there wins.
function bars(pos, guard, { move: { from, to, captured }, after }) {
  const again = !captured && !recapture(after, to) && legalMoves(pos).find(m => m.from === from && m.to === to)
  return again && recapture(play(pos, again), to) >= 1 && attackers(pos, to, other(pos.turn)).includes(guard)
}
// Whether the move they threatened is gone, or no longer takes anything for free.
function stops(pos, { move, mate }) {
  const same = legalMoves(pos).find(m => plain(toSan(pos, m)) === move)
  return !same || (mate ? !inCheck(play(pos, same)) || legalMoves(play(pos, same)).length > 0 : !same.captured || worth(same.captured) - recapture(play(pos, same), same.to) < 1)
}
const open = (pos, f) => !pos.board.some((p, sq) => p.toLowerCase() === 'p' && file(sq) === f)
const middle = sq => -Math.max(Math.abs(file(sq) - 3.5), Math.abs(rank(sq) - 3.5))
export { phase }
