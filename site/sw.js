// Keeps a copy of the page's own files, so the page opens and works without the internet.
// The newest files always come first. A copy is only used when the internet gives nothing, or
// takes too long.

const BOX = 'art-spectrum-files', FILES = [
  './', 'style.css', 'fonts/dynapuff.woff2', 'fonts/nunito.woff2', 'icon.svg', 'example.svg', 'test.html', 'test', 'pico/sensor.py',
  ...['app', 'areas', 'balloon', 'bands', 'blobs', 'checked', 'color', 'colormap', 'connect', 'crew', 'derive', 'eye', 'files3d', 'find', 'geode', 'grid', 'heic', 'hills', 'letters', 'link', 'marks', 'match', 'mesh', 'names', 'outlines', 'page', 'parts-list', 'pattern', 'photo', 'pictures', 'pieces', 'plates', 'print-set', 'puffy', 'reach', 'readings', 'regions', 'rub', 'rubbing', 'sculpture', 'seek', 'shapemap', 'shelf', 'skin', 'slicers', 'solids', 'sounds', 'spools', 'stage-photo', 'step-blobs', 'step-photo', 'step-print', 'step-rolls', 'step-rub', 'step-shape', 'store', 'surface', 'tile-file', 'tiles', 'trouble', 'unzip', 'version', 'view3d', 'views', 'worker'].map((name) => `js/${name}.js`),
  ...['manifold.js', 'manifold.wasm', 'art.onnx', 'depth.onnx', 'ort.wasm.min.mjs', 'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm', 'heif.mjs', 'mk4.txt'].map((name) => `vendor/${name}`),
];

// How long to wait for the internet when there is a copy: for the page itself, and for its files.
// A connection can be there and still bring nothing. When one of them took too long, the rest
// comes from the copies for a while, or the page would wait again for every single file.
const PAGE = 4000, FILE = 10000, A_WHILE = 30000;
let slow = 0;

// An answer that came by way of another address can't open a page, so it gets packed anew.
const plain = async (answer) => (answer.redirected ? new Response(await answer.blob(), { headers: answer.headers }) : answer);

// One that won't load now gets its copy the next time someone uses it. This never calls
// `skipWaiting`: pushing the one before it aside while the page was loading made the browser lose
// requests, and the page waited for them forever. So a new one waits until the page is closed.
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(BOX).then((box) => Promise.all(FILES.map(async (file) => { try { const answer = await fetch(file); if (answer.ok) await box.put(file, await plain(answer)); } catch { /* no internet right now */ } }))));
});
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

// Puts an answer with the copies, unless the same one is there already.
async function keep(request, answer, copy) {
  const mark = answer.headers.get('etag');
  if (!answer.ok || answer.type !== 'basic' || answer.redirected || (mark && mark === copy?.headers.get('etag'))) return;
  const own = answer.clone();       // right away, before the page reads it
  await (await caches.open(BOX)).put(request.url.split(/[?#]/)[0], own);
}

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  e.respondWith((async () => {
    const opens = request.mode === 'navigate', found = caches.match(request, { ignoreSearch: true, ignoreVary: true }).catch(() => null);
    if (!opens && Date.now() < slow) { const copy = await found; if (copy) return copy; }
    const load = fetch(request);
    load.catch(() => {});           // the lines below deal with that
    const copy = await found;
    e.waitUntil(load.then((answer) => keep(request, answer, copy)).catch(() => {}));
    if (!copy) return load;
    const answer = await Promise.race([load, new Promise((done) => setTimeout(done, opens ? PAGE : FILE))]).catch(() => null);
    if (answer?.status < 500) return answer;
    slow = Date.now() + A_WHILE;
    return copy;
  })());
});
