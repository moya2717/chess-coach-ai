// Keeps the app working with no signal: fresh files when online, the saved ones when not.
const SAVED = 'chess-coach'
const FILES = ['./', 'style.css', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-180.png', 'engine/stockfish.js', 'engine/stockfish.wasm',
  ...['app', 'board', 'chess', 'engine', 'explain', 'games', 'habits', 'lessons', 'library', 'lines', 'pgn', 'plans', 'position', 'reasons', 'review', 'samples', 'stats', 'store'].map(name => `js/${name}.js`)]

self.addEventListener('install', e => e.waitUntil(caches.open(SAVED).then(cache => cache.addAll(FILES)).then(() => skipWaiting())))
self.addEventListener('activate', e => e.waitUntil(clients.claim()))
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return
  e.respondWith(fetch(e.request).then(async answer => {
    if (answer.ok) await caches.open(SAVED).then(cache => cache.put(e.request, answer.clone()))
    return answer
  }).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) || Response.error()))
})
