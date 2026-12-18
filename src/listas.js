// Identificadores de lista (actividad) y fechas locales.
// Una lista se identifica como "fecha_tipo"; si ese día ya hay una del mismo tipo
// (por ejemplo, un ensayo conjunto y un ensayo extra), las siguientes llevan un sufijo.
export const TIPOS_LISTA = ['ensayo', 'presentacion', 'reunion'];
export const SID_RE = /^\d{4}-\d{2}-\d{2}_(ensayo|presentacion|reunion)(_[a-z0-9]{5})?$/;
const SUFIJO = 'abcdefghijklmnopqrstuvwxyz0123456789';

export function esSid(s) {
  return SID_RE.test(String(s || ''));
}

export function partesSid(sid) {
  const s = String(sid || '');
  return { fecha: s.slice(0, 10), tipo: s.slice(11).split('_')[0] };
}

export function nuevoSid(fecha, tipo, ocupado, rand = Math.random) {
  const base = fecha + '_' + tipo;
  if (!ocupado(base)) return base;
  let s;
  do {
    let x = '';
    for (let i = 0; i < 5; i++) x += SUFIJO[Math.floor(rand() * SUFIJO.length)];
    s = base + '_' + x;
  } while (ocupado(s));
  return s;
}

export function fechaLocal(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}
