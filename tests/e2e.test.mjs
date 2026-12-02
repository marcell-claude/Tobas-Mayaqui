// Pruebas de punta a punta: app construida (public/) + emuladores de Firestore y Auth.
// Correr con: npm run test:e2e
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc } from 'firebase/firestore';
import { servir } from '../scripts/servir.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const DUENO = 'dueno@test.cl';
const URL0 = 'http://127.0.0.1:5173/';
const S25 = '2026-11-25_ensayo', S27 = '2026-11-27_ensayo';
const FOTOS = '.superpowers/shots';
let env, srv, browser;

before(async () => {
  mkdirSync(FOTOS, { recursive: true });
  env = await initializeTestEnvironment({
    projectId: 'demo-tobas',
    firestore: { host: '127.0.0.1', port: 8080, rules: readFileSync('firestore.rules', 'utf8').replaceAll('__CORREO_DUENO__', DUENO) }
  });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'bailarines/AAAA2222'), { name: 'Ana Pérez', cat: '', alta: '2026-07-01', activo: true, registros: { [S25]: { e: 'P' }, [S27]: { e: 'J', m: 'Enferma' } } });
    await setDoc(doc(db, 'bailarines/BBBB3333'), { name: 'Beto Soto', cat: '', alta: '2026-07-01', activo: true, registros: { [S25]: { e: 'F' } } });
    await setDoc(doc(db, `listas/${S25}`), { fecha: '2026-11-25', tipo: 'ensayo', titulo: '', nota: '', by: {}, updatedAt: '2026-11-25T22:00:00Z' });
    await setDoc(doc(db, `listas/${S27}`), { fecha: '2026-11-27', tipo: 'ensayo', titulo: '', nota: '', by: {}, updatedAt: '2026-11-27T22:00:00Z' });
    await setDoc(doc(db, 'config/main'), { minimo: 75, justifOk: true });
  });
  srv = await servir('public', 5173);
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  srv?.close();
  await env?.cleanup();
});

async function leerFicha(c) {
  let r;
  await env.withSecurityRulesDisabled(async (ctx) => { r = (await getDoc(doc(ctx.firestore(), 'bailarines', c))).data(); });
  return r;
}
async function esperarFicha(c, cond, ms = 15000) {
  const t = Date.now();
  for (;;) {
    const f = await leerFicha(c);
    if (f && cond(f)) return f;
    if (Date.now() - t > ms) throw new Error('timeout esperando la ficha ' + c + ': ' + JSON.stringify(f));
    await new Promise((r) => setTimeout(r, 200));
  }
}
async function profesor(ctx, email = DUENO, q = '?nosw') {
  const p = await ctx.newPage();
  await p.goto(URL0 + q);
  await p.waitForSelector('#pantalla-inicio:not([hidden]), #app-profesor:not([hidden])');
  if (await p.isVisible('#pantalla-inicio')) await p.evaluate((e) => window.__entrarPrueba(e), email);
  return p;
}
const fila = (p, nombre) => p.locator('li.row', { hasText: nombre });

test('el profesor marca asistencia y motivo, y se guarda', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await profesor(ctx);
  await p.waitForSelector('#app-profesor:not([hidden])');
  await p.click(`[data-sess="${S27}"]`);
  await fila(p, 'Beto Soto').locator('button[data-v="T"]').click();
  await esperarFicha('BBBB3333', (f) => f.registros[S27]?.e === 'T');
  await fila(p, 'Beto Soto').locator('[data-act="expand"]').click();
  await p.fill('input.motivo', 'Llegó desde el trabajo');
  await p.press('input.motivo', 'Enter');
  const f = await esperarFicha('BBBB3333', (f) => f.registros[S27]?.m === 'Llegó desde el trabajo');
  assert.deepEqual(f.registros[S27], { e: 'T', m: 'Llegó desde el trabajo' });
  assert.match(await p.textContent('#sumTxt'), /2 de 2/);
  await p.screenshot({ path: `${FOTOS}/e2e-lista.png` });
  await ctx.close();
});

test('el estudiante ve solo su asistencia con su código', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  await p.goto(URL0 + '?nosw');
  await p.waitForSelector('#pantalla-inicio:not([hidden])');
  await p.fill('#codigo', 'zzzz9999');
  await p.click('#codigoBtn');
  await p.waitForSelector('#codigoErr:not([hidden])');
  assert.match(await p.textContent('#codigoErr'), /no encontrado/);
  await p.fill('#codigo', 'bbbb 3333');
  await p.click('#codigoBtn');
  await p.waitForSelector('#pantalla-estudiante:not([hidden])');
  const txt = await p.textContent('#pantalla-estudiante');
  assert.match(txt, /Beto Soto/);
  assert.match(txt, /Llegó desde el trabajo/);
  assert.match(txt, /50%/);
  assert.doesNotMatch(txt, /Ana Pérez|Enferma/);
  await p.screenshot({ path: `${FOTOS}/e2e-estudiante.png`, fullPage: true });
  // Recordado al volver a abrir
  await p.reload();
  await p.waitForSelector('#pantalla-estudiante:not([hidden])');
  await p.click('[data-est="salir"]');
  await p.waitForSelector('#pantalla-inicio:not([hidden])');
  await ctx.close();
});

test('una cuenta de Google que no es de profesor no entra', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await profesor(ctx, 'intruso@test.cl');
  await p.waitForSelector('#googleErr:not([hidden])');
  assert.match(await p.textContent('#googleErr'), /no está autorizada/);
  assert.equal(await p.isVisible('#app-profesor'), false);
  await ctx.close();
});

test('sin señal: la marca queda en el teléfono y se sube al volver', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await profesor(ctx, DUENO, '');
  await p.waitForSelector('#app-profesor:not([hidden])');
  await p.evaluate(() => navigator.serviceWorker.ready);
  await p.reload();
  await p.waitForSelector('#app-profesor:not([hidden])');
  await p.click(`[data-sess="${S27}"]`);
  await ctx.setOffline(true);
  await fila(p, 'Ana Pérez').locator('button[data-v="P"]').click();
  await p.waitForFunction(() => document.querySelector('#sync').textContent.includes('Sin conexión'));
  await p.waitForSelector('li.row:has-text("Ana Pérez") button[data-v="P"][aria-pressed="true"]');
  await p.waitForTimeout(500);
  await p.reload();
  await p.waitForSelector('#app-profesor:not([hidden])');
  await p.click(`[data-sess="${S27}"]`);
  await p.waitForSelector('li.row:has-text("Ana Pérez") button[data-v="P"][aria-pressed="true"]');
  await p.screenshot({ path: `${FOTOS}/e2e-sin-senal.png` });
  assert.equal((await leerFicha('AAAA2222')).registros[S27].e, 'J');
  await ctx.setOffline(false);
  const f = await esperarFicha('AAAA2222', (f) => f.registros[S27]?.e === 'P', 30000);
  assert.equal(f.registros[S27].m, 'Enferma');
  await ctx.close();
});
