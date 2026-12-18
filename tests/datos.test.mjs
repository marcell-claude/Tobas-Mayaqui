// Capa de datos contra el emulador, con las reglas reales.
import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, setDoc, collection } from 'firebase/firestore';
import { crearDatos, leerEstudiante, perfilProfesor } from '../src/datos.js';
import { fechaLocal } from '../src/listas.js';

const DUENO = 'dueno@test.cl', GUIA = 'guia@t.cl';
const BA = 'BA0000000000000000aa', BB = 'BB0000000000000000bb';
const S1 = '2026-11-01_ensayo', S2 = '2026-11-03_ensayo', S3 = '2026-11-05_presentacion';
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
let env, db, datos, estado, parar, extras = [];

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-tobas',
    firestore: { host: '127.0.0.1', port: 8080, rules: readFileSync('firestore.rules', 'utf8').replaceAll('__CORREO_DUENO__', DUENO) }
  });
});
after(async () => { cerrarTodo(); await env.cleanup(); });
function cerrarTodo() { if (parar) parar(); extras.forEach((f) => f()); extras = []; parar = null; }

async function sembrar(fn) { await env.withSecurityRulesDisabled(async (ctx) => fn(ctx.firestore())); }
async function sembrarBloques() {
  await sembrar(async (d) => {
    await setDoc(doc(d, 'bloques', BA), { nombre: 'Auqakuna', color: '#B4432F', logo: '', orden: 0 });
    await setDoc(doc(d, 'bloques', BB), { nombre: 'Sumaqwarmi', color: '#7B3FA6', logo: '', orden: 1 });
    await setDoc(doc(d, 'config', 'main'), { minimo: 75, justifOk: true, esquema: 2 });
  });
}
function abrir(base, alcance) {
  const dd = crearDatos(base, alcance), box = { e: null };
  extras.push(dd.suscribir((e) => { box.e = e; }, (err) => { box.err = err; }));
  return { datos: dd, box };
}
async function esperar(cond, box = null, ms = 6000) {
  const t = Date.now();
  for (;;) {
    const e = box ? box.e : estado;
    if (box && box.err) throw box.err;
    if (e && cond(e)) return e;
    if (Date.now() - t > ms) throw new Error('timeout esperando estado');
    await new Promise((r) => setTimeout(r, 25));
  }
}
async function ficha(c) { return (await getDoc(doc(db, 'bailarines', c))).data(); }
async function lista(sid) { return (await getDoc(doc(db, 'listas', sid))).data(); }

beforeEach(async () => {
  cerrarTodo();
  await env.clearFirestore();
  db = env.authenticatedContext('dueno', { email: DUENO, email_verified: true }).firestore();
  datos = crearDatos(db, { rol: 'admin' });
  estado = null;
  parar = datos.suscribir((e) => { estado = e; }, (err) => { console.error('suscripción:', err.message); });
});

test('agregar bailarines con bloque y alta de hoy en hora local', async () => {
  await sembrarBloques();
  await esperar((e) => e.cargado && e.bloques.length === 2);
  const cods = await datos.agregarBailarines([{ name: 'Ana', bloque: BA }, { name: 'Beto', bloque: BB }]);
  for (const c of cods) assert.match(c, /^[A-HJ-NP-Z2-9]{8}$/);
  const e = await esperar((e) => Object.keys(e.dancers).length === 2);
  assert.equal(e.dancers[cods[0]].bloque, BA);
  assert.equal(e.dancers[cods[1]].bloque, BB);
  assert.equal(e.dancers[cods[0]].alta, fechaLocal());
});

test('marcar, motivo, desmarcar y nota en una lista existente', async () => {
  await sembrarBloques();
  await esperar((e) => e.cargado && e.bloques.length === 2);
  const [a, b] = await datos.agregarBailarines([{ name: 'Ana', bloque: BA }, { name: 'Beto', bloque: BB }]);
  const { sids: [sid], guardado } = datos.crearListas([{ fecha: '2026-11-01', tipo: 'ensayo', titulo: '', bloques: [BA, BB] }], DUENO);
  await guardado;
  await esperar((e) => e.sessions[sid]);
  await datos.marcar(sid, { [a]: 'P', [b]: 'J' }, DUENO);
  await datos.motivo(sid, b, 'Enfermo', DUENO);
  await datos.nota(sid, 'Ensayo corto', DUENO);
  const e = await esperar((e) => e.sessions[sid]?.motivos?.[b] === 'Enfermo' && e.sessions[sid]?.nota === 'Ensayo corto');
  assert.deepEqual(e.sessions[sid].records, { [a]: 'P', [b]: 'J' });
  assert.ok(e.sessions[sid].by[DUENO]);
  assert.deepEqual(e.sessions[sid].bloques, [BA, BB]);
  await datos.marcar(sid, { [a]: null }, DUENO);
  await esperar((e) => !e.sessions[sid].records[a]);
  assert.equal((await ficha(a)).registros[sid]?.e, undefined);
});

test('marcar en una lista que no existe la crea con todos los bloques', async () => {
  await sembrarBloques();
  await esperar((e) => e.cargado && e.bloques.length === 2);
  const [a] = await datos.agregarBailarines([{ name: 'Ana', bloque: BA }]);
  await datos.marcar(S1, { [a]: 'P' }, DUENO);
  assert.deepEqual((await lista(S1)).bloques, [BA, BB]);
});

test('el guía solo ve su bloque, marca en la lista conjunta y crea listas de su bloque', async () => {
  await sembrarBloques();
  await sembrar(async (d) => {
    await setDoc(doc(d, 'profesores', GUIA), { nombre: 'Guía', rol: 'guia', bloque: BA });
    await setDoc(doc(d, 'bailarines', 'AAAA2222'), { name: 'Ana', bloque: BA, activo: true, alta: '2026-07-01', registros: {} });
    await setDoc(doc(d, 'bailarines', 'BBBB3333'), { name: 'Beto', bloque: BB, activo: true, alta: '2026-07-01', registros: {} });
    await setDoc(doc(d, 'listas', S1), { fecha: '2026-11-01', tipo: 'ensayo', bloques: [BA, BB], nota: '', titulo: '', by: {}, updatedAt: 'a' });
    await setDoc(doc(d, 'listas', S2), { fecha: '2026-11-03', tipo: 'ensayo', bloques: [BB], nota: '', titulo: '', by: {}, updatedAt: 'a' });
  });
  const dbG = env.authenticatedContext('guia', { email: GUIA, email_verified: true }).firestore();
  const g = abrir(dbG, { rol: 'guia', bloque: BA });
  const e = await esperar((e) => e.cargado && Object.keys(e.dancers).length === 1, g.box);
  assert.deepEqual(Object.keys(e.dancers), ['AAAA2222']);
  assert.deepEqual(Object.keys(e.sessions), [S1]);
  assert.deepEqual(e.profesores, []);
  await g.datos.marcar(S1, { AAAA2222: 'T' }, GUIA);
  assert.equal((await ficha('AAAA2222')).registros[S1].e, 'T');
  assert.ok((await lista(S1)).by[GUIA]);
  await g.datos.marcar(S3, { AAAA2222: 'P' }, GUIA);
  assert.deepEqual((await lista(S3)).bloques, [BA]);
});

test('dos actividades del mismo tipo el mismo día tienen ids distintos', async () => {
  await sembrarBloques();
  await esperar((e) => e.cargado && e.bloques.length === 2);
  const r1 = datos.crearListas([{ fecha: '2026-11-05', tipo: 'presentacion', titulo: 'Aniversario', bloques: [BA, BB] }], DUENO);
  await r1.guardado;
  await esperar((e) => e.sessions[S3]);
  const r2 = datos.crearListas([{ fecha: '2026-11-05', tipo: 'presentacion', titulo: 'Extra', bloques: [BB] }], DUENO);
  await r2.guardado;
  assert.equal(r1.sids[0], S3);
  assert.match(r2.sids[0], /^2026-11-05_presentacion_[a-z0-9]{5}$/);
  const e = await esperar((e) => e.sessions[r2.sids[0]]);
  assert.deepEqual(e.sessions[r2.sids[0]].bloques, [BB]);
  assert.equal(e.sessions[S3].titulo, 'Aniversario');
});

test('mover lista devuelve el id nuevo y mueve las marcas', async () => {
  await sembrarBloques();
  await esperar((e) => e.cargado && e.bloques.length === 2);
  const [a, b] = await datos.agregarBailarines([{ name: 'Ana', bloque: BA }, { name: 'Beto', bloque: BB }]);
  await datos.crearListas([{ fecha: '2026-11-01', tipo: 'ensayo', titulo: '', bloques: [BA, BB] }], DUENO).guardado;
  await esperar((e) => e.sessions[S1]);
  await datos.marcar(S1, { [a]: 'P', [b]: 'F' }, DUENO);
  await datos.motivo(S1, b, 'Trabajo', DUENO);
  await esperar((e) => e.sessions[S1].motivos[b] === 'Trabajo');
  const { sid, guardado } = datos.moverLista(S1, '2026-11-05', 'presentacion');
  await guardado;
  assert.equal(sid, S3);
  const e = await esperar((e) => e.sessions[S3] && !e.sessions[S1]);
  assert.deepEqual(e.sessions[S3].records, { [a]: 'P', [b]: 'F' });
  assert.deepEqual(e.sessions[S3].bloques, [BA, BB]);
  assert.deepEqual((await ficha(b)).registros, { [S3]: { e: 'F', m: 'Trabajo' } });
  assert.equal((await getDoc(doc(db, 'listas', S1))).exists(), false);
});

test('eliminar lista y deshacer con ponerLista conserva los bloques', async () => {
  await sembrarBloques();
  await esperar((e) => e.cargado && e.bloques.length === 2);
  const [a] = await datos.agregarBailarines([{ name: 'Ana', bloque: BB }]);
  await datos.crearListas([{ fecha: '2026-11-01', tipo: 'ensayo', titulo: '', bloques: [BB] }], DUENO).guardado;
  await esperar((e) => e.sessions[S1]);
  await datos.marcar(S1, { [a]: 'T' }, DUENO);
  await esperar((e) => e.sessions[S1]?.records[a] === 'T');
  const copia = structuredClone(estado.sessions[S1]);
  await datos.eliminarLista(S1);
  await esperar((e) => !e.sessions[S1]);
  await datos.ponerLista(S1, copia);
  const e = await esperar((e) => e.sessions[S1]?.records[a] === 'T');
  assert.deepEqual(e.sessions[S1].bloques, [BB]);
});

test('agregar bloques a una lista; no se quita un bloque con marcas', async () => {
  await sembrarBloques();
  await esperar((e) => e.cargado && e.bloques.length === 2);
  const [b] = await datos.agregarBailarines([{ name: 'Beto', bloque: BB }]);
  await datos.crearListas([{ fecha: '2026-11-01', tipo: 'ensayo', titulo: '', bloques: [BB] }], DUENO).guardado;
  await esperar((e) => e.sessions[S1]);
  await datos.cambiarBloquesLista(S1, [BA, BB]);
  assert.deepEqual((await lista(S1)).bloques, [BA, BB]);
  await esperar((e) => e.sessions[S1].bloques.length === 2);
  await datos.marcar(S1, { [b]: 'P' }, DUENO);
  await esperar((e) => e.sessions[S1].records[b] === 'P');
  await assert.rejects(datos.cambiarBloquesLista(S1, [BA]), /tiene-marcas/);
  assert.deepEqual((await lista(S1)).bloques, [BA, BB]);
});

test('crear, editar y eliminar bloques', async () => {
  await sembrarBloques();
  await esperar((e) => e.cargado && e.bloques.length === 2);
  const id = await datos.crearBloque({ nombre: 'Alkamari', color: '#16756A', logo: PNG });
  assert.match(id, /^[A-Za-z0-9]{20}$/);
  let e = await esperar((e) => e.bloques.length === 3);
  assert.deepEqual(e.bloques.map((x) => x.nombre), ['Auqakuna', 'Sumaqwarmi', 'Alkamari']);
  assert.equal(e.bloques[2].orden, 2);
  await datos.editarBloque(id, { nombre: 'Alkamari Sur', color: '#2F5BB7', logo: '' });
  e = await esperar((e) => e.bloques.find((x) => x.id === id)?.nombre === 'Alkamari Sur');
  assert.equal(e.bloques.find((x) => x.id === id).color, '#2F5BB7');
  await datos.agregarBailarines([{ name: 'Hugo', bloque: id }]);
  await esperar((e) => Object.values(e.dancers).some((d) => d.bloque === id));
  await assert.rejects(datos.eliminarBloque(id), /tiene-bailarines/);
  await datos.eliminarBloque(BA);
  await esperar((e) => e.bloques.length === 2);
});

test('eliminar un bloque quita también el acceso de su guía y sub guía', async () => {
  await sembrarBloques();
  await sembrar(async (d) => {
    await setDoc(doc(d, 'profesores', 'guia@t.cl'), { nombre: 'Lucía', rol: 'guia', bloque: BA });
    await setDoc(doc(d, 'profesores', 'sub@t.cl'), { nombre: 'Pedro', rol: 'subguia', bloque: BA });
    await setDoc(doc(d, 'profesores', 'otra@t.cl'), { nombre: 'Rosa', rol: 'guia', bloque: BB });
    await setDoc(doc(d, 'profesores', 'admin@t.cl'), { nombre: 'Admin', rol: 'admin' });
  });
  await esperar((e) => e.cargado && e.bloques.length === 2 && e.profesores.length === 4);
  await datos.eliminarBloque(BA);
  await esperar((e) => e.bloques.length === 1);
  const quedan = (await getDocs(collection(db, 'profesores'))).docs.map((d) => d.id).sort();
  assert.deepEqual(quedan, ['admin@t.cl', 'otra@t.cl']);
});

test('cambiar código conserva bloque e historial', async () => {
  await sembrarBloques();
  await esperar((e) => e.cargado && e.bloques.length === 2);
  const [a] = await datos.agregarBailarines([{ name: 'Ana', bloque: BB }]);
  await datos.marcar(S1, { [a]: 'P' }, DUENO);
  const nuevo = await datos.cambiarCodigo(a);
  assert.notEqual(nuevo, a);
  assert.equal((await getDoc(doc(db, 'bailarines', a))).exists(), false);
  const f = await ficha(nuevo);
  assert.equal(f.bloque, BB);
  assert.deepEqual(f.registros, { [S1]: { e: 'P' } });
});

test('editar bailarín: nombre, baja y cambio de bloque', async () => {
  await sembrarBloques();
  await esperar((e) => e.cargado && e.bloques.length === 2);
  const [a] = await datos.agregarBailarines([{ name: 'Ana', bloque: BA }]);
  await datos.editarBailarin(a, { name: 'Ana María', bloque: BB });
  await datos.editarBailarin(a, { activo: false });
  const e = await esperar((e) => e.dancers[a]?.activo === false);
  assert.equal(e.dancers[a].name, 'Ana María');
  assert.equal(e.dancers[a].bloque, BB);
});

test('config y profesores con rol y bloque', async () => {
  await sembrarBloques();
  await datos.guardarConfig({ minimo: 80 });
  await datos.guardarProfesor('Guia@T.cl', { nombre: 'Guía', rol: 'guia', bloque: BA }, DUENO);
  await datos.guardarProfesor('admin2@t.cl', { nombre: 'Admin', rol: 'admin' }, DUENO);
  const e = await esperar((e) => e.config.minimo === 80 && e.profesores.length === 2);
  assert.equal(e.config.justifOk, true);
  assert.deepEqual(e.profesores.map((p) => [p.correo, p.rol, p.bloque]), [['admin2@t.cl', 'admin', ''], [GUIA, 'guia', BA]]);
  await datos.quitarProfesor(GUIA);
  await esperar((e) => e.profesores.length === 1);
  await assert.rejects(datos.guardarProfesor('x@t.cl', { nombre: 'X', rol: 'jefe' }, DUENO));
});

test('perfil del profesor: guía, perfil antiguo sin rol y sin perfil', async () => {
  await sembrar(async (d) => {
    await setDoc(doc(d, 'profesores', GUIA), { nombre: 'Guía', rol: 'guia', bloque: BA });
    await setDoc(doc(d, 'profesores', 'viejo@t.cl'), { nombre: 'Viejo' });
  });
  const ctx = (c) => env.authenticatedContext('u-' + c, { email: c, email_verified: true }).firestore();
  assert.deepEqual(await perfilProfesor(ctx(GUIA), GUIA), { rol: 'guia', bloque: BA, nombre: 'Guía' });
  assert.deepEqual(await perfilProfesor(ctx('viejo@t.cl'), 'Viejo@t.cl'), { rol: 'admin', bloque: '', nombre: 'Viejo' });
  assert.equal(await perfilProfesor(ctx('nadie@t.cl'), 'nadie@t.cl'), null);
});

test('migrar datos antiguos a Auqakuna una sola vez', async () => {
  await sembrar(async (d) => {
    await setDoc(doc(d, 'bailarines', 'AAAA2222'), { name: 'Ana', cat: '', activo: true, alta: '2026-07-01', registros: { [S1]: { e: 'P' } } });
    await setDoc(doc(d, 'bailarines', 'BBBB3333'), { name: 'Beto', cat: '', activo: false, alta: '', registros: {} });
    await setDoc(doc(d, 'listas', S1), { fecha: '2026-11-01', tipo: 'ensayo', titulo: '', nota: '', by: {}, updatedAt: 'a' });
    await setDoc(doc(d, 'config', 'main'), { minimo: 75, justifOk: true });
  });
  await esperar((e) => e.cargado && Object.keys(e.dancers).length === 2);
  assert.equal(await datos.migrarABloques(), true);
  const bloques = await getDocs(collection(db, 'bloques'));
  assert.equal(bloques.size, 1);
  const au = bloques.docs[0];
  assert.equal(au.data().nombre, 'Auqakuna');
  assert.equal((await ficha('AAAA2222')).bloque, au.id);
  assert.equal((await ficha('BBBB3333')).bloque, au.id);
  assert.deepEqual((await lista(S1)).bloques, [au.id]);
  assert.equal((await getDoc(doc(db, 'config', 'main'))).data().esquema, 2);
  await esperar((e) => e.config.esquema === 2 && e.bloques.length === 1);
  assert.equal(await datos.migrarABloques(), false);
  assert.equal((await getDocs(collection(db, 'bloques'))).size, 1);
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

test('restaurar v1 dos veces no duplica y pone todo en el primer bloque', async () => {
  await sembrarBloques();
  await esperar((e) => e.cargado && e.bloques.length === 2);
  const r1 = await datos.restaurar(V1);
  assert.equal(r1.bailarines, 2);
  assert.equal(r1.listas, 2);
  await datos.restaurar(V1);
  const docs = await getDocs(collection(db, 'bailarines'));
  assert.equal(docs.size, 2);
  const ana = docs.docs.map((d) => d.data()).find((x) => x.name === 'Ana');
  assert.equal(ana.bloque, BA);
  assert.deepEqual(ana.registros, { [S1]: { e: 'P' }, [S2]: { e: 'J', m: 'Enferma' } });
  assert.deepEqual((await lista(S1)).bloques, [BA]);
});

test('restaurar v2 sin bloques en una base vacía crea Auqakuna', async () => {
  const v2 = {
    app: 'tobas-mayaqui-asistencia', version: 2,
    bailarines: { ABCDEFGH: { name: 'Ana', cat: '', alta: '2026-07-01', activo: true, registros: { [S1]: { e: 'P' } } } },
    listas: { [S1]: { fecha: '2026-11-01', tipo: 'ensayo', titulo: '', nota: '', by: {}, updatedAt: 'a' } },
    config: { minimo: 75, justifOk: true }
  };
  const r = await datos.restaurar(v2);
  assert.equal(r.bloques, 1);
  const bloques = await getDocs(collection(db, 'bloques'));
  assert.equal(bloques.docs[0].data().nombre, 'Auqakuna');
  assert.equal((await ficha('ABCDEFGH')).bloque, bloques.docs[0].id);
  assert.deepEqual((await lista(S1)).bloques, [bloques.docs[0].id]);
});

test('respaldo v3 y restaurar ida y vuelta con bloques, logo y profesores', async () => {
  await sembrarBloques();
  await esperar((e) => e.cargado && e.bloques.length === 2);
  await datos.editarBloque(BB, { logo: PNG });
  await datos.agregarBailarines([{ name: 'Ana', bloque: BA }, { name: 'Beto', bloque: BB }]);
  await datos.crearListas([{ fecha: '2026-11-01', tipo: 'ensayo', titulo: '', bloques: [BB] }], DUENO).guardado;
  await datos.guardarProfesor(GUIA, { nombre: 'Guía', rol: 'guia', bloque: BB }, DUENO);
  await esperar((e) => Object.keys(e.dancers).length === 2 && e.sessions[S1] && e.profesores.length === 1 && e.bloques.find((b) => b.id === BB).logo);
  const r = datos.respaldo();
  assert.equal(r.version, 3);
  assert.equal(r.bloques[BB].logo, PNG);
  assert.equal(r.profesores[GUIA].bloque, BB);
  await env.clearFirestore();
  await esperar((e) => Object.keys(e.dancers).length === 0 && e.bloques.length === 0);
  const res = await datos.restaurar(JSON.parse(JSON.stringify(r)));
  assert.equal(res.bloques, 2);
  const e = await esperar((e) => Object.keys(e.dancers).length === 2 && e.bloques.length === 2 && e.sessions[S1] && e.profesores.length === 1);
  assert.deepEqual(Object.keys(e.dancers).sort(), Object.keys(r.bailarines).sort());
  for (const c of Object.keys(r.bailarines)) assert.equal(e.dancers[c].bloque, r.bailarines[c].bloque);
  assert.deepEqual(e.sessions[S1].bloques, [BB]);
  assert.equal(e.bloques.find((b) => b.id === BB).logo, PNG);
});

test('leerEstudiante devuelve su ficha, la config y su bloque', async () => {
  await sembrarBloques();
  await esperar((e) => e.cargado && e.bloques.length === 2);
  const [a] = await datos.agregarBailarines([{ name: 'Ana', bloque: BB }]);
  await datos.marcar(S1, { [a]: 'P' }, DUENO);
  const anon = env.unauthenticatedContext().firestore();
  const r = await leerEstudiante(anon, a.toLowerCase().slice(0, 4) + '-' + a.slice(4));
  assert.equal(r.name, 'Ana');
  assert.deepEqual(r.registros, { [S1]: { e: 'P' } });
  assert.equal(r.config.minimo, 75);
  assert.deepEqual(r.bloque, { id: BB, nombre: 'Sumaqwarmi', color: '#7B3FA6', logo: '' });
  assert.equal(await leerEstudiante(anon, 'ZZZZZZZZ'), null);
  assert.equal(await leerEstudiante(anon, 'nada'), null);
});

test('el guía siempre crea actividades con sufijo, para no chocar con listas que no ve', async () => {
  await sembrarBloques();
  await sembrar(async (d) => {
    await setDoc(doc(d, 'profesores', GUIA), { nombre: 'Guía', rol: 'guia', bloque: BA });
    await setDoc(doc(d, 'listas', S1), { fecha: '2026-11-01', tipo: 'ensayo', bloques: [BB], nota: '', titulo: '', by: {}, updatedAt: 'a' });
  });
  await esperar((e) => e.cargado && e.bloques.length === 2);
  assert.equal(datos.proponerSid('2026-11-02', 'ensayo'), '2026-11-02_ensayo');
  const dbG = env.authenticatedContext('guia', { email: GUIA, email_verified: true }).firestore();
  const g = abrir(dbG, { rol: 'guia', bloque: BA });
  await esperar((e) => e.cargado, g.box);
  assert.match(g.datos.proponerSid('2026-11-01', 'ensayo'), /^2026-11-01_ensayo_[a-z0-9]{5}$/);
  const r = g.datos.crearListas([{ fecha: '2026-11-01', tipo: 'ensayo', titulo: '', bloques: [BA] }], GUIA);
  await r.guardado;
  assert.match(r.sids[0], /^2026-11-01_ensayo_[a-z0-9]{5}$/);
  assert.deepEqual((await lista(r.sids[0])).bloques, [BA]);
  assert.deepEqual((await lista(S1)).bloques, [BB]);
});

test('no da los datos por cargados con una copia parcial guardada en el teléfono', async () => {
  await sembrarBloques();
  const db2 = env.authenticatedContext('dueno2', { email: DUENO, email_verified: true }).firestore();
  const { query: q, limit: lim } = await import('firebase/firestore');
  await getDocs(q(collection(db2, 'bloques'), lim(1)));
  const vistos = [];
  const d2 = crearDatos(db2, { rol: 'admin' });
  extras.push(d2.suscribir((e) => { vistos.push({ cargado: e.cargado, n: e.bloques.length }); }, () => {}));
  const t = Date.now();
  while (!vistos.some((v) => v.cargado) && Date.now() - t < 6000) await new Promise((r) => setTimeout(r, 25));
  assert.ok(vistos.some((v) => v.cargado), 'llegó a cargar');
  assert.ok(vistos.filter((v) => v.cargado).every((v) => v.n === 2), JSON.stringify(vistos));
});
