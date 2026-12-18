// Bloques de la agrupación (Auqakuna, Sumaqwarmi, Alkamari, …): colores, logos e ids.
export const PALETA = ['#B4432F', '#7B3FA6', '#16756A', '#C27C0E', '#2F5BB7', '#B0306A', '#4E7D23', '#5B5F6B'];
export const LOGO_MAX = 200000;
const ID_ALFABETO = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const LOGO_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

export function iniciales(nombre) {
  const t = String(nombre || '').trim();
  return t ? t.charAt(0).toUpperCase() + t.charAt(1).toLowerCase() : '?';
}

export function colorValido(c) {
  return /^#[0-9A-Fa-f]{6}$/.test(String(c || ''));
}

export function logoValido(s) {
  return typeof s === 'string' && s.length <= LOGO_MAX && LOGO_RE.test(s);
}

function azarSeguro() {
  const a = new Uint32Array(1);
  globalThis.crypto.getRandomValues(a);
  return a[0] / 4294967296;
}

export function nuevoIdBloque(rand = azarSeguro) {
  let s = '';
  for (let i = 0; i < 20; i++) s += ID_ALFABETO[Math.floor(rand() * ID_ALFABETO.length)];
  return s;
}

export function ordenarBloques(lista) {
  return lista.slice().sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0) || String(a.nombre).localeCompare(String(b.nombre), 'es'));
}
