import test from 'node:test';
import assert from 'node:assert/strict';
import { pct, resumenBailarin } from '../src/calculo.js';

test('porcentaje con y sin justificadas', () => {
  assert.equal(pct(3, 1, 1, true), 75);
  assert.equal(pct(3, 1, 1, false), 60);
  assert.equal(pct(0, 0, 2, true), null);
  assert.equal(pct(0, 0, 0, false), null);
});
test('resumen de un bailarín', () => {
  const r = resumenBailarin({
    '2026-11-01_ensayo': { e: 'P' },
    '2026-11-02_ensayo': { e: 'T' },
    '2026-11-03_ensayo': { e: 'F' },
    '2026-11-04_ensayo': { e: 'J', m: 'Enfermo' },
    '2026-11-05_ensayo': { e: 'X' }
  }, { justifOk: true });
  assert.deepEqual({ ...r, pct: Math.round(r.pct * 100) / 100 }, { P: 1, T: 1, F: 1, J: 1, pct: 66.67 });
});
test('resumen vacío', () => {
  assert.deepEqual(resumenBailarin({}, { justifOk: true }), { P: 0, T: 0, F: 0, J: 0, pct: null });
});
