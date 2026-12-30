// Packs the whole site into one HTML file that works offline with a double-click.
// Run: npm run one-file     Result: dist/art-spectrum.html

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';

const at = (path) => new URL(`../docs/${path}`, import.meta.url);
const base64 = (path) => readFileSync(at(path)).toString('base64');
const inScript = (code) => code.replaceAll('</script', '<\\/script').replaceAll('<!--', '<\\!--');

async function bundle(file, format) {
  const made = await build({
    entryPoints: [at(file).pathname.replace(/^\/([A-Za-z]:)/, '$1')],
    bundle: true, minify: true, write: false, format, target: 'es2022', platform: 'browser', legalComments: 'inline',
    external: ['module', 'node:*'], define: format === 'iife' ? { 'import.meta.url': '"https://localhost/"' } : {}, logLevel: 'error',
  });
  return made.outputFiles[0].text;
}

const pico = [...readFileSync(at('js/app.js'), 'utf8').match(/const PICO = (\[[^\]]+\])/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
const data = {
  wasm: base64('vendor/manifold.wasm'),
  worker: await bundle('js/worker.js', 'iife'),
  pico: pico.map((path) => [path, base64(`pico/${path}`)]),
};
const start = `
const packed = ${JSON.stringify(data)};
const bytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const worker = URL.createObjectURL(new Blob([packed.worker], { type: 'text/javascript' }));
globalThis.ART_SPECTRUM = {
  wasm: bytes(packed.wasm).buffer,
  pico: packed.pico.map(([path, text]) => [path, bytes(text)]),
  worker: () => new Worker(worker),
};`;

const swap = (text, from, to) => {
  if (!text.includes(from)) throw new Error(`docs/index.html or style.css no longer has: ${from}`);
  return text.replace(from, () => to);
};
let css = readFileSync(at('style.css'), 'utf8');
css = swap(css, 'url(fonts/archivo.woff2)', `url(data:font/woff2;base64,${base64('fonts/archivo.woff2')})`);
let html = readFileSync(at('index.html'), 'utf8');
html = swap(html, '<link rel="stylesheet" href="style.css">', `<style>${css}</style>`);
html = swap(html, '<link rel="preload" href="fonts/archivo.woff2" as="font" type="font/woff2" crossorigin>\n', '');
html = swap(html, 'href="icon.svg"', `href="data:image/svg+xml;base64,${base64('icon.svg')}"`);
for (const part of ['sensor-foot', 'sensor-foot-lid']) html = swap(html, `href="parts/${part}.stl" download`, `href="data:model/stl;base64,${base64(`parts/${part}.stl`)}" download="${part}.stl"`);
html = swap(html, '<script type="module" src="js/app.js"></script>', `<script>${inScript(start)}</script>\n<script type="module">${inScript(await bundle('js/app.js', 'esm'))}</script>`);

const out = new URL('../dist/', import.meta.url);
mkdirSync(out, { recursive: true });
writeFileSync(new URL('art-spectrum.html', out), html);
console.log(`dist/art-spectrum.html, ${(html.length / 1e6).toFixed(1)} MB`);
