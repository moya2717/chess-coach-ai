# Chess Coach

Learn chess from your own games. Bring your whole history in from Chess.com or Lichess, replay the
moments that cost you most, find the better move yourself, and see why.

Everything runs in the browser. There is no server, no account and no tracking. Your games
stay on your device, and so does the engine. The app only contacts Chess.com or Lichess,
to fetch the games of the username you type.

## How it's put together

Plain JavaScript, no build step and no packages to install.

| File | What it does |
| --- | --- |
| `js/app.js` | The screens |
| `js/review.js` | Goes through a game and picks the moments worth learning from |
| `js/explain.js` | Says what went wrong, what was better, what separates the two lines and what to look for |
| `js/lines.js` | Reads a line of moves: where it settles, what it wins, the idea behind it |
| `js/reasons.js`, `js/position.js` | Why one position is easier to play when no piece has fallen |
| `js/library.js` | Analyzes your whole history once, then only new games |
| `js/stats.js` | What your history says about you |
| `js/engine.js` | Talks to Stockfish |
| `js/chess.js`, `js/pgn.js` | The rules, and reading game files |
| `js/games.js` | Chess.com, Lichess and pasted games |
| `js/store.js` | What's saved on the device, and when practice comes back |
| `js/board.js` | The board |

## What the coach can and can't know

Scores come from Stockfish. Every sentence is read off the board or the engine's lines,
and the app says so when it can't name a clear reason. No chess coach has checked the
wording.

Games, reviews and practice live in the browser's database. A backup is one file with all
of it, so a computer can do the long first analysis and hand the result to a phone.

## Run it

Serve this folder with any static web server and open it. `npm test` runs the tests, which
use the same engine the app ships.

## Put it online

It's a folder of static files, so any host works. On Vercel, `vercel.json` turns the old
build off and a push to `main` updates the site.

## Engine

`engine/` holds [Stockfish.js 19.0.2](https://github.com/nmrugg/stockfish.js) (the lite,
single-threaded build), unchanged apart from its file names, under the GNU GPL v3. See `engine/LICENSE.txt`.
