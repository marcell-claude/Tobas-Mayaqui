import { partesSid, fechaLocal } from '../listas.js';
import { iniciales } from '../bloques.js';
// Utilidades compartidas por las pantallas.
export const TIPOS = { ensayo: 'Ensayo', presentacion: 'Presentación', reunion: 'Reunión' };
export const EST = { P: 'Presente', T: 'Tarde', F: 'Falta', J: 'Justificada' };

export const $ = (s) => document.querySelector(s);
export function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
export function norm(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim(); }
const pad = (n) => String(n).padStart(2, '0');
export function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
export function todayStr() { return fechaLocal(); }
export function addDays(s, n) { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return ymd(d); }
export function capi(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
export function fmtLong(s) { return new Date(s + 'T12:00:00').toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' }); }
export function fmtFull(s) { return new Date(s + 'T12:00:00').toLocaleDateString('es-CL', { day: 'numeric', month: 'long', year: 'numeric' }); }
export function fmtDow(s) { return new Date(s + 'T12:00:00').toLocaleDateString('es-CL', { weekday: 'short', day: 'numeric', month: 'short' }); }
export function fmtShort(s) { const p = s.split('-'); return p[2] + '/' + p[1]; }
export function fmtTime(iso) {
  try { const d = new Date(iso); return d.toLocaleDateString('es-CL', { day: 'numeric', month: 'short' }) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); } catch (e) { return ''; }
}
export const splitSid = partesSid;
export function lvl(p, min) { if (p == null) return 'none'; return p >= min ? 'ok' : (p >= min - 15 ? 'warnc' : 'badc'); }

export const guardado = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* sin almacenamiento */ } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { /* sin almacenamiento */ } }
};

let toastT, toastFn = null;
export function toast(msg, label, fn) {
  const t = $('#toast');
  toastFn = fn || null;
  t.innerHTML = '<span>' + esc(msg) + '</span>' + (label ? '<button type="button" id="toastBtn">' + esc(label) + '</button>' : '');
  t.hidden = false;
  clearTimeout(toastT);
  toastT = setTimeout(() => { t.hidden = true; toastFn = null; }, label ? 6500 : 3500);
}
export function iniciarToast() {
  $('#toast').addEventListener('click', (e) => {
    if (e.target.id === 'toastBtn' && toastFn) { const f = toastFn; toastFn = null; $('#toast').hidden = true; f(); }
  });
}

export function descargar(nombre, blob, okMsg) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  if (okMsg) toast(okMsg);
}

export async function copiar(texto, okMsg) {
  try { await navigator.clipboard.writeText(texto); toast(okMsg || 'Copiado.'); return true; } catch (e) {
    const ta = document.createElement('textarea');
    ta.value = texto; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
    ta.remove();
    toast(ok ? (okMsg || 'Copiado.') : 'No se pudo copiar. Mantén presionado el texto para copiarlo.');
    return ok;
  }
}

export function mostrar(id) {
  for (const p of ['arranque', 'pantalla-aviso', 'pantalla-inicio', 'pantalla-estudiante', 'app-profesor']) {
    document.getElementById(p).hidden = p !== id;
  }
  window.scrollTo(0, 0);
}

// Logo de un bloque: su imagen, o un cuadrado de su color con las dos primeras letras.
// Tamaños con la clase: xs, s, m, l, xl.
export function logoBloque(b, clase = '') {
  if (!b) return '';
  const c = 'lg' + (clase ? ' ' + clase : '');
  if (b.logo) return '<img class="' + c + '" src="' + esc(b.logo) + '" alt="">';
  return '<span class="' + c + '" style="--c:' + esc(b.color) + '" aria-hidden="true">' + esc(iniciales(b.nombre)) + '</span>';
}
