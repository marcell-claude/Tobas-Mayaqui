import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, collection } from 'firebase/firestore';
import { crearDatos, leerEstudiante } from '../src/datos.js';

const DUENO = 'dueno@test.cl';
const S1 = '2026-11-01_ensayo', S2 = '2026-11-03_ensayo', S3 = '2026-11-05_presentacion';
let env, db, datos, estado, parar;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-tobas',
    firestore: { host: '127.0.0.1', port: 8080, rules: readFileSync('firestore.rules', 'utf8').replaceAll('__CORREO_DUENO__', DUENO) }
  });
});
after(async () => { if (parar) parar(); await env.cleanup(); });
beforeEach(async () => {
  if (parar) parar();
  await env.clearFirestore();
  db = env.authenticatedContext('dueno', { email: DUENO, email_verified: true }).firestore();
  datos = crearDatos(db);
  estado = null;
  parar = datos.suscribir((e) => { estado = e; }, (err) => { console.error('suscripción:', err.message); });
});

async function esperar(cond, ms = 5000) {
  const t = Date.now();
  while (!(estado && cond(estado))) {
    if (Date.now() - t > ms) throw new Error('timeout esperando estado');
    await new Promise((r) => setTimeout(r, 25));
  }
  return estado;
}
async function ficha(c) { return (await getDoc(doc(db, 'bailarines', c))).data(); }

test('agregar bailarines genera códigos y aparecen en el estado', async () => {
  const cods = await datos.agregarBailarines([{ name: 'Ana', cat: '' }, { name: 'Beto', cat: 'Jóvenes' }]);
  assert.equal(cods.length, 2);
  for (const c of cods) assert.match(c, /^[A-HJ-NP-Z2-9]{8}$/);
  const e = await esperar((e) => Object.keys(e.dancers).length === 2);
  assert.equal(e.dancers[cods[1]].cat, 'Jóvenes');
  assert.equal(e.dancers[cods[0]].activo, true);
});

test('marcar, motivo, desmarcar y nota', async () => {
  const [a, b] = await datos.agregarBailarines([{ name: 'Ana' }, { name: 'Beto' }]);
  await datos.marcar(S1, { [a]: 'P', [b]: 'J' }, DUENO);
  await datos.motivo(S1, b, 'Enfermo', DUENO);
  await datos.nota(S1, 'Ensayo corto', DUENO);
  let e = await esperar((e) => e.sessions[S1]?.motivos?.[b] === 'Enfermo' && e.sessions[S1]?.nota === 'Ensayo corto');
  assert.deepEqual(e.sessions[S1].records, { [a]: 'P', [b]: 'J' });
  assert.ok(e.sessions[S1].by[DUENO]);
  assert.deepEqual((await ficha(b)).registros[S1], { e: 'J', m: 'Enfermo' });
  await datos.marcar(S1, { [a]: null }, DUENO);
  e = await esperar((e) => !e.sessions[S1].records[a]);
  assert.equal((await ficha(a)).registros[S1]?.e, undefined);
  await datos.motivo(S1, b, '', DUENO);
  assert.deepEqual((await ficha(b)).registros[S1], { e: 'J' });
});

test('crear listas sin marcas aparece en el estado', async () => {
  await datos.crearListas([{ fecha: '2026-11-05', tipo: 'presentacion', titulo: 'Aniversario' }], DUENO);
  const e = await esperar((e) => e.sessions[S3]);
  assert.equal(e.sessions[S3].titulo, 'Aniversario');
  assert.deepEqual(e.sessions[S3].records, {});
});

test('mover lista reescribe las fichas', async () => {
  const [a, b] = await datos.agregarBailarines([{ name: 'Ana' }, { name: 'Beto' }]);
  await datos.marcar(S1, { [a]: 'P', [b]: 'F' }, DUENO);
  await datos.motivo(S1, b, 'Trabajo', DUENO);
  await datos.moverLista(S1, S3);
  const e = await esperar((e) => e.sessions[S3] && !e.sessions[S1]);
  assert.deepEqual(e.sessions[S3].records, { [a]: 'P', [b]: 'F' });
  assert.equal(e.sessions[S3].tipo, 'presentacion');
  assert.deepEqual((await ficha(b)).registros, { [S3]: { e: 'F', m: 'Trabajo' } });
  assert.equal((await getDoc(doc(db, 'listas', S1))).exists(), false);
});

test('eliminar lista y deshacer con ponerLista', async () => {
  const [a] = await datos.agregarBailarines([{ name: 'Ana' }]);
  await datos.marcar(S1, { [a]: 'T' }, DUENO);
  await esperar((e) => e.sessions[S1]?.records[a] === 'T');
  const copia = structuredClone(estado.sessions[S1]);
  await datos.eliminarLista(S1);
  await esperar((e) => !e.sessions[S1]);
  assert.deepEqual((await ficha(a)).registros, {});
  await datos.ponerLista(S1, copia);
  const e = await esperar((e) => e.sessions[S1]?.records[a] === 'T');
  assert.equal(e.sessions[S1].fecha, '2026-11-01');
});

test('cambiar código conserva el historial y elimina el código anterior', async () => {
  const [a] = await datos.agregarBailarines([{ name: 'Ana' }]);
  await datos.marcar(S1, { [a]: 'P' }, DUENO);
  await datos.marcar(S2, { [a]: 'J' }, DUENO);
  await datos.motivo(S2, a, 'Viaje', DUENO);
  const nuevo = await datos.cambiarCodigo(a);
  assert.notEqual(nuevo, a);
  assert.equal((await getDoc(doc(db, 'bailarines', a))).exists(), false);
  const f = await ficha(nuevo);
  assert.equal(f.name, 'Ana');
  assert.deepEqual(f.registros, { [S1]: { e: 'P' }, [S2]: { e: 'J', m: 'Viaje' } });
  assert.equal(await leerEstudiante(db, a), null);
});

test('editar bailarín y dar de baja', async () => {
  const [a] = await datos.agregarBailarines([{ name: 'Ana' }]);
  await datos.editarBailarin(a, { name: 'Ana María', cat: 'Adultos' });
  await datos.editarBailarin(a, { activo: false });
  const e = await esperar((e) => e.dancers[a]?.activo === false);
  assert.equal(e.dancers[a].name, 'Ana María');
  assert.equal(e.dancers[a].cat, 'Adultos');
});

test('config y profesores', async () => {
  await datos.guardarConfig({ minimo: 80 });
  await datos.agregarProfesor('Profe@Test.cl', 'Profe', DUENO);
  const e = await esperar((e) => e.config.minimo === 80 && e.profesores.length === 1);
  assert.equal(e.config.justifOk, true);
  assert.equal(e.profesores[0].correo, 'profe@test.cl');
  await datos.quitarProfesor('profe@test.cl');
  await esperar((e) => e.profesores.length === 0);
});

const V1 = {
  app: 'tobas-mayaqui-asistencia', version: 1,
  dancers: { a1: { name: 'Ana', cat: '', alta: '2026-07-01', activo: true }, b2: { name: 'Beto', cat: '', alta: '', activo: false } },
  sessions: {
    [S1]: { fecha: '2026-11-01', tipo: 'ensayo', records: { a1: 'P', b2: 'F' }, motivos: {}, nota: 'n1', titulo: '' },
    [S2]: { fecha: '2026-11-03', tipo: 'ensayo', records: { a1: 'J' }, motivos: { a1: 'Enferma' }, nota: '', titulo: '' }
  },
  config: { minimo: 70, justifOk: true }
};

test('restaurar v1 dos veces no duplica bailarines', async () => {
  const r1 = await datos.restaurar(V1);
  assert.deepEqual(r1, { bailarines: 2, listas: 2 });
  await datos.restaurar(V1);
  const docs = await getDocs(collection(db, 'bailarines'));
  assert.equal(docs.size, 2);
  const ana = docs.docs.map((d) => d.data()).find((x) => x.name === 'Ana');
  assert.deepEqual(ana.registros, { [S1]: { e: 'P' }, [S2]: { e: 'J', m: 'Enferma' } });
  const e = await esperar((e) => e.config.minimo === 70 && Object.keys(e.sessions).length === 2);
  assert.equal(e.sessions[S1].nota, 'n1');
});

test('respaldo y restaurar ida y vuelta', async () => {
  await datos.restaurar(V1);
  await esperar((e) => Object.keys(e.sessions).length === 2 && Object.keys(e.dancers).length === 2);
  const r = datos.respaldo();
  assert.equal(r.version, 2);
  assert.equal(Object.keys(r.bailarines).length, 2);
  await env.clearFirestore();
  await esperar((e) => Object.keys(e.dancers).length === 0);
  await datos.restaurar(JSON.parse(JSON.stringify(r)));
  const e = await esperar((e) => Object.keys(e.dancers).length === 2 && Object.keys(e.sessions).length === 2);
  assert.deepEqual(Object.keys(e.dancers).sort(), Object.keys(r.bailarines).sort());
  for (const c of Object.keys(r.bailarines)) assert.deepEqual((await ficha(c)).registros, r.bailarines[c].registros);
});

test('leerEstudiante devuelve solo su ficha y la config', async () => {
  await datos.guardarConfig({ minimo: 75, justifOk: true });
  const [a] = await datos.agregarBailarines([{ name: 'Ana' }]);
  await datos.marcar(S1, { [a]: 'P' }, DUENO);
  const anon = env.unauthenticatedContext().firestore();
  const r = await leerEstudiante(anon, a.toLowerCase().slice(0, 4) + '-' + a.slice(4));
  assert.equal(r.name, 'Ana');
  assert.deepEqual(r.registros, { [S1]: { e: 'P' } });
  assert.equal(r.config.minimo, 75);
  assert.equal(await leerEstudiante(anon, 'ZZZZZZZZ'), null);
  assert.equal(await leerEstudiante(anon, 'nada'), null);
});
