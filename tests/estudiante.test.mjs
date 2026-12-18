import test from 'node:test';
import assert from 'node:assert/strict';
import { htmlEstudiante } from '../src/ui/estudiante.js';

const base = {
  codigo: 'K7M2QX9P', name: 'Camila Rojas', activo: true, config: { minimo: 75, justifOk: true },
  registros: { '2026-12-17_ensayo': { e: 'P' }, '2026-12-17_ensayo_a1b2c': { e: 'J', m: 'Viaje' } }
};

test('muestra su bloque y las dos actividades del mismo día', () => {
  const h = htmlEstudiante({ ...base, bloque: { id: 'X', nombre: 'Sumaqwarmi', color: '#7B3FA6', logo: '' } });
  assert.match(h, /Sumaqwarmi/);
  assert.match(h, />Su</);
  assert.equal((h.match(/<li>/g) || []).length, 2);
  assert.equal((h.match(/17 dic/g) || []).length, 2);
  assert.match(h, /Viaje/);
});
test('con logo muestra la imagen', () => {
  const logo = 'data:image/png;base64,iVBORw0KGgo=';
  const h = htmlEstudiante({ ...base, bloque: { id: 'X', nombre: 'Sumaqwarmi', color: '#7B3FA6', logo } });
  assert.match(h, /<img class="lg m" src="data:image\/png;base64,iVBORw0KGgo="/);
});
test('sin bloque no falla', () => {
  const h = htmlEstudiante({ ...base, bloque: null });
  assert.match(h, /Camila Rojas/);
  assert.doesNotMatch(h, /Tu bloque/);
});
