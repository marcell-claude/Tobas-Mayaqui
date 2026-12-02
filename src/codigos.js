// Códigos secretos de estudiante: 8 caracteres sin letras/números confundibles (0/O, 1/I).
export const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const VALIDO = /^[A-HJ-NP-Z2-9]{8}$/;

function azarSeguro() {
  const a = new Uint32Array(1);
  globalThis.crypto.getRandomValues(a);
  return a[0] / 4294967296;
}

export function generarCodigo(rand = azarSeguro) {
  let c = '';
  for (let i = 0; i < 8; i++) c += ALFABETO[Math.floor(rand() * ALFABETO.length)];
  return c;
}

export function normalizarCodigo(input) {
  const c = String(input ?? '').toUpperCase().replace(/[\s-]/g, '');
  return VALIDO.test(c) ? c : null;
}

export function formatearCodigo(c) {
  return String(c).slice(0, 4) + '-' + String(c).slice(4);
}
