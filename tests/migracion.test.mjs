import test from 'node:test';
import assert from 'node:assert/strict';
import { desdeV1 } from '../src/migracion.js';

const v1 = {
  app: 'tobas-mayaqui-asistencia', version: 1,
  dancers: {
    a1: { name: 'Ana Pérez', cat: '', alta: '2026-07-01', activo: true },
    b2: { name: 'Beto Soto', cat: 'Jóvenes', alta: '', activo: false }
  },
  sessions: {
    '2026-07-17_ensayo': { fecha: '2026-07-17', tipo: 'ensayo', records: { a1: 'P', b2: 'N' }, motivos: { b2: 'Viaje' }, nota: 'Corto', titulo: '', by: { u_x: 't' }, updatedAt: '2026-07-18T00:00:00Z' },
    '2026-07-19_presentacion': { fecha: '2026-07-19', tipo: 'presentacion', records: { a1: 'J', b2: 'F' }, motivos: { a1: 'Enferma' }, nota: '', titulo: 'Aniversario', by: {}, updatedAt: '2026-07-20T00:00:00Z' },
    'basura': { records: { a1: 'P' } }
  },
  config: { minimo: 80, justifOk: false }
};

test('convierte v1 a registros por bailarín', () => {
  let n = 0;
  const codigos = ['AAAAAAAA', 'AAAAAAAA', 'BBBBBBBB'];
  const r = desdeV1(v1, () => codigos[n++]);
  assert.equal(r.version, 2);
  assert.deepEqual(Object.keys(r.bailarines).sort(), ['AAAAAAAA', 'BBBBBBBB']);
  const ana = r.bailarines.AAAAAAAA, beto = r.bailarines.BBBBBBBB;
  assert.equal(ana.idAntiguo, 'a1');
  assert.equal(ana.name, 'Ana Pérez');
  assert.deepEqual(ana.registros, {
    '2026-07-17_ensayo': { e: 'P' },
    '2026-07-19_presentacion': { e: 'J', m: 'Enferma' }
  });
  assert.equal(beto.activo, false);
  assert.equal(beto.cat, 'Jóvenes');
  assert.deepEqual(beto.registros, {
    '2026-07-17_ensayo': { m: 'Viaje' },
    '2026-07-19_presentacion': { e: 'F' }
  });
  assert.deepEqual(Object.keys(r.listas).sort(), ['2026-07-17_ensayo', '2026-07-19_presentacion']);
  assert.equal(r.listas['2026-07-17_ensayo'].nota, 'Corto');
  assert.equal(r.listas['2026-07-19_presentacion'].titulo, 'Aniversario');
  assert.deepEqual(r.listas['2026-07-17_ensayo'].by, {});
  assert.deepEqual(r.config, { minimo: 80, justifOk: false });
});
test('rechaza archivos que no son respaldos', () => {
  assert.throws(() => desdeV1({ foo: 1 }, () => 'AAAAAAAA'));
});
