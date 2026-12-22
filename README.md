# Chess Coach

Learn chess from your own games. Bring them in from Chess.com or Lichess, replay the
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
| `js/explain.js` | Turns engine lines into plain sentences |
| `js/engine.js` | Talks to Stockfish |
| `js/chess.js`, `js/pgn.js` | The rules, and reading game files |
| `js/games.js` | Chess.com, Lichess and pasted games |
| `js/store.js` | What's saved on the device, and when practice comes back |
| `js/board.js` | The board |

## Run it

Serve this folder with any static web server and open it. `npm test` runs the tests, which
use the same engine the app ships.

## Put it online

It's a folder of static files, so any host works. On Vercel, `vercel.json` turns the old
build off and a push to `main` updates the site.

## Engine

`engine/` holds [Stockfish.js 19.0.2](https://github.com/nmrugg/stockfish.js) (the lite,
single-threaded build), unchanged apart from its file names, under the GNU GPL v3. See `engine/LICENSE.txt`.
