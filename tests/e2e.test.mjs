// Pruebas de punta a punta: app construida (public/) + emuladores de Firestore y Auth.
// Correr con: npm run test:e2e
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, getDocs, collection, updateDoc, deleteDoc } from 'firebase/firestore';
import { servir } from '../scripts/servir.mjs';
import { fechaLocal } from '../src/listas.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const DUENO = 'dueno@test.cl';
const URL0 = 'http://127.0.0.1:5173/';
const S25 = '2026-11-25_ensayo', S27 = '2026-11-27_ensayo';
const BB = 'BB0000000000000000bb', BC = 'BC0000000000000000cc';
const EXTRA = '2026-11-29_ensayo';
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
// Entra como profesor y espera a que la app tenga sus datos completos.
async function entrar(ctx, email = DUENO) {
  const p = await profesor(ctx, email);
  await p.waitForSelector('#app-profesor:not([hidden])');
  await p.waitForFunction(() => document.querySelector('#sync').textContent.includes('Guardado'));
  return p;
}
async function conDb(fn) { let r; await env.withSecurityRulesDisabled(async (ctx) => { r = await fn(ctx.firestore()); }); return r; }
async function esperarQue(fn, ms = 15000) {
  const t = Date.now();
  for (;;) {
    const r = await fn();
    if (r) return r;
    if (Date.now() - t > ms) throw new Error('timeout esperando el emulador');
    await new Promise((res) => setTimeout(res, 200));
  }
}

test('al entrar el dueño, los datos antiguos pasan a Auqakuna', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await entrar(ctx);
  const r = await esperarQue(() => conDb(async (db) => {
    const cfg = (await getDoc(doc(db, 'config/main'))).data();
    if (!cfg || cfg.esquema !== 2) return null;
    const bloques = await getDocs(collection(db, 'bloques'));
    const bail = await getDocs(collection(db, 'bailarines'));
    const listas = await getDocs(collection(db, 'listas'));
    return { bloques: bloques.docs.map((d) => ({ id: d.id, ...d.data() })), bail: bail.docs.map((d) => d.data()), listas: listas.docs.map((d) => d.data()) };
  }));
  assert.equal(r.bloques.length, 1);
  assert.equal(r.bloques[0].nombre, 'Auqakuna');
  assert.ok(r.bail.every((x) => x.bloque === r.bloques[0].id));
  assert.ok(r.listas.every((x) => x.bloques.length === 1 && x.bloques[0] === r.bloques[0].id));
  await ctx.close();
});


test('el profesor marca asistencia y motivo, y se guarda', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await entrar(ctx);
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

test('una cuenta de guía sin bloque asignado no entra', async () => {
  await conDb((db) => setDoc(doc(db, 'profesores/sinbloque@t.cl'), { nombre: 'Sin bloque', rol: 'guia' }));
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await profesor(ctx, 'sinbloque@t.cl');
  await p.waitForSelector('#googleErr:not([hidden])');
  assert.match(await p.textContent('#googleErr'), /no tiene un bloque asignado/);
  assert.equal(await p.isVisible('#app-profesor'), false);
  await ctx.close();
});

test('la guía ve en la lista solo a los bailarines de su bloque', async () => {
  await conDb(async (db) => {
    const au = (await getDocs(collection(db, 'bloques'))).docs.find((d) => d.data().nombre === 'Auqakuna').id;
    await setDoc(doc(db, `bloques/${BB}`), { nombre: 'Sumaqwarmi', color: '#7B3FA6', logo: '', orden: 1 });
    await setDoc(doc(db, 'bailarines/CCCC4444'), { name: 'Camila Rojas', bloque: BB, activo: true, alta: '2026-07-01', registros: {} });
    await updateDoc(doc(db, `listas/${S27}`), { bloques: [au, BB] });
    await setDoc(doc(db, 'profesores/guia@t.cl'), { nombre: 'Lucía', rol: 'guia', bloque: BB });
  });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await entrar(ctx, 'guia@t.cl');
  await p.click(`[data-sess="${S27}"]`);
  await p.waitForSelector('li.row:has-text("Camila Rojas")');
  const nombres = await p.locator('li.row .n').allTextContents();
  assert.deepEqual(nombres, ['Camila Rojas']);
  await fila(p, 'Camila Rojas').locator('button[data-v="P"]').click();
  await esperarFicha('CCCC4444', (f) => f.registros[S27]?.e === 'P');
  await p.screenshot({ path: `${FOTOS}/e2e-guia.png` });
  await ctx.close();
});

async function abrirLista(p, sid) {
  await p.click(`[data-sess="${sid}"]`);
  await p.waitForSelector(`[data-sess="${sid}"][aria-pressed="true"]`);
}
const nombresVisibles = (p) => p.locator('li.row .n').allTextContents();

test('el administrador crea un ensayo extra solo para Sumaqwarmi', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await entrar(ctx);
  await p.click('[data-act="nueva"]');
  await p.fill('#nOtra', '2026-11-29');
  await p.click('[data-act="nOtra"]');
  await p.click('[data-nb="*"]');
  await p.click(`[data-nb="${BB}"]`);
  await p.click('[data-act="nCrear"]');
  await p.waitForSelector(`[data-sess="${EXTRA}"][aria-pressed="true"]`);
  assert.deepEqual(await nombresVisibles(p), ['Camila Rojas']);
  const l = await esperarQue(() => conDb(async (db) => (await getDoc(doc(db, `listas/${EXTRA}`))).data()));
  assert.deepEqual(l.bloques, [BB]);
  await ctx.close();
});

test('en un ensayo conjunto el administrador ve un grupo por bloque y puede filtrar', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await entrar(ctx);
  await abrirLista(p, S27);
  const grupos = await p.locator('.gh').allTextContents();
  assert.equal(grupos.length, 2);
  assert.match(grupos[0], /Auqakuna.*de 2 marcados/);
  assert.match(grupos[1], /Sumaqwarmi.*de 1 marcados/);
  await p.click(`[data-bf="${BB}"]`);
  assert.deepEqual(await nombresVisibles(p), ['Camila Rojas']);
  await ctx.close();
});

test('la guía solo edita las actividades de su bloque y crea las suyas', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await entrar(ctx, 'guia@t.cl');
  await p.waitForFunction(() => /Ves solo a Sumaqwarmi/.test(document.querySelector('#pillBloque').textContent));
  await abrirLista(p, S27);
  await p.click('#opts summary');
  assert.equal(await p.isVisible('#movBox'), false);
  assert.equal(await p.isVisible('#delBtn'), false);
  assert.equal(await p.isVisible('#nota'), false);
  await abrirLista(p, EXTRA);
  assert.equal(await p.isVisible('#movBox'), true);
  assert.equal(await p.isVisible('#delBtn'), true);
  await p.click('[data-act="nueva"]');
  assert.equal(await p.isDisabled(`[data-nb="${BB}"]`), true);
  assert.equal(await p.locator('[data-nb]').count(), 1);
  await p.fill('#nOtra', '2026-11-30');
  await p.click('[data-act="nOtra"]');
  await p.click('[data-act="nCrear"]');
  const creada = await esperarQue(() => conDb(async (db) =>
    (await getDocs(collection(db, 'listas'))).docs.find((d) => d.id.startsWith('2026-11-30_ensayo'))));
  assert.deepEqual(creada.data().bloques, [BB]);
  await ctx.close();
});

test('el administrador agrega bloques a una actividad y no puede quitar uno con marcas', async () => {
  await conDb((db) => setDoc(doc(db, `bloques/${BC}`), { nombre: 'Alkamari', color: '#16756A', logo: '', orden: 2 }));
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await entrar(ctx);
  await abrirLista(p, EXTRA);
  await p.click('#opts summary');
  await p.click(`[data-conv="${BC}"]`);
  await esperarQue(() => conDb(async (db) => (await getDoc(doc(db, `listas/${EXTRA}`))).data().bloques.length === 2));
  await fila(p, 'Camila Rojas').locator('button[data-v="P"]').click();
  await esperarFicha('CCCC4444', (f) => f.registros[EXTRA]?.e === 'P');
  await p.click(`[data-conv="${BB}"]`);
  await p.waitForSelector('#toast:not([hidden])');
  assert.match(await p.textContent('#toast'), /ya tiene marcas/);
  const l = await conDb(async (db) => (await getDoc(doc(db, `listas/${EXTRA}`))).data());
  assert.deepEqual(l.bloques.sort(), [BB, BC].sort());
  await ctx.close();
});

test('al abrir, el administrador ve la actividad de hoy', async () => {
  const hoy = fechaLocal();
  await conDb(async (db) => {
    const au = (await getDocs(collection(db, 'bloques'))).docs.find((d) => d.data().nombre === 'Auqakuna').id;
    await setDoc(doc(db, `listas/${hoy}_ensayo`), { fecha: hoy, tipo: 'ensayo', bloques: [au, BB], titulo: '', nota: '', by: {}, updatedAt: 'a' });
  });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await entrar(ctx);
  await p.waitForSelector(`[data-sess="${hoy}_ensayo"][aria-pressed="true"]`, { timeout: 8000 });
  await p.screenshot({ path: `${FOTOS}/e2e-admin-hoy.png` });
  await ctx.close();
});

const filaRoster = (p, b, nombre) => p.locator(`#rosterList li.rrow[data-bloque="${b}"]`, { hasText: nombre });
async function fichaPorNombre(nombre) {
  return conDb(async (db) => (await getDocs(collection(db, 'bailarines'))).docs.map((d) => ({ id: d.id, ...d.data() })).find((x) => x.name === nombre));
}

test('el administrador agrega un bailarín a Alkamari y luego lo cambia de bloque', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await entrar(ctx);
  await p.click('[data-tab="bailarines"]');
  await p.waitForSelector(`#addBloque option[value="${BC}"]`, { state: 'attached' });
  await p.fill('#addName', 'Hugo Condori');
  await p.selectOption('#addBloque', BC);
  await p.click('#addForm button[type="submit"]');
  await filaRoster(p, BC, 'Hugo Condori').waitFor();
  assert.equal((await esperarQue(() => fichaPorNombre('Hugo Condori'))).bloque, BC);
  await filaRoster(p, BC, 'Hugo Condori').locator('[data-act="edit"]').click();
  await p.selectOption('.e-bloque', BB);
  await p.click('[data-act="save"]');
  await filaRoster(p, BB, 'Hugo Condori').waitFor();
  await esperarQue(async () => (await fichaPorNombre('Hugo Condori')).bloque === BB);
  await ctx.close();
});

test('la guía agrega bailarines a su bloque y no ve el cálculo ni el respaldo', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await entrar(ctx, 'guia@t.cl');
  await p.click('[data-tab="bailarines"]');
  assert.equal(await p.isVisible('#addBloque'), false);
  assert.equal(await p.isVisible('#secCalculo'), false);
  assert.equal(await p.isVisible('#secRespaldo'), false);
  await p.fill('#addName', 'Gabriela Flores');
  await p.click('#addForm button[type="submit"]');
  await filaRoster(p, BB, 'Gabriela Flores').waitFor();
  assert.equal((await esperarQue(() => fichaPorNombre('Gabriela Flores'))).bloque, BB);
  const nombres = await p.locator('#rosterList li.rrow b').allTextContents();
  assert.ok(nombres.every((n) => !['Ana Pérez', 'Beto Soto'].includes(n)));
  await ctx.close();
});

test('el panel muestra la asistencia por bloque y el Excel trae la columna Bloque', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
  const p = await entrar(ctx);
  await p.click('[data-tab="panel"]');
  await p.waitForFunction(() => document.querySelectorAll('#pBloque option').length === 4);
  assert.match(await p.textContent('#v-panel'), /Por bloque/);
  assert.match(await p.textContent('#v-panel'), /Sumaqwarmi/);
  await p.selectOption('#pBloque', BB);
  assert.doesNotMatch(await p.textContent('#v-panel .rk'), /Ana Pérez/);
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-act="csv"]')]);
  const csv = readFileSync(await dl.path(), 'utf8');
  assert.match(csv.split('\n')[0], /"Bloque"/);
  assert.match(csv, /"Camila Rojas";"Sumaqwarmi"/);
  await ctx.close();
});

const leerDoc = (ruta) => conDb(async (db) => { const s = await getDoc(doc(db, ruta)); return s.exists() ? s.data() : null; });
async function abrirBloques(p) {
  await p.click('[data-tab="bloques"]');
  await p.waitForFunction(() => document.querySelectorAll('#v-bloques [data-eb]').length >= 3);
}

test('el administrador sube el logo de Sumaqwarmi y le cambia el color', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await entrar(ctx);
  await abrirBloques(p);
  await p.click(`[data-eb="${BB}"]`);
  await p.setInputFiles('#logoIn', 'static/icono-192.png');
  await p.waitForSelector('#hojaBloque img.lg.xl');
  await p.click('[data-col="#2F5BB7"]');
  await p.click('[data-act="bGuardar"]');
  const b = await esperarQue(async () => { const d = await leerDoc(`bloques/${BB}`); return d && d.color === '#2F5BB7' ? d : null; });
  assert.match(b.logo, /^data:image\/png;base64,/);
  await p.click('[data-tab="lista"]');
  await abrirLista(p, S27);
  await p.waitForSelector('.gh img.lg');
  await ctx.close();
});

test('un logo de foto grande y con mucho detalle se guarda igual', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await entrar(ctx);
  const b64 = await p.evaluate(() => {
    const c = document.createElement('canvas'); c.width = c.height = 1200;
    const x = c.getContext('2d'), img = x.createImageData(1200, 1200);
    for (let i = 0; i < img.data.length; i++) img.data[i] = (Math.random() * 256) | 0;
    x.putImageData(img, 0, 0);
    return c.toDataURL('image/png').split(',')[1];
  });
  await abrirBloques(p);
  await p.click(`[data-eb="${BC}"]`);
  await p.setInputFiles('#logoIn', { name: 'ruido.png', mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') });
  await p.waitForSelector('#hojaBloque img.lg.xl');
  await p.click('[data-act="bGuardar"]');
  const b = await esperarQue(async () => { const d = await leerDoc(`bloques/${BC}`); return d && d.logo ? d : null; });
  assert.match(b.logo, /^data:image\/(png|jpeg);base64,/);
  assert.ok(b.logo.length <= 200000, String(b.logo.length));
  await ctx.close();
});

test('asignar el guía de Alkamari crea su perfil y cambiarlo borra el anterior', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await entrar(ctx);
  await abrirBloques(p);
  await p.click(`[data-eb="${BC}"]`);
  await p.fill('#bGuiaCorreo', 'Guia2@t.cl');
  await p.fill('#bGuiaNombre', 'Pablo');
  await p.click('[data-act="bGuardar"]');
  const g = await esperarQue(() => leerDoc('profesores/guia2@t.cl'));
  assert.equal(g.rol, 'guia');
  assert.equal(g.bloque, BC);
  await p.waitForSelector('#hojaBloque', { state: 'hidden' });
  await p.click(`[data-eb="${BC}"]`);
  assert.equal(await p.inputValue('#bGuiaCorreo'), 'guia2@t.cl');
  await p.fill('#bGuiaCorreo', 'guia3@t.cl');
  await p.click('[data-act="bGuardar"]');
  await esperarQue(() => leerDoc('profesores/guia3@t.cl'));
  await esperarQue(async () => (await leerDoc('profesores/guia2@t.cl')) === null);
  await ctx.close();
});

test('mover un bailarín, crear un bloque y eliminar solo uno vacío', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await entrar(ctx);
  await abrirBloques(p);
  await p.click(`[data-eb="${BB}"]`);
  const hugo = await fichaPorNombre('Hugo Condori');
  await p.selectOption(`[data-mv="${hugo.id}"]`, BC);
  await esperarQue(async () => (await fichaPorNombre('Hugo Condori')).bloque === BC);
  assert.equal(await p.locator('[data-act="bEliminar"]').count(), 0);
  await p.click('[data-act="bCerrar"]');
  await p.click('[data-act="bNuevo"]');
  await p.fill('#bNombre', 'Prueba');
  await p.click('[data-act="bGuardar"]');
  await p.waitForSelector('#v-bloques .bc:has-text("Prueba")');
  await p.locator('#v-bloques .bc', { hasText: 'Prueba' }).locator('[data-eb]').click();
  await p.click('[data-act="bEliminar"]');
  await p.click('[data-act="bEliminar"]');
  await p.waitForSelector('#v-bloques .bc:has-text("Prueba")', { state: 'detached' });
  const nombres = await conDb(async (db) => (await getDocs(collection(db, 'bloques'))).docs.map((d) => d.data().nombre));
  assert.ok(!nombres.includes('Prueba'));
  await ctx.close();
});

test('agregar y quitar un administrador', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await entrar(ctx);
  await abrirBloques(p);
  await p.fill('#adminCorreo', 'admin3@t.cl');
  await p.fill('#adminNombre', 'Rosa');
  await p.click('#adminForm button[type="submit"]');
  assert.equal((await esperarQue(() => leerDoc('profesores/admin3@t.cl'))).rol, 'admin');
  await p.click('[data-quitaradmin="admin3@t.cl"]');
  await p.click('[data-quitaradmin="admin3@t.cl"]');
  await esperarQue(async () => (await leerDoc('profesores/admin3@t.cl')) === null);
  await ctx.close();
});

test('no se anota como guía a un administrador, a uno mismo ni al guía de otro bloque', async () => {
  await conDb((db) => setDoc(doc(db, 'profesores/admin4@t.cl'), { nombre: 'Rosa', rol: 'admin' }));
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await entrar(ctx);
  await abrirBloques(p);
  await p.click(`[data-eb="${BC}"]`);
  const intentar = async (correo, texto) => {
    await p.evaluate(() => { document.querySelector('#toast').hidden = true; });
    await p.fill('#bSubCorreo', correo);
    await p.click('[data-act="bGuardar"]');
    await p.waitForFunction((t) => { const el = document.querySelector('#toast'); return !el.hidden && el.textContent.includes(t); }, texto);
  };
  await intentar('admin4@t.cl', 'quítala de Administradores');
  await intentar(DUENO, 'Tu cuenta ya es de administrador');
  await intentar('guia@t.cl', 'ya es guía de Sumaqwarmi');
  assert.equal(await p.isVisible('#hojaBloque'), true);
  assert.equal((await leerDoc('profesores/admin4@t.cl')).rol, 'admin');
  assert.equal((await leerDoc('profesores/guia@t.cl')).bloque, BB);
  assert.equal(await leerDoc(`profesores/${DUENO}`), null);
  await ctx.close();
});

test('el dueño anotado como guía de un bloque sigue entrando como administrador', async () => {
  await conDb((db) => setDoc(doc(db, `profesores/${DUENO}`), { nombre: 'Dueño', rol: 'guia', bloque: BB }));
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await entrar(ctx);
  assert.equal(await p.isVisible('.tab[data-tab="bloques"]'), true);
  assert.equal(await p.isVisible('#pillBloque'), false);
  await ctx.close();
  await conDb((db) => deleteDoc(doc(db, `profesores/${DUENO}`)));
});
