import test from 'node:test';
import assert from 'node:assert/strict';
import { esSid, partesSid, nuevoSid, fechaLocal } from '../src/listas.js';

test('reconoce ids de lista con y sin sufijo', () => {
  assert.equal(esSid('2026-12-17_ensayo'), true);
  assert.equal(esSid('2026-12-17_ensayo_a1b2c'), true);
  assert.equal(esSid('2026-12-17_ensayo_A1B2C'), false);
  assert.equal(esSid('2026-12-17_baile'), false);
  assert.equal(esSid('2026-12-17_ensayo_a1b2'), false);
});
test('separa fecha y tipo aunque haya sufijo', () => {
  assert.deepEqual(partesSid('2026-12-17_presentacion_x9y8z'), { fecha: '2026-12-17', tipo: 'presentacion' });
  assert.deepEqual(partesSid('2026-12-17_ensayo'), { fecha: '2026-12-17', tipo: 'ensayo' });
});
test('el primer id del día no lleva sufijo', () => {
  assert.equal(nuevoSid('2026-12-17', 'ensayo', () => false), '2026-12-17_ensayo');
});
test('el segundo id del mismo día y tipo lleva sufijo', () => {
  const s = nuevoSid('2026-12-17', 'ensayo', (x) => x === '2026-12-17_ensayo');
  assert.match(s, /^2026-12-17_ensayo_[a-z0-9]{5}$/);
  assert.equal(esSid(s), true);
});
test('fecha local de noche no salta al día siguiente', () => {
  assert.equal(fechaLocal(new Date(2026, 11, 17, 23, 30)), '2026-12-17');
  assert.equal(fechaLocal(new Date(2026, 0, 5, 0, 5)), '2026-01-05');
});
