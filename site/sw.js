// Keeps a copy of the page's own files, so the page opens and works without the internet.
// The newest files always come first. A copy is only used when the internet gives nothing.

const BOX = 'art-spectrum-files', FILES = [
  './', 'style.css', 'fonts/dynapuff.woff2', 'fonts/nunito.woff2', 'icon.svg', 'example.svg', 'test.html', 'test', 'pico/sensor.py',
  ...['app', 'areas', 'balloon', 'bands', 'blobs', 'checked', 'color', 'colormap', 'connect', 'crew', 'derive', 'eye', 'files3d', 'find', 'geode', 'grid', 'heic', 'hills', 'letters', 'link', 'marks', 'match', 'mesh', 'names', 'outlines', 'page', 'parts-list', 'pattern', 'photo', 'pictures', 'pieces', 'plates', 'print-set', 'puffy', 'reach', 'readings', 'regions', 'rub', 'rubbing', 'sculpture', 'seek', 'shapemap', 'shelf', 'skin', 'slicers', 'solids', 'sounds', 'spools', 'stage-photo', 'step-blobs', 'step-photo', 'step-print', 'step-rolls', 'step-rub', 'step-shape', 'store', 'surface', 'tile-file', 'tiles', 'trouble', 'unzip', 'version', 'view3d', 'views', 'worker'].map((name) => `js/${name}.js`),
  ...['manifold.js', 'manifold.wasm', 'art.onnx', 'depth.onnx', 'ort.wasm.min.mjs', 'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm', 'heif.mjs', 'mk4.txt'].map((name) => `vendor/${name}`),
];

// An answer that came by way of another address can't open a page, so it gets packed anew.
const plain = async (answer) => (answer.redirected ? new Response(await answer.blob(), { headers: answer.headers }) : answer);

// One that won't load now gets its copy the next time someone uses it.
self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(BOX).then((box) => Promise.all(FILES.map(async (file) => { try { const answer = await fetch(file); if (answer.ok) await box.put(file, await plain(answer)); } catch { /* no internet right now */ } }))));
});
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  e.respondWith((async () => {
    try {
      const answer = await fetch(request);
      if (answer.ok && answer.type === 'basic' && !answer.redirected) { const copy = answer.clone(); e.waitUntil(caches.open(BOX).then((box) => box.put(request.url.split(/[?#]/)[0], copy)).catch(() => {})); }
      return answer;
    } catch (problem) {
      const copy = await caches.match(request, { ignoreSearch: true, ignoreVary: true }).catch(() => null);
      if (copy) return copy;
      throw problem;
    }
  })());
});
