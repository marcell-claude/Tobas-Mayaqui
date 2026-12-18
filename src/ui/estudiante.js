// Vista de estudiante: solo lectura de su propia ficha.
import { resumenBailarin } from '../calculo.js';
import { formatearCodigo } from '../codigos.js';
import { esSid } from '../listas.js';
import { TIPOS, EST, esc, capi, fmtDow, lvl, splitSid, logoBloque } from './comun.js';

const VALID = { test: esSid };

export function htmlEstudiante(f) {
  const r = resumenBailarin(f.registros, f.config), min = f.config.minimo, l = lvl(r.pct, min);
  const items = Object.entries(f.registros)
    .filter(([sid, x]) => VALID.test(sid) && x && x.e)
    .sort(([a], [b]) => b.localeCompare(a));
  let msg;
  if (r.pct == null) msg = 'Todavía no tienes asistencias registradas.';
  else if (r.pct >= min) msg = 'Vas sobre el mínimo esperado de <b>' + min + '%</b>. ¡Sigue así!';
  else msg = 'Estás bajo el mínimo esperado de <b>' + min + '%</b>.';
  const hist = items.map(([sid, x]) => {
    const sp = splitSid(sid);
    return '<li><span>' + esc(capi(fmtDow(sp.fecha))) + ' · ' + esc(TIPOS[sp.tipo] || sp.tipo) + '</span><span class="st ' + x.e + '">' + EST[x.e] + '</span>' +
      (x.m ? '<span class="m">' + esc(x.m) + '</span>' : '') + '</li>';
  }).join('');
  return '<header class="est-head"><div class="brand"><img class="logo" src="logo.jpg" alt="" width="44" height="44"><div><h1 style="font:700 22px/1 var(--font-display)">Tobas Mayaqui</h1><p class="small muted">Mi asistencia</p></div></div>' +
    '<button class="btn quiet sm" type="button" data-est="salir" style="color:var(--muted)">Salir</button></header>' +
    (f.bloque ? '<div class="blkrow est-blk">' + logoBloque(f.bloque, 'm') + '<div><span class="lbl">Tu bloque</span><b class="bn">' + esc(f.bloque.nombre) + '</b></div></div>' : '') +
    '<h2 class="est-name">' + esc(f.name) + '</h2>' +
    '<p class="small muted">Código ' + esc(formatearCodigo(f.codigo)) + (f.activo ? '' : ' · dado de baja') + '</p>' +
    '<div class="card est-hero"><div class="hero"><div class="big ' + l + '">' + (r.pct == null ? '—' : Math.round(r.pct) + '<small>%</small>') + '</div>' +
    '<p class="msg">' + msg + '</p></div></div>' +
    '<div class="counts"><div><b>' + r.P + '</b><span>Presente</span></div><div><b>' + r.T + '</b><span>Tarde</span></div><div><b>' + r.J + '</b><span>Justificada</span></div><div><b>' + r.F + '</b><span>Falta</span></div></div>' +
    '<h2 class="sec">Historial</h2>' +
    (hist ? '<ul class="hist" style="margin-top:0">' + hist + '</ul>' : '<div class="card empty"><p>Aún no hay listas con tu nombre.</p></div>') +
    '<p class="small muted est-foot">Llegar tarde cuenta como asistencia.' + (f.config.justifOk ? ' Las faltas justificadas no bajan tu porcentaje.' : '') + '</p>';
}
