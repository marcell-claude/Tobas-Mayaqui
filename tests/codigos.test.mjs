import test from 'node:test';
import assert from 'node:assert/strict';
import { generarCodigo, normalizarCodigo, formatearCodigo } from '../src/codigos.js';

test('normaliza minúsculas, espacios y guion', () => {
  assert.equal(normalizarCodigo(' k7m2-qx9p '), 'K7M2QX9P');
  assert.equal(normalizarCodigo('k7m2 qx9p'), 'K7M2QX9P');
});
test('rechaza caracteres confundibles y largo incorrecto', () => {
  assert.equal(normalizarCodigo('K7M2QX90'), null);
  assert.equal(normalizarCodigo('K7M2QX9'), null);
  assert.equal(normalizarCodigo(''), null);
  assert.equal(normalizarCodigo(null), null);
});
test('genera códigos válidos y distintos', () => {
  const vistos = new Set();
  for (let i = 0; i < 200; i++) {
    const c = generarCodigo();
    assert.match(c, /^[A-HJ-NP-Z2-9]{8}$/);
    vistos.add(c);
  }
  assert.equal(vistos.size, 200);
});
test('formatea con guion', () => {
  assert.equal(formatearCodigo('K7M2QX9P'), 'K7M2-QX9P');
});
