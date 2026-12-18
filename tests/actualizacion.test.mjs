// Publicar una versión nueva: un teléfono que ya tiene la app instalada (con el service worker de la
// versión anterior) debe usar el código nuevo desde la primera apertura, no una copia vieja guardada.
// Necesita public/ construido (npm run build) y Playwright.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, appendFileSync, cpSync, rmSync, renameSync, readdirSync, statSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { servir } from '../scripts/servir.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const PUERTO = 5174;
const URL0 = `http://127.0.0.1:${PUERTO}/`;
const MARCA = '/*version-anterior*/';

function listar(dir, base = '') {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f), r = base ? base + '/' + f : f;
    return statSync(p).isDirectory() ? listar(p, r) : [r];
  });
}

// Arma una "versión anterior" a partir de public/: otro número de versión y otro contenido en el código.
function versionAnterior() {
  const dir = mkdtempSync(join(tmpdir(), 'tm-anterior-'));
  cpSync('public', dir, { recursive: true });
  const nueva = readFileSync('public/sw.js', 'utf8').match(/'tm-([0-9a-f]{10})'/)[1], vieja = '0000000000';
  const entrada = readFileSync('public/index.html', 'utf8').match(/<script type="module" src="([^"?]+)/)[1];
  appendFileSync(join(dir, entrada), '\n' + MARCA);
  for (const f of listar(dir)) if (f.includes(nueva)) renameSync(join(dir, f), join(dir, f.replaceAll(nueva, vieja)));
  for (const f of ['index.html', 'sw.js']) writeFileSync(join(dir, f), readFileSync(join(dir, f), 'utf8').replaceAll(nueva, vieja));
  return dir;
}
function apagar(srv) { srv.close(); srv.closeAllConnections(); }

test('al publicar una versión nueva, la app instalada usa el código nuevo desde la primera apertura', async () => {
  const anterior = versionAnterior();
  const b = await chromium.launch();
  let srv;
  try {
    const p = await (await b.newContext()).newPage();
    srv = await servir(anterior, PUERTO);
    await p.goto(URL0);
    await p.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 15000 });
    await p.reload();
    apagar(srv);
    srv = await servir('public', PUERTO);
    const codigos = [];
    p.on('response', async (r) => {
      if (r.request().resourceType() === 'script' && /\/app[^/]*\.js$/.test(new URL(r.url()).pathname)) codigos.push(await r.text());
    });
    await p.goto(URL0);
    await p.waitForFunction(() => document.readyState === 'complete');
    for (let i = 0; i < 50 && !codigos.length; i++) await new Promise((r) => setTimeout(r, 100));
    assert.equal(codigos.length, 1, 'la página no pidió el código de la app');
    assert.ok(!codigos[0].includes(MARCA), 'la primera apertura usó el código guardado de la versión anterior');
  } finally {
    if (srv) apagar(srv);
    await b.close();
    rmSync(anterior, { recursive: true, force: true });
  }
});
