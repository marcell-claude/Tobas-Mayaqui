// Reglas de Firestore: roles (dueño, administrador, guía, sub guía) y permisos por bloque.
import test, { before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import {
  doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, query, where, FieldPath
} from 'firebase/firestore';

const DUENO = 'dueno@test.cl';
const BA = 'BA0000000000000000aa', BB = 'BB0000000000000000bb';
const L1 = '2026-11-01_ensayo', L2 = '2026-11-02_ensayo', L3 = '2026-11-03_ensayo';
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-tobas',
    firestore: { host: '127.0.0.1', port: 8080, rules: readFileSync('firestore.rules', 'utf8').replaceAll('__CORREO_DUENO__', DUENO) }
  });
});
after(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const s = (p, d) => setDoc(doc(db, p), d);
    await s(`bloques/${BA}`, { nombre: 'Auqakuna', color: '#B4432F', logo: '', orden: 0 });
    await s(`bloques/${BB}`, { nombre: 'Sumaqwarmi', color: '#7B3FA6', logo: '', orden: 1 });
    await s('bailarines/AAAA2222', { name: 'Ana', bloque: BA, activo: true, alta: '2026-07-01', registros: {} });
    await s('bailarines/BBBB3333', { name: 'Beto', bloque: BB, activo: true, alta: '2026-07-01', registros: {} });
    await s(`listas/${L1}`, { fecha: '2026-11-01', tipo: 'ensayo', bloques: [BA, BB], nota: '', titulo: '', by: {}, updatedAt: 'a' });
    await s(`listas/${L2}`, { fecha: '2026-11-02', tipo: 'ensayo', bloques: [BB], nota: '', titulo: '', by: {}, updatedAt: 'a' });
    await s(`listas/${L3}`, { fecha: '2026-11-03', tipo: 'ensayo', bloques: [BA], nota: '', titulo: '', by: {}, updatedAt: 'a' });
    await s('config/main', { minimo: 75, justifOk: true, esquema: 2 });
    await s('profesores/guia@t.cl', { nombre: 'Guía', rol: 'guia', bloque: BA });
    await s('profesores/sub@t.cl', { nombre: 'Sub', rol: 'subguia', bloque: BA });
    await s('profesores/admin2@t.cl', { nombre: 'Admin 2', rol: 'admin' });
    await s('profesores/viejo@t.cl', { nombre: 'Viejo' });
    await s('profesores/sinbloque@t.cl', { nombre: 'Sin bloque', rol: 'guia' });
    await s(`profesores/${DUENO}`, { nombre: 'Dueño', rol: 'guia', bloque: BB });
  });
});

const anon = () => env.unauthenticatedContext().firestore();
const como = (email, verificado = true) => env.authenticatedContext('u-' + email, { email, email_verified: verificado }).firestore();
const delBloque = (db, b) => query(collection(db, 'bailarines'), where('bloque', '==', b));
const listasDe = (db, b) => query(collection(db, 'listas'), where('bloques', 'array-contains', b));

test('anónimo: lee por código la ficha, su bloque y la config', async () => {
  const db = anon();
  await assertSucceeds(getDoc(doc(db, 'bailarines/AAAA2222')));
  await assertSucceeds(getDoc(doc(db, `bloques/${BA}`)));
  await assertSucceeds(getDoc(doc(db, 'config/main')));
});
test('anónimo: no lista ni lee nada más', async () => {
  const db = anon();
  await assertFails(getDocs(collection(db, 'bailarines')));
  await assertFails(getDocs(collection(db, 'bloques')));
  await assertFails(getDocs(collection(db, 'listas')));
  await assertFails(getDocs(collection(db, 'profesores')));
  await assertFails(getDoc(doc(db, `listas/${L1}`)));
});
test('anónimo: no escribe nada', async () => {
  const db = anon();
  await assertFails(setDoc(doc(db, 'bailarines/AAAA2222'), { name: 'X', bloque: BA }));
  await assertFails(setDoc(doc(db, 'config/main'), { minimo: 1 }));
  await assertFails(deleteDoc(doc(db, 'bailarines/AAAA2222')));
  await assertFails(setDoc(doc(db, `bloques/${BA}`), { nombre: 'X', color: '#000000' }));
});

for (const correo of ['viejo@t.cl', 'admin2@t.cl', DUENO]) {
  test(`administrador ${correo}: lee y escribe todo`, async () => {
    const db = como(correo);
    await assertSucceeds(getDocs(collection(db, 'bailarines')));
    await assertSucceeds(getDoc(doc(db, `listas/${L3}`)));
    await assertSucceeds(getDocs(collection(db, 'listas')));
    await assertSucceeds(getDocs(collection(db, 'profesores')));
    await assertSucceeds(setDoc(doc(db, 'bailarines/CCCC4444'), { name: 'C', bloque: BB, registros: {} }));
    await assertSucceeds(updateDoc(doc(db, 'bailarines/AAAA2222'), { bloque: BB }));
    await assertSucceeds(setDoc(doc(db, 'bloques/NUEVO000000000000000'), { nombre: 'Alkamari', color: '#16756A', logo: PNG, orden: 2 }));
    await assertSucceeds(setDoc(doc(db, 'profesores/nuevo@t.cl'), { nombre: 'N', rol: 'guia', bloque: BB }));
    await assertSucceeds(setDoc(doc(db, 'config/main'), { minimo: 80 }, { merge: true }));
    await assertSucceeds(deleteDoc(doc(db, `listas/${L2}`)));
  });
}

test('guía: lista bailarines solo filtrando por su bloque', async () => {
  const db = como('guia@t.cl');
  await assertSucceeds(getDocs(delBloque(db, BA)));
  await assertFails(getDocs(collection(db, 'bailarines')));
  await assertFails(getDocs(delBloque(db, BB)));
});
test('guía: lee una ficha por código como un bailarín', async () => {
  await assertSucceeds(getDoc(doc(como('guia@t.cl'), 'bailarines/BBBB3333')));
});
test('guía: marca a su bloque pero no lo mueve ni toca otro bloque', async () => {
  const db = como('guia@t.cl');
  await assertSucceeds(updateDoc(doc(db, 'bailarines/AAAA2222'), new FieldPath('registros', L1, 'e'), 'P'));
  await assertFails(updateDoc(doc(db, 'bailarines/AAAA2222'), { bloque: BB }));
  await assertFails(updateDoc(doc(db, 'bailarines/BBBB3333'), new FieldPath('registros', L1, 'e'), 'P'));
});
test('guía: agrega y cambia códigos solo en su bloque', async () => {
  const db = como('guia@t.cl');
  await assertSucceeds(setDoc(doc(db, 'bailarines/CCCC4444'), { name: 'C', bloque: BA, registros: {} }));
  await assertFails(setDoc(doc(db, 'bailarines/DDDD5555'), { name: 'D', bloque: BB, registros: {} }));
  await assertSucceeds(deleteDoc(doc(db, 'bailarines/AAAA2222')));
  await assertFails(deleteDoc(doc(db, 'bailarines/BBBB3333')));
});
test('guía: ve solo las listas que convocan a su bloque', async () => {
  const db = como('guia@t.cl');
  await assertSucceeds(getDocs(listasDe(db, BA)));
  await assertFails(getDocs(collection(db, 'listas')));
  await assertFails(getDocs(listasDe(db, BB)));
  await assertSucceeds(getDoc(doc(db, `listas/${L1}`)));
  await assertFails(getDoc(doc(db, `listas/${L2}`)));
});
test('guía: en una lista conjunta solo registra que marcó', async () => {
  const db = como('guia@t.cl'), ref = doc(db, `listas/${L1}`);
  await assertSucceeds(updateDoc(ref, new FieldPath('by', 'guia@t.cl'), 'b', 'updatedAt', 'b'));
  await assertFails(updateDoc(ref, { nota: 'Cambio' }));
  await assertFails(updateDoc(ref, { bloques: [BA] }));
  await assertFails(deleteDoc(ref));
});
test('guía: crea, edita y borra solo actividades de su bloque', async () => {
  const db = como('guia@t.cl');
  await assertSucceeds(setDoc(doc(db, 'listas/2026-11-05_ensayo'), { fecha: '2026-11-05', tipo: 'ensayo', bloques: [BA] }));
  await assertFails(setDoc(doc(db, 'listas/2026-11-06_ensayo'), { fecha: '2026-11-06', tipo: 'ensayo', bloques: [BA, BB] }));
  await assertFails(setDoc(doc(db, 'listas/2026-11-07_ensayo'), { fecha: '2026-11-07', tipo: 'ensayo', bloques: [BB] }));
  await assertSucceeds(updateDoc(doc(db, `listas/${L3}`), { nota: 'Ensayo corto' }));
  await assertFails(updateDoc(doc(db, `listas/${L3}`), { bloques: [BA, BB] }));
  await assertSucceeds(deleteDoc(doc(db, `listas/${L3}`)));
});
test('guía: lee su perfil y los bloques, pero no administra', async () => {
  const db = como('guia@t.cl');
  await assertSucceeds(getDoc(doc(db, 'profesores/guia@t.cl')));
  await assertFails(getDoc(doc(db, 'profesores/admin2@t.cl')));
  await assertSucceeds(getDocs(collection(db, 'bloques')));
  await assertFails(setDoc(doc(db, 'profesores/otro@t.cl'), { nombre: 'O', rol: 'admin' }));
  await assertFails(setDoc(doc(db, `bloques/${BA}`), { nombre: 'X', color: '#000000' }));
  await assertFails(setDoc(doc(db, 'config/main'), { minimo: 1 }, { merge: true }));
});
test('sub guía: mismos permisos que el guía', async () => {
  const db = como('sub@t.cl');
  await assertSucceeds(getDocs(delBloque(db, BA)));
  await assertFails(getDoc(doc(db, `listas/${L2}`)));
});
test('guía sin bloque, correo no verificado e intruso: sin acceso de profesor', async () => {
  for (const db of [como('sinbloque@t.cl'), como('guia@t.cl', false), como('intruso@t.cl')]) {
    await assertFails(getDocs(delBloque(db, BA)));
    await assertFails(getDoc(doc(db, `listas/${L1}`)));
  }
  await assertFails(getDocs(collection(como('intruso@t.cl'), 'bloques')));
});
test('administrador: valida bloques y perfiles', async () => {
  const db = como('admin2@t.cl');
  await assertFails(setDoc(doc(db, `bloques/${BA}`), { nombre: 'Auqakuna', color: 'rojo', logo: '' }));
  await assertFails(setDoc(doc(db, `bloques/${BA}`), { nombre: 'Auqakuna', color: '#B4432F', logo: 'data:text/html;base64,PGI+' }));
  await assertFails(setDoc(doc(db, `bloques/${BA}`), { nombre: '', color: '#B4432F', logo: '' }));
  await assertSucceeds(setDoc(doc(db, `bloques/${BA}`), { nombre: 'Auqakuna', color: '#B4432F', logo: PNG, orden: 0 }));
  await assertFails(setDoc(doc(db, 'profesores/x@t.cl'), { nombre: 'X', rol: 'jefe' }));
  await assertFails(setDoc(doc(db, 'profesores/x@t.cl'), { nombre: 'X', rol: 'guia' }));
});
