// What to aim for in the openings people play most: whose plan it is, the moves that
// lead there, a name, the idea in words, and a model line that shows it.
// tests/plans.test.js plays every line through. Your own moves in them were checked with a long
// engine search, and none gives up more than a small step against the best move.
import { START, attackers, parseFen, play, fromSan } from './chess.js'

const PLANS = `
# Sicilian Defense, as Black
b | e4 c5 Nf3 | Your setup against 2. Nf3 | Pick one setup and stay with it. d6, Nc6 and e6 are all good. When they push d4, take it: you swap a side pawn for one of their center pawns, and that’s the whole point of the Sicilian. You keep two center pawns against their one, and your rook gets the open c-file. | d6 d4 cxd4 Nxd4 Nf6 Nc3 a6
b | e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 | Open Sicilian, d6 | a6 keeps their knight and bishop off b5. Then kick the knight with e5, bring out Be7 and castle. Your play is on the queenside: b5, a rook on c8, and pressure on their e4 pawn. They attack your king, you attack theirs or the c-file, so don’t lose time. | a6 Be2 e5 Nb3 Be7 O-O O-O Be3 Be6
b | e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 | Open Sicilian, Nc6 | Nf6 hits their e4 pawn at once, so they have to spend a move on it. Then d6, Be7 or e5, and castle. Look for the moment you can push d5 safely, because it frees all your pieces. | Nf6 Nc3 d6 Be2 e5 Nb3 Be7 O-O O-O
b | e4 c5 Nf3 e6 d4 cxd4 Nxd4 | Open Sicilian, e6 | Your pawns on e6 and a6 keep their pieces out of b5 and d5. The queen goes to c7, where it looks down the c-file. Finish with Nf6 and Be7, castle, and then expand with b5. | Nc6 Nc3 Qc7 Be2 a6 O-O Nf6 Be3 Be7
b | e4 c5 Bc4 | They play Bc4 early | That bishop is aiming at f7, and e6 shuts it out. Then push d5: it hits the bishop, wins time and takes over the center. If you get e6 and d5 in, you’re already comfortable. | e6 Nf3 d5 exd5 exd5 Bb5+ Nc6 O-O Nf6
b | e4 c5 Nf3 d6 Bc4 | Bc4 instead of d4 | Bring out Nf6 so e4 needs guarding, then e6 to block the bishop on c4. After Be7 and castling, a6 and b5 chase the bishop and gain space with every move. | Nf6 d3 e6 O-O Be7 Re1 O-O c3 a6
b | e4 c5 Nf3 Nc6 Bc4 | Bc4 instead of d4 | Play e6 first. It blocks the bishop on c4 and takes the sting out of Ng5. Then Nf6, Be7, castle, and push d5 when it’s ready, which hits the bishop. | e6 O-O Nf6 d3 Be7 c3 O-O Re1 d5
b | e4 c5 Nf3 d6 Bb5+ | They check on b5 | Block with Bd7 and trade bishops. You take back with the queen, develop Nc6 and Nf6, and you have an easy game. There’s nothing to fear in this check. | Bd7 Bxd7+ Qxd7 O-O Nc6 c3 Nf6 Re1 e6
b | e4 c5 Nf3 Nc6 Bb5 | They pin with Bb5 | g6 and Bg7 give your other bishop the long diagonal, and it doesn’t mind if they take on c6. If they do take, dxc6 opens your bishop on c8. | g6 O-O Bg7 Re1 e5 Bxc6 dxc6
b | e4 c5 Nc3 | Closed Sicilian | They keep the center shut and plan to attack your king later. Mirror their setup with g6, Bg7 and d6, then be faster on the other side: a rook on b8, then b5 and b4 to push their knight away. | Nc6 g3 g6 Bg2 Bg7 d3 d6 Be3 e5
b | e4 c5 c3 | They play 2. c3 | They want both center pawns, so hit the center first with d5. After they take, your queen is safe on d5, because their pawn on c3 takes away the square their knight would use to chase it. | d5 exd5 Qxd5 d4 Nf6 Nf3 e6 Be2 Nc6
b | e4 c5 d4 cxd4 c3 | Smith-Morra Gambit | They offer a pawn for fast development. Taking it is fine if you like defending. The simple way is to say no: Nf6 hits e4, and after e5 your knight sits well on d5. Then d6 breaks up their center. | Nf6 e5 Nd5 cxd4 d6 Nf3 Nc6
b | e4 c5 d4 cxd4 Qxd4 | Their queen comes out early | Nc6 attacks the queen, so you develop a piece and they have to move again. Keep doing that: develop with threats, castle, and the extra moves are your advantage. | Nc6 Qd1 Nf6 Nc3 e6 Nf3 Bb4
b | e4 c5 f4 | They play 2. f4 | Strike in the center right away with d5. After they take, play Nf6 rather than taking back at once: your knight will win the pawn back or you’ll get fast development for it. | d5 exd5 Nf6 Bb5+ Bd7 Bxd7+ Qxd7

# Against the Sicilian, as White
w | e4 c5 | Open it up | Play Nf3 and then d4. You give up a center pawn, but your pieces come out fast and yours is the side with more room. Use that lead: castle, bring your pieces toward their king, and don’t drift, because a slow game suits Black. | Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3
w | e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 | The Najdorf setup | A calm way to play it: Be2, castle, then f4 or Be3. Your knight on d4 is strong, and if they push e5 it steps back to b3 while the d5 square becomes weak. Aim a knight at d5. | Be2 e5 Nb3 Be7 O-O O-O Be3
w | e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 | Open Sicilian, Nc6 | Guard e4 with Nc3 and develop. If they push e5 early, your knight can go to b5 and look at d6. If they play g6, Be3 and castling keeps everything covered. | Nc3 d6 Be2 e5 Nb3 Be7 O-O
w | e4 c5 Nf3 e6 | The e6 setup | d4 opens the game while their bishop on c8 is still behind its pawns. Develop Nc3, Be2 or Bd3 and castle. You have more space, so avoid easy trades. | d4 cxd4 Nxd4 a6 Bd3 Nf6 O-O

# Queen's pawn, as White
w | d4 d5 | Your second move | Two good roads. c4 fights for the center straight away. Bf4 is the London: get the bishop outside the pawns before you play e3, then build the same setup nearly every game. Pick one and learn it well. | c4 e6 Nc3 Nf6 Bg5 Be7 e3
w | d4 d5 c4 e6 | Queen’s Gambit Declined | Develop Nc3, Nf3 and your bishop to g5, then e3, Bd3 and castle. Their bishop on c8 is stuck behind the e6 pawn, so your pieces are easier to play. Your break is e4, or taking on d5 and playing down the c-file. | Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4
w | d4 d5 c4 dxc4 | Queen’s Gambit Accepted | Don’t chase the pawn in a hurry. e3 opens your bishop and you’ll take it back on c4. If they try to keep it with b5, a4 breaks their pawns up. You end up with the center and your pawn back. | e3 Nf6 Bxc4 e6 Nf3 c5 O-O
w | d4 d5 c4 c6 | Slav Defense | Nf3 and Nc3, then e3 and your bishop to d3. If they take on c4, a4 stops them from holding it with b5, and you win the pawn back. After castling, prepare e4. | Nf3 Nf6 Nc3 dxc4 a4 Bf5 e3 e6 Bxc4
w | d4 d5 Bf4 Nf6 | London setup | Your pawns go to e3 and c3, knights to f3 and d2, bishop to d3. Put your knight on e5 when you can and support it: that’s your attacking piece. If their queen comes to b6 to hit b2, guard it with Qc2. | e3 e6 Nf3 Bd6 Bg3 O-O Bd3 c5 c3
w | d4 d5 Bf4 c5 | London, they hit back with c5 | e3 holds your center. Then c3 and Nf3 make d4 rock solid. Don’t grab on c5: you’d give up your center pawn for a side pawn. | e3 Nc6 Nf3 Nf6 c3 Qb6 Qc2
w | d4 d5 Nf3 Nf6 | Both knights out | c4 asks their center the question now. If you prefer calm, Bf4 gets your bishop out before e3 shuts it in. What you shouldn’t do is lock the bishop behind e3 without a plan for it. | c4 e6 Nc3 Be7 Bf4 O-O e3
w | d4 d5 Nf3 Nc6 | They block their own c-pawn | Their knight stands in front of the c-pawn, so they can’t easily hit your center with c5. c4 makes that hurt. Bf4 is a fine quiet choice. | c4 e6 Nc3 Nf6 Bg5
w | d4 d5 Nf3 Bf5 | Their bishop leaves early | With the bishop gone from c8, nothing guards b7. Play c4 and then Qb3, which looks at b7 and d5 at the same time. | c4 e6 Nc3 Nf6 Qb3 Nc6 Bg5
w | d4 d5 e3 Nf6 | Colle setup | Bd3, Nf3, Nbd2 and castle, and then push e4. That push is the whole plan: it frees your bishop on c1 and opens lines toward their king. | Nf3 e6 Bd3 c5 c3 Nc6 Nbd2 Bd6 O-O O-O
w | d4 Nf6 | They answer with a knight | c4 takes more of the center, and Nc3 with e4 may follow. If you play the London, Bf4 works here too. Watch the e4 square: whoever controls it gets the better game. | c4 e6 Nf3 d5 Nc3 Be7 Bf4
w | d4 Nf6 c4 g6 | King’s Indian and Grünfeld | Take the whole center with Nc3 and e4, then Nf3, Be2 and castle. They’ll hit back with e5 or c5. When the center locks, play on the queenside with b4 and c5. | Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O
w | d4 e6 | They play e6 | c4 keeps it a queen’s pawn game and takes space. (e4 is just as strong, but then you’re in a French Defense.) Develop Nc3 and Nf3, and get your bishop outside the pawns before you play e3. | c4 d5 Nc3 Nf6 Bg5 Be7 e3
w | d4 e5 | Englund Gambit | Take it, and then just develop. The trap comes after Qe7: don’t defend the pawn with Bf4, because Qb4+ hits your bishop and b2 at once. Nc3 is stronger, and if they take on e5 your knight jumps to d5. | dxe5 Nc6 Nf3 Qe7 Nc3 Nxe5 Nd5
w | d4 f5 | Dutch Defense | They’ve loosened their own king. Play c4, Nc3 and Nf3, put your bishop on g2 with g3, castle, and aim to push e4 to open the center. | c4 Nf6 g3 e6 Bg2 Be7 Nf3 O-O O-O
w | d4 g6 | They play g6 | They let you have the center, so take it: e4, Nc3, Nf3, then a quiet Be2 and castle. Keep your pawns on d4 and e4 side by side as long as you can. | e4 Bg7 Nc3 d6 Nf3 Nf6 Be2 O-O O-O
w | d4 c5 | They hit d4 at once | Push past with d5. It takes space and cramps their knight on b8, which wanted c6. Support it with e4 and c4, then develop calmly. | d5 d6 e4 Nf6 Nc3 g6 Nf3
w | d4 d6 | They play d6 | e4 gives you the full center. Develop Nc3 and Nf3, then Be2 and castle, and make them come to you. | e4 Nf6 Nc3 g6 Nf3 Bg7 Be2 O-O O-O

# Against the queen's pawn, as Black
b | d4 | Meeting 1. d4 | d5 stops them from taking the whole center with e4. After that: Nf6, e6, Be7 and castle, then c5 to hit their d4 pawn. If you never play c5 or e5, you’ll be cramped all game. | d5 c4 e6 Nc3 Nf6 Nf3 Be7
b | d4 d5 c4 | Queen’s Gambit | Hold the center with e6 or c6. After Nf6, Be7 and castling, your freeing move is c5, or taking on c4 first and then c5. Find a good square for your bishop on c8 early, because it’s your problem piece. | e6 Nc3 Nf6 Nf3 Be7 Bg5 O-O e3 h6 Bh4 b6
b | d4 d5 Bf4 | London System | Their bishop left c1, so b2 is loose. Play c5 and Nc6 to hit the center, and Qb6 to hit b2. Don’t just develop quietly, because that’s what the London player wants. | c5 e3 Nc6 Nf3 Nf6 c3 Qb6
b | d4 d5 Nf3 | They wait with Nf3 | Nf6 and e6 is solid, with c5 to come. Bf5 also works while the diagonal is open: get that bishop out before you play e6. | Nf6 Bf4 c5 e3 Nc6 c3 Qb6
b | d4 d5 e3 | They shut in their bishop | Your bishop can go to f5 before you play e6, and theirs can’t get out. If they trade it with Bd3, play c6 next: it covers b5, where their queen would give check and hit b7. Then e6, Nf6, Bd6 and castle. | Bf5 Bd3 Bxd3 Qxd3 c6 Nf3 e6 O-O Nf6
b | d4 d5 Nc3 | They block their c-pawn | Nf6 stops e4. If they play Bf4 next, watch for their knight coming to b5 to hit c7, and answer with a6 or e6 and Bd6 in time. | Nf6 Bf4 e6 e3 Bd6

# King's pawn, as White
w | e4 e5 | Your second and third moves | Nf3 attacks e5 and develops. Then Bc4 looks at f7, or Bb5 leans on the knight that guards e5. Castle within your first six or seven moves and your rook joins on e1. | Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O
w | e4 e5 Nf3 Nc6 Bc4 Bc5 | Italian Game | c3 prepares d4 and gives your bishop a way back to c2. Play d3, castle, Re1, and bring your knight from b1 through d2 to f1 and g3. Push d4 when all of it is ready. | c3 Nf6 d3 d6 O-O O-O Re1 a6 Bb3
w | e4 e5 Nf3 Nc6 Bc4 Nf6 | Italian, Two Knights | d3 guards e4 calmly, then castle and c3. Ng5 hits f7 and wins a pawn, but after d5 they get quick development for it, so only play it if you know what comes next. | d3 Bc5 c3 d6 O-O O-O Re1
w | e4 e5 Nf3 d6 | Philidor Defense | Strike with d4 while they’re passive. Whether they take or guard, you have more space and faster pieces. Develop, castle, and look at f7. | d4 exd4 Nxd4 Nf6 Nc3 Be7 Be2 O-O O-O
w | e4 e5 Nf3 Nf6 | Petrov Defense | Take on e5. When d6 hits your knight, go back to f3. If they grab e4 first, play Qe2: when their knight runs, Nc6 is a discovered check that wins the queen. | Nxe5 d6 Nf3 Nxe4 d4 d5 Bd3
w | e4 e5 Nf3 Nc6 Bb5 a6 | Ruy Lopez | Ba4 keeps the pressure. Castle quickly, put a rook on e1, then c3 and d4. You’re playing a long game: small pressure on e5 that never goes away. | Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3
w | e4 e5 Nf3 Nc6 d4 exd4 | Scotch Game | Take back with the knight and you own more of the center. If they hit your knight with Bc5, Be3 supports it. Then Nc3 or c3, develop and castle. | Nxd4 Nf6 Nxc6 bxc6 Bd3 d5 exd5 cxd5 O-O
w | e4 e5 Nc3 Nf6 | Vienna Game | f4 is the point of this opening: it attacks e5 and opens the f-file. If they take on f4, push e5 and their knight has to run. | f4 d5 fxe5 Nxe4 Nf3 Be7 d4 O-O Bd3
w | e4 e6 | French Defense | d4 takes the center. When d5 comes, trading on d5 gives you an easy open game. Pushing e5 grabs space, but then you have to guard d4 for the rest of the game. | d4 d5 exd5 exd5 Nf3 Nf6 Bd3 Bd6 O-O O-O
w | e4 c6 | Caro-Kann Defense | d4, and when they push d5, e5 takes space. They’ll bring the bishop to f5: develop Nf3, Be2 and castle, and play against it later. Your space leaves their pieces less room. | d4 d5 e5 Bf5 Nf3 e6 Be2 c5 Be3
w | e4 d5 | Scandinavian Defense | Take, and when the queen takes back, Nc3 chases it. That’s a free move for you. Keep that lead: d4, Nf3, Bc4 or Bd2, and castle before they catch up. | exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 c6 Bc4
w | e4 d6 | Pirc and Philidor setups | Take the center with d4 and guard e4 with Nc3. Then Nf3, Be2 and castle. Don’t rush: with this much space, simple developing moves are strong. | d4 Nf6 Nc3 g6 Nf3 Bg7 Be2 O-O O-O
w | e4 g6 | Modern Defense | Take the center with d4 and build behind it: Nc3, Nf3, Be2 and castle. Their bishop on g7 stares at d4, so keep that pawn guarded. | d4 Bg7 Nc3 d6 Nf3 Nf6 Be2 O-O O-O
w | e4 Nf6 | Alekhine Defense | e5 chases the knight, then d4 builds the center. Don’t push too many pawns after that. Nf3 and Be2 keep a small, safe lead. | e5 Nd5 d4 d6 Nf3 Bg4 Be2
w | e4 Nc6 | Nimzowitsch Defense | d4 takes the center. If they hit it with d5, guard e4 with Nc3 or push past with e5. Keep developing and you’ll have more space. | d4 d5 e5 Bf5 c3 e6 Nf3

# Against the king's pawn, as Black
b | e4 e5 Nf3 | They attack e5 | Nc6 guards the pawn and develops. Bring out the bishop and Nf6, castle early, and look for the push d5: if you get it in safely, you’re equal. | Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O
b | e4 e5 Nf3 Nc6 Bc4 | Italian Game | Bc5 or Nf6, then d6 and castle. Give your bishop a square to go back to with a6, so it isn’t trapped by pawns. The push d5 frees your game when it’s guarded. | Bc5 c3 Nf6 d3 d6 O-O O-O Re1 a6
b | e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 | They go for f7 | d5 is the move: it blocks the bishop. After exd5, don’t take back with the knight. Na5 hits the bishop, and you get fast development for one pawn. | d5 exd5 Na5 Bb5+ c6 dxc6 bxc6 Be2 h6 Nf3 e4
b | e4 e5 Nf3 Nc6 Bb5 | Ruy Lopez | a6 asks the bishop where it’s going. Then Nf6, Be7 and castle. With b5 and d6 you hold e5 firmly, and then you can think about d5 or play on the queenside. | a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6
b | e4 e5 Nf3 Nc6 d4 | Scotch Game | Take on d4, and then attack their knight with Bc5 or hit e4 with Nf6. Both win time. Castle quickly, because the center is open. | exd4 Nxd4 Nf6 Nc3 Bb4 Nxc6 bxc6 Bd3 d5
b | e4 e5 Bc4 | They play Bc4 early | Nf6 hits e4 and covers the squares their queen wants. Then c6 and d5 push the bishop back. That takes care of the quick attacks on f7. | Nf6 d3 c6 Nf3 d5 Bb3 Bd6
b | e4 e5 Qh5 | Early queen attack | Guard e5 with Nc6 first. When Bc4 threatens mate on f7, g6 chases the queen, and Nf6 blocks it. Every time you attack that queen you get a free move. | Nc6 Bc4 g6 Qf3 Nf6 Ne2 Bg7
b | e4 e5 d4 | Center Game | Take, and when their queen takes back, Nc6 chases it. Develop fast and castle: you’re ahead in the race. | exd4 Qxd4 Nc6 Qe3 Nf6 Nc3 Bb4 Bd2 O-O
b | e4 e5 f4 | King’s Gambit | d5 is the simplest answer: you hit the center instead of holding on to a pawn. If you do take on f4, play for development, because their king is open too. | d5 exd5 exf4 Nf3 Nf6 Bc4 Nxd5
b | e4 e5 Nc3 | Vienna Game | Nf6, and if they push f4, answer with d5 rather than taking. That opens the center while their king is still in it. | Nf6 f4 d5 fxe5 Nxe4 Nf3 Be7
b | e4 e5 Nf3 d6 d4 | Philidor, they push d4 | Trade on d4 and develop with Nf6, Be7 and castling. You have less space, so trades help you. A rook on e8 leans on their e4 pawn. | exd4 Nxd4 Nf6 Nc3 Be7 Be2 O-O O-O Re8
b | e4 e6 d4 | French Defense | d5 at once. Your structure points at d4, so c5 is your key push in almost every line. Your bishop on c8 is the problem piece: get it out with b6 or by trading it. | d5 Nc3 Nf6 Bg5 Be7 e5 Nfd7
b | e4 e6 d4 d5 e5 | French, they close it | Everything you do hits d4: c5, Nc6 and Qb6. If they have to guard it all game, you’re doing well. Later, f6 breaks up the rest of their center. | c5 c3 Nc6 Nf3 Qb6 a3 Nh6
b | e4 e6 d4 d5 exd5 | French, they trade | Your bishop on c8 is free now, so this is easy to play. Copy good development: Nf6, Bd6, castle, and a rook on the open e-file. | exd5 Nf3 Nf6 Bd3 Bd6 O-O O-O
b | e4 e6 d4 d5 Nc3 | French, main line | Nf6 attacks e4 and makes them decide. If they push e5, your knight goes to d7 and you hit back with c5 as soon as you can. | Nf6 e5 Nfd7 f4 c5 Nf3 Nc6 Be3
b | e4 c6 d4 | Caro-Kann Defense | d5 challenges e4 with a pawn behind it. What makes this better than the French is your bishop on c8: get it to f5 before you play e6. | d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6
b | e4 c6 d4 d5 e5 | Caro-Kann, they push e5 | Bf5 first, then e6. Now your bishop is outside the pawns. Hit d4 with c5, and put a knight on e7 or c6 to lean on it. | Bf5 Nf3 e6 Be2 Ne7 O-O c5
b | e4 c6 d4 d5 exd5 | Caro-Kann, they trade | Take back with the c-pawn. Develop Nc6 and Nf6, get the bishop to g4 or f5, then e6. The half-open c-file is yours for a rook. | cxd5 Bd3 Nc6 c3 Nf6 Bf4 Bg4
b | e4 c6 d4 d5 Nc3 | Caro-Kann, main line | Take on e4 and play Bf5, hitting their knight. When h4 comes, h6 gives the bishop a home on h7. Then Nd7, Nf6, e6 and you’re very solid. | dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7
b | e4 d5 exd5 | Scandinavian Defense | After Qxd5 and Nc3, a5 is a safe home for your queen. Then Nf6, c6 to give it a way back, and your bishop to f5 or g4 before e6. | Qxd5 Nc3 Qa5 d4 Nf6 Nf3 c6 Bc4 Bf5
b | e4 d6 d4 | Pirc Defense | Nf6 makes them guard e4. Then g6, Bg7 and castle. You’ve let them have the center, so you have to hit it with e5 or c5 before it rolls forward. | Nf6 Nc3 g6 Nf3 Bg7 Be2 O-O O-O

# English Opening
w | c4 e5 | English Opening | It’s a Sicilian with an extra move. Nc3, g3 and Bg2 aim everything at d5. Castle, then push b4 or d4 depending on where they put their pieces. | Nc3 Nf6 g3 d5 cxd5 Nxd5 Bg2 Nb6 Nf3
b | c4 | Meeting the English | e5 takes the center they left open. Bring out Nf6 and Nc6, and push d5 if you can take back with a piece. | e5 Nc3 Nf6 g3 d5 cxd5 Nxd5 Bg2 Nb6
`

// One position however you got there: move counters don't matter, and neither does a pawn
// that just moved two squares, unless it can be taken for it.
export const spot = pos => {
  const { board, turn, castling, ep } = pos, taken = ep >= 0 && attackers(pos, ep, turn).some(sq => board[sq].toLowerCase() === 'p')
  return board.map(p => p || '.').join('') + turn + castling + (taken ? ep : '')
}

export const PLAN = PLANS.split('\n').filter(line => /^[wb] \|/.test(line)).map(line => {
  const [as, after, name, idea, moves] = line.split(' | ')
  return { as, after, name, idea, moves }
})

export const reach = moves => moves.split(' ').reduce((pos, san) => play(pos, fromSan(pos, san)), parseFen(START))

// Plans for what can come after these moves.
export const plansAfter = (path, color) => PLAN.filter(({ as, after }) => as === color && path.length && (after + ' ').startsWith(path.join(' ') + ' '))

let index
// The plan for a position you have to move in, if there is one.
export function planAt(pos, color) {
  index ??= new Map(PLAN.map(plan => [plan.as + spot(reach(plan.after)), plan]))
  return index.get(color + spot(pos))
}
