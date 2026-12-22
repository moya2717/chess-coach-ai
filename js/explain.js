// Turns the engine's lines into what a coach would say about one move: what went
// wrong, what was better, what separates the two lines, and what to look for.
// Every claim is read off the board. When no reason stands out, it says so.
import { name, play, toSan, fromUci, attackers, reach, colorOf, other, legalMoves, inCheck, kingSquare, rank, file, pass } from './chess.js'
import { follow, written, settle, net, trade, haul, reverse, standing, recapture, takeBack, motif, caption, word, worth, list } from './lines.js'
import { phase, own, height } from './position.js'
import { reasons } from './reasons.js'
import { chance } from './engine.js'

// Each kind of mistake: its name, the habit that prevents it, and how to train that habit.
export const LESSONS = {
  loose: { title: 'Pieces left hanging', habit: 'Before you let go of a piece, look at every capture they could make next.',
    how: ['Pick your move, but don’t let go yet.', 'Ask what that piece was guarding, and whether each of your other pieces still has a guard.', 'Then look at every capture they’d have. If one wins something, pick again.'] },
  greedy: { title: 'Free pieces you missed', habit: 'At the start of your turn, check every capture you have, even the ones that look odd.',
    how: ['Start every turn on their side of the board: go round their pieces and ask who guards each one.', 'If nobody does, see if you can take it.', 'If it looks too good, find their best answer first, then take it.'] },
  fork: { title: 'Forks against you', habit: 'Look at where their knight or queen could land with check. Two targets on its path means trouble.',
    how: ['Notice when two of your pieces have no guard, or when one stands loose while your king can be checked.', 'Look for the squares where their knight or queen would hit both, above all with check.', 'Guard that square, or move one of the two before it happens.'] },
  missedFork: { title: 'Forks you missed', habit: 'When two of their pieces are loose, look for one square that hits both.',
    how: ['Look for two of their pieces that nothing guards, or a loose piece and the king.', 'Find one square that hits both.', 'Check that your piece is safe there, then go.'] },
  mated: { title: 'Checkmates you allowed', habit: 'Check your king first: what checks do they have after your move?',
    how: ['Before each move, count the squares their checks could come from.', 'Give your castled king a way out with h3 or h6 when there’s time.', 'When their queen and one more piece point at your king, defend first and attack later.'] },
  missedMate: { title: 'Checkmates you missed', habit: 'When their king is short of squares, try every check before anything else.',
    how: ['When their king has two squares or fewer, stop and slow down.', 'Go through every check you have, even the ones that give up a piece.', 'After each one, ask where the king can go. If the answer is nowhere, you’ve found it.'] },
  tactic: { title: 'Threats you didn’t see', habit: 'Ask what their last move threatens before you start on your own idea.',
    how: ['When they move, wait. Ask: what can that piece do now that it couldn’t before?', 'Imagine they get a second move in a row. What would they take?', 'Deal with that first, or make a bigger threat of your own.'] },
  stalemate: { title: 'Wins that ended in stalemate', habit: 'When you’re far ahead, check that they still have a legal move before you let go of the piece.',
    how: ['When you’re far ahead, check that they have a move left before you play.', 'Give checks, or leave their king a square.', 'Bring your own king closer: most of these wins need it.'] },
  missedTactic: { title: 'Winning moves you missed', habit: 'Checks, captures, threats: run through all three, in that order, every turn.',
    how: ['Each turn, list your checks first, then your captures, then your threats.', 'Look one move further on the first two, even when they seem silly.', 'Spend your time when pieces are touching each other. That’s when there’s something to find.'] },
  bait: { title: 'Captures that cost more than they won', habit: 'After every capture you want to make, find their best answer before you take.',
    how: ['A capture is only a move like any other. Hold it for a second.', 'Find the best thing they can do after you take.', 'Take only if you still like your position after that.'] },
  king: { title: 'Your king left open', habit: 'Leave the pawns in front of your king alone unless you’ve looked at every check it allows.',
    how: ['Castle early, then leave those three pawns alone.', 'Before you push one, look at which squares it stops guarding.', 'If you need to attack with pawns, do it on the other side of the board.'] },
  develop: { title: 'Pieces still at home', habit: 'In the opening, bring out a new piece with every move you can, then castle.',
    how: ['For the first ten moves, move a new piece each turn if you can.', 'Castle before you start an attack.', 'Before move ten, look at your back row. If a knight or bishop is still there, it goes next.'] },
  active: { title: 'Pieces with too little to do', habit: 'When nothing is under attack, find your piece with the fewest squares and improve it.',
    how: ['Nothing to attack and nothing to guard? Look for your laziest piece.', 'Find it a square with more to look at: rooks on open files, knights near the middle.', 'Move it there, even if it takes two moves.'] },
  pawns: { title: 'Pawn moves you can’t take back', habit: 'Before you push or trade a pawn, picture the pawns that stay behind.',
    how: ['Pawns never go back, so ask what each push leaves behind.', 'Look for the square next to it that no pawn of yours can guard any more.', 'If a piece move does the same job, choose the piece.'] },
  quiet: { title: 'Small steps in the wrong direction', habit: 'Before a quiet move, name two others you could play and what each one does.',
    how: ['Name two or three moves before you choose one.', 'For each, ask what it attacks, what it guards and what it leaves.', 'Play the one with the most yeses.'] },
}

// before: the position you faced. move: what you played. best: the engine's line
// instead. reply: its line for them after your move. threat: its line for them if
// you had skipped your turn. sting and point: what their answer and the better move
// threaten next. options: other moves the engine liked.
export function explain({ before, move, best, reply, threat, sting, point, back, options = [] }) {
  const me = before.turn, them = other(me), after = play(before, move), san = toSan(before, move)
  const whole = { best: follow(before, best.pv), mine: [{ move, san, before, after }, ...follow(after, reply?.pv || [])] }
  const good = best.mate > 0 ? whole.best : settle(whole.best), bad = reply?.mate > 0 ? whole.mine : settle(whole.mine)
  const [idea] = good, answer = bad[1]
  const won = net(good, me), lost = -net(bad, me)
  const trap = back && answer && { san: toSan(answer.after, fromUci(answer.after, back.uci)), ...strike(play(answer.after, fromUci(answer.after, back.uci)), back) }
  const danger = looming(before, threat), theirs = answer && !(answer.move.captured && recapture(answer.after, answer.move.to)) && looming(answer.after, sting), ours = looming(idea.after, point)
  const slack = best.mate || !reply || reply.mate ? 9 : Math.min(9, (best.cp + reply.cp) / 100)
  const story = { trap: trap?.text && trap, theirs, ours, slack, before, move, san, after, me, them, best, reply, good, bad, idea, answer, won, lost, danger }
  const told = matePart(story) || materialPart(story) || quietPart(story, whole)
  return {
    lesson: told.lesson, wrong: told.wrong, better: told.better, played: san, best: idea.san,
    line: { best: written(good), reply: written(bad.slice(1)) },
    more: {
      first: danger ? `They were threatening ${danger.text}.` : inCheck(before) ? 'You were in check, so only moves that deal with it count.'
        : threat ? `They weren’t threatening to win anything, so you had ${won >= 1 || best.mate > 0 ? 'time to attack' : 'a free move to improve your position'}.` : '',
      mine: { chance: Math.round(100 - chance(reply || { cp: 0 })), steps: spoken(bad, me), end: ending(bad, reply?.mate > 0, me, them) },
      best: { chance: Math.round(chance(best)), steps: spoken(good, me), end: ending(good, best.mate > 0, me, me) },
      gap: told.gap,
      look: told.look,
      also: options.filter(o => o.san !== idea.san && o.san !== san).map(o => o.san),
    },
  }
}

// ---- Checkmates ----

const room = (pos, color) => legalMoves(pos.turn === color ? pos : pass(pos)).filter(m => m.from === kingSquare(pos, color)).length
const inMoves = n => (n === 1 ? 'one move' : `${n} moves`)

function matePart(story) {
  const { before, san, after, me, them, best, reply, good, idea, answer, danger } = story
  if (reply?.mate > 0 && !(best.mate < 0)) {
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
  const { me, move, good, bad, idea, answer, won, lost } = story
  if (won + lost < 1) return
  const cost = trade(bad, me), prize = trade(good, me)
  const gap = apart(story, cost, prize)

  if (answer && lost >= 1 && lost >= won) {
    const how = motif(bad.slice(1)), late = !how && !story.trap && !story.theirs && later(bad.slice(1), cost)
    const lesson = how?.kind === 'capture' ? 'loose' : (how || late)?.kind === 'fork' ? 'fork' : 'tactic'
    return { lesson, wrong: blow(story, how, cost, late), better: instead(story, prize), gap, look: sign(how || late, late ? late.step : bad[1], true, story) }
  }
  if (won < 1) return
  const how = motif(good), late = !how && later(good, reverse(prize)), free = how?.kind === 'capture'
  const lesson = free ? 'greedy' : (how || late)?.kind === 'fork' ? 'missedFork' : 'missedTactic'
  const wins = haul(reverse(prize))
  if (move.captured && idea.move.to === move.to) return { lesson: 'quiet', gap, look: 'Two ways to take on one square. Picture the board after each one, and what they take back with.',
    wrong: `Taking on ${name(move.to)} was right, but with the wrong piece.`, better: `${idea.san} wins ${wins}.` }
  if (free) {
    const target = `their ${word(how.piece)} on ${name(how.prize)}`
    return { lesson, gap, look: sign(how, idea, false, story),
      wrong: how.how === 'free' ? `You could have taken ${target} for free. Nothing was guarding it.`
        : how.how === 'pinnedGuard' ? `You could have taken ${target} for free. It looks guarded, but the guard can’t legally take back.`
        : how.how === 'cheaper' ? `You could have taken ${target} with your ${word(how.by)}. Even if they take back, you win ${wins}.`
        : `You could have taken ${target}. You attack it ${times(how.crowd)} and they guard it ${times(how.guards)}.`,
      better: `${idea.san} wins ${wins}.` }
  }
  return { lesson, gap, look: sign(how || late, late ? late.step : idea, false, story),
    wrong: how?.kind === 'fork' ? `There was a fork here: one move hits ${hitList(idea.after, how.hits, 'their')} at once.` : `There was a way to win ${wins} here.`,
    better: how ? `${blowText(how, idea, 'their')} You win ${wins}.` : late ? `It starts with ${idea.san}. ${late.when}, ${blowText(late, late.step, 'their')}` : `It starts with ${idea.san}: ${opening(good)}.` }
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
    guard: () => `${san} takes the ${word(how.guard)} that was guarding ${target}, and then the ${word(how.piece)} falls too.`,
    pinned: () => `${san} attacks ${target}. It’s pinned: if it moves, the ${word(after.board[how.back])} behind it is exposed.`,
    trapped: () => `${san} attacks ${target}, and it has no safe square to go to.`,
    attack: () => `${san} attacks ${target}, and there’s no good way to keep it.`,
  }[how.kind]?.()
}

// How your move lost something: their idea, and what your move had to do with it.
function blow(story, how, cost, late) {
  const { before, move, san, after, me, answer, danger, theirs, trap } = story
  if (late) return `${san} runs into ${answer.san}. ${late.when}, ${blowText(late, late.step, 'your')} In the end you lose ${haul(cost)}.`
  if (!how) return `${san} runs into ${answer.san}${trap ? `. You can’t take back with ${trap.san}, because of ${trap.text}` : theirs ? `. That threatens ${theirs.text}` : ''}. By the end of the line you’ve lost ${haul(cost)}.`
  if (how.kind === 'capture') return hanging(story, how)
  const text = blowText(how, answer, 'your')
  if (how.prize === move.to) return `${text}`
  const guarded = attackers(before, how.prize, me).includes(move.from) && !attackers(after, how.prize, me).includes(move.to)
  if (guarded) return `${text} Your ${word(move.piece)} had been guarding it.`
  if (danger?.move === answer.san.replace(/[+#]/, '')) return `${text} They were already threatening this, and ${san} doesn’t stop it.`
  return text
}

// Why the piece they take first was there to be taken.
function hanging({ before, move, after, me, them, answer }, { how, prize, crowd, guards }) {
  const victim = after.board[prize] || after.board[answer.move.to]
  const piece = `your ${word(victim)} on ${name(prize)}`, san = answer.san
  if (how === 'outnumbered') return `They can take ${piece} with ${san}. It’s attacked ${times(crowd)} and guarded only ${times(guards)}.`
  const why = how === 'free' ? 'nothing is guarding it' : how === 'pinnedGuard' ? 'the piece guarding it can’t legally take back'
    : `a ${word(answer.move.piece)} for a ${word(victim)} is a good trade for them`
  if (prize === move.to) return `You put ${piece} where their ${word(answer.move.piece)} can take it, and ${why}.`
  if (attackers(before, prize, me).includes(move.from) && how === 'free') return `Your ${word(move.piece)} was guarding ${piece}. Once it moved, ${san} takes it for free.`
  if (attackers(before, prize, them).includes(answer.move.from)) return `${capital(piece)} was already under attack, and this move doesn’t help it. ${san} takes it, and ${why}.`
  if (reach({ board: before.board.with(move.from, '') }, answer.move.from).includes(prize)) return `Moving your ${word(move.piece)} opened the way to ${piece}. ${san} takes it, and ${why}.`
  return `${san} takes ${piece}, and ${why}.`
}

function instead(story, prize) {
  const { idea, won } = story
  if (won >= 1) return `${idea.san} was better: you win ${haul(reverse(prize))}.`
  if (won <= -1) return `Something had to go here. ${idea.san} was better${purpose(story)}, and it costs you less.`
  return `${idea.san} was better${purpose(story) || ': it avoids that'}.`
}

// The two lines side by side, in one or two sentences.
function apart({ san, idea, won, lost, slack }, cost, prize) {
  const mine = lost >= 1 ? `After ${san} you lose ${haul(cost)}.` : lost <= -1 ? `After ${san} you win ${haul(reverse(cost))}.` : `After ${san} nothing changes hands.`
  const theirs = won >= 1 ? `After ${idea.san} you win ${haul(reverse(prize))}.` : won <= -1 ? `After ${idea.san} you lose ${haul(prize)}.` : `After ${idea.san} you lose nothing.`
  return [mine, theirs, won + lost < slack * 0.35 && PARTLY].filter(Boolean).join(' ')
}
const PARTLY = 'That’s only part of it: the engine sees more coming than this line shows.'

// What on the board gives an idea like this away, so you can spot the next one.
function sign(how, step, mine, { trap, theirs, good, bad }) {
  const { before, after, move, san } = step
  const whose = mine ? 'your' : 'their', loser = after.turn
  if (!how) {
    if (mine && trap) return `A guard that isn’t really guarding. Before you count on taking back, look at what they can do right after ${trap.san}.`
    if (mine && theirs) return 'Moves that make a threat you can’t ignore. Before you play, ask which of their moves would force you to react.'
    const falls = (mine ? bad : good).filter(s => s.move.captured && s.before.turn !== loser).sort((a, b) => worth(b.move.captured) - worth(a.move.captured))[0]
    return falls ? `The ${word(falls.move.captured)} that falls on ${name(falls.move.to)}. Step back through the line from there and find the last moment ${mine ? 'you' : 'they'} could have saved it.` : ''
  }
  const { kind, prize } = how, piece = word(how.piece), target = `${whose} ${piece} on ${name(prize)}`
  const loose = !attackers(before, prize, loser).length
  if (kind === 'capture') return {
    free: `A piece nobody guards. ${mine ? 'After each move you plan, go round your own pieces and ask who guards each one.' : 'Each turn, go round their pieces and ask who guards each one.'}`,
    pinnedGuard: `A guard that can’t move. A pinned piece doesn’t guard anything, so check whether each guard is free to take back.`,
    cheaper: `Something cheap attacking something valuable. A guard doesn’t help when a ${word(how.by)} takes a ${piece}.`,
    outnumbered: `Count both sides on one square. On ${name(prize)} it was ${how.crowd} against ${how.guards}.`,
  }[how.how]
  if (kind === 'fork') return `${how.hits.length > 2 ? 'Three' : 'Two'} targets one move apart. ${capital(hitList(after, how.hits, whose))} could all be hit from ${name(move.to)}.${loose ? ` The ${piece} had no guard, which is what makes a fork work.` : ''}`.replace('all be', how.hits.length > 2 ? 'all be' : 'both be')
  if (kind === 'skewer') return `Two pieces on one line. ${capital(whose)} ${word(after.board[how.front])} on ${name(how.front)} stood in front of the ${piece} on ${name(prize)}.`
  if (kind === 'discovered') return `A piece standing in the way of another. Once the ${word(move.piece)} on ${name(move.from)} moves, the ${word(after.board[how.from])} on ${name(how.from)} looks straight at ${target}.`
  if (kind === 'guard') return `A piece with only one guard. ${capital(target)} leaned on the ${word(how.guard)} on ${name(move.to)}. Take the guard and the piece hangs.`
  if (kind === 'pinned') return `A piece that can’t move. ${capital(target)} stands in front of the ${word(after.board[how.back])}, so anything that attacks it again wins it.`
  if (kind === 'trapped') return `A piece running out of squares. ${capital(target)} had nowhere safe left, so any attack on it wins it.`
  return loose ? `A piece nobody guards. ${capital(target)} was loose, so any move that attacks it gains something.`
    : move.captured ? `One move that does two jobs. ${san} takes a ${word(move.captured)} and attacks the ${piece} at the same time.`
    : `An attack with no good answer. Ask what each ${mine ? 'of their pieces' : 'of your pieces'} could attack with its next move.`
}

// ---- When nothing falls ----

const LESSON_FOR = { exposed: 'king', cover: 'king', minors: 'active', rooks: 'active', queen: 'active', openRooks: 'active', kingUp: 'active', uneasy: 'active', doubled: 'pawns', passed: 'pawns' }

function quietPart(story, whole) {
  const { san, me, idea, answer, theirs, won, lost, slack } = story
  const found = reasons(whole.best, whole.mine, me).slice(0, 2), [top] = found
  const wins = lost <= -1 && lost + won <= -1, says = answer && caption(answer, me, { move: story.move })
  const hit = theirs ? `They answer with ${answer.san}, which threatens ${theirs.text}.` : answer ? `They answer with ${answer.san}${says ? `, which ${verb(says)}` : ''}.` : ''
  const start = wins ? `${san} wins ${haul(reverse(trade(story.bad, me)))}, but it isn’t worth it.`
    : lost >= 1 ? `You lose something either way, and ${san} makes it worse.` : `${san} doesn’t lose a piece, but it makes your position worse.`
  const named = found.reduce((sum, r) => sum + r.size, 0), clear = top && named >= slack * 0.35
  const why = found.map(r => r.text).join(' ')
  return {
    lesson: wins ? 'bait' : theirs ? 'tactic' : (clear && (top.lesson || LESSON_FOR[top.key])) || 'quiet',
    wrong: `${start} ${theirs || !clear ? hit : top.text}`.trim(),
    better: `${idea.san} was stronger${purpose(story)}.`,
    gap: theirs ? [hit, 'You have to spend your next move on that.', why].filter(Boolean).join(' ')
      : clear ? `${why} ${hit}`.trim()
      : `I can’t name one clear reason here. ${found.length ? `This is part of it: ${why} ` : ''}${slack < 1.5 ? 'The difference is small, so either move is playable.' : 'The difference is real, but it only shows several moves later, so play both lines through and compare where they end.'}`,
    look: theirs ? 'Moves that make a threat you can’t ignore. Before you play, ask which of their moves would force you to react.'
      : clear ? top.look : 'Compare two or three moves before you choose. Ask of each one: what does it attack, what does it guard, and what does it leave behind?',
  }
}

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
  return { move, text: `${first.san}, winning ${haul(reverse(trade(steps, them)))}` }
}

// ---- What a good move does ----

// Up to two things anyone can see on the board. Empty when nothing stands out.
function purpose({ before, idea: { move, after }, danger, ours, won, good, answer }) {
  const me = before.turn, them = other(me), type = move.piece.toLowerCase(), found = []
  const easy = (pos, sq) => attackers(pos, sq, them).some(from => !attackers(pos, sq, me).length || worth(pos.board[from]) < worth(pos.board[sq]))
  const swap = move.captured && worth(move.captured) === worth(move.piece) && takeBack(after, move.to)
  if (move.castle) return ': it tucks your king away and brings a rook out'
  if (inCheck(before)) return ': it’s the best way out of check'
  if (move.captured) found.push(swap ? (word(move.piece) === word(move.captured) ? `it trades ${word(move.piece)}s` : `it trades your ${word(move.piece)} for their ${word(move.captured)}`) : `it takes their ${word(move.captured)}`)
  else if (type !== 'pk'[0] && type !== 'k' && easy(before, move.from) && !easy(after, move.to)) found.push(`it gets your ${word(move.piece)} out of danger`)

  const saved = own(before, me, 'nbrq').find(sq => sq !== move.from && easy(before, sq) && !easy(after, sq))
  if (saved !== undefined) found.push(`it guards your ${word(before.board[saved])} on ${name(saved)}`)
  if (inCheck(after)) found.push('it gives check')
  if (answer && bars(after, move.to, answer)) found.push(`it covers ${name(answer.move.to)}, so ${answer.san} no longer works`)
  const hits = reach(after, move.to).filter(sq => colorOf(after.board[sq]) === them && !'pk'.includes(after.board[sq].toLowerCase()) &&
    !attackers(before, sq, me).length && (worth(after.board[sq]) > worth(move.piece) || !attackers(after, sq, them).length))
  if (hits.length) found.push(`it attacks ${list(hits.map(sq => `their ${word(after.board[sq])} on ${name(sq)}`))}`)
  if (danger && won > -1 && good[1]?.san.replace(/[+#]/, '') !== danger.move && (danger.mate || !found.length)) found.unshift(`it stops ${danger.mate ? danger.text : `their threat of ${danger.move}`}`)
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
const open = (pos, f) => !pos.board.some((p, sq) => p.toLowerCase() === 'p' && file(sq) === f)
const middle = sq => -Math.max(Math.abs(file(sq) - 3.5), Math.abs(rank(sq) - 3.5))
export { phase }
