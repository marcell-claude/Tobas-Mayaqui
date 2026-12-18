import test from 'node:test';
import assert from 'node:assert/strict';
import { PALETA, LOGO_MAX, iniciales, colorValido, logoValido, nuevoIdBloque, ordenarBloques } from '../src/bloques.js';

test('paleta y límite del logo', () => {
  assert.deepEqual(PALETA, ['#B4432F', '#7B3FA6', '#16756A', '#C27C0E', '#2F5BB7', '#B0306A', '#4E7D23', '#5B5F6B']);
  assert.equal(LOGO_MAX, 200000);
});
test('iniciales del bloque', () => {
  assert.equal(iniciales('sumaqwarmi'), 'Su');
  assert.equal(iniciales('  Alkamari '), 'Al');
  assert.equal(iniciales('  '), '?');
});
test('colores válidos', () => {
  assert.equal(colorValido('#B4432F'), true);
  assert.equal(colorValido('#b4432f'), true);
  assert.equal(colorValido('red'), false);
  assert.equal(colorValido('#B4432'), false);
});
test('logos válidos', () => {
  assert.equal(logoValido('data:image/png;base64,iVBORw0KGgo='), true);
  assert.equal(logoValido('data:image/jpeg;base64,/9j/4AAQ'), true);
  assert.equal(logoValido('data:text/html;base64,PGI+'), false);
  assert.equal(logoValido('data:image/png;base64,' + 'A'.repeat(200000)), false);
  assert.equal(logoValido(''), false);
});
test('id de bloque aleatorio de 20 caracteres', () => {
  const a = nuevoIdBloque(), b = nuevoIdBloque();
  assert.match(a, /^[A-Za-z0-9]{20}$/);
  assert.notEqual(a, b);
});
test('ordena por orden y luego por nombre', () => {
  const r = ordenarBloques([{ orden: 2, nombre: 'B' }, { orden: 1, nombre: 'Z' }, { orden: 1, nombre: 'A' }]);
  assert.deepEqual(r.map((x) => x.nombre), ['A', 'Z', 'B']);
});
