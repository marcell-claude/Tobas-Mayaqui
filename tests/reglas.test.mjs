import test, { before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, setDoc, collection, deleteDoc } from 'firebase/firestore';

const DUENO = 'dueno@test.cl';
let env;
before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-tobas',
    firestore: {
      host: '127.0.0.1', port: 8080,
      rules: readFileSync('firestore.rules', 'utf8').replaceAll('__CORREO_DUENO__', DUENO)
    }
  });
});
after(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'bailarines/K7M2QX9P'), { name: 'Ana', registros: {} });
    await setDoc(doc(db, 'listas/2026-11-01_ensayo'), { fecha: '2026-11-01', tipo: 'ensayo' });
    await setDoc(doc(db, 'config/main'), { minimo: 75, justifOk: true });
    await setDoc(doc(db, 'profesores/profe@test.cl'), { nombre: 'Profe' });
  });
});

const anon = () => env.unauthenticatedContext().firestore();
const google = (email, verificado = true) =>
  env.authenticatedContext('u-' + email, { email, email_verified: verificado }).firestore();

test('estudiante sin sesión lee su ficha por código', async () => {
  await assertSucceeds(getDoc(doc(anon(), 'bailarines/K7M2QX9P')));
});
test('estudiante no puede listar bailarines ni leer listas ni profesores', async () => {
  await assertFails(getDocs(collection(anon(), 'bailarines')));
  await assertFails(getDoc(doc(anon(), 'listas/2026-11-01_ensayo')));
  await assertFails(getDoc(doc(anon(), 'profesores/profe@test.cl')));
});
test('estudiante no puede escribir nada', async () => {
  await assertFails(setDoc(doc(anon(), 'bailarines/K7M2QX9P'), { name: 'X' }));
  await assertFails(setDoc(doc(anon(), 'config/main'), { minimo: 1 }));
  await assertFails(deleteDoc(doc(anon(), 'bailarines/K7M2QX9P')));
});
test('config es legible por todos', async () => {
  await assertSucceeds(getDoc(doc(anon(), 'config/main')));
});
test('el dueño lee y escribe todo', async () => {
  const db = google(DUENO);
  await assertSucceeds(getDocs(collection(db, 'bailarines')));
  await assertSucceeds(getDoc(doc(db, 'listas/2026-11-01_ensayo')));
  await assertSucceeds(setDoc(doc(db, 'bailarines/ABCDEFGH'), { name: 'B', registros: {} }));
  await assertSucceeds(setDoc(doc(db, 'profesores/otro@test.cl'), { nombre: 'Otro' }));
  await assertSucceeds(setDoc(doc(db, 'config/main'), { minimo: 80 }));
});
test('el correo del dueño en mayúsculas también es dueño', async () => {
  await assertSucceeds(getDocs(collection(google('Dueno@Test.cl'), 'bailarines')));
});
test('un profesor registrado lee y escribe', async () => {
  const db = google('profe@test.cl');
  await assertSucceeds(getDocs(collection(db, 'bailarines')));
  await assertSucceeds(setDoc(doc(db, 'listas/2026-11-02_ensayo'), { fecha: '2026-11-02' }));
});
test('cuenta Google no autorizada no tiene acceso de profesor', async () => {
  const db = google('intruso@test.cl');
  await assertFails(getDocs(collection(db, 'bailarines')));
  await assertFails(getDoc(doc(db, 'listas/2026-11-01_ensayo')));
  await assertFails(setDoc(doc(db, 'profesores/intruso@test.cl'), { nombre: 'Yo' }));
});
test('correo no verificado no es profesor', async () => {
  await assertFails(getDocs(collection(google(DUENO, false), 'bailarines')));
});
test('el id de bailarín debe ser un código válido', async () => {
  await assertFails(setDoc(doc(google(DUENO), 'bailarines/abc'), { name: 'X', registros: {} }));
});
