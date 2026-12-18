// Pantalla de profesor: adaptación de la app original (Lista, Panel, Bailarines)
// sobre la capa de datos de Firestore. Estados: P, T, J, F; sin marca no cuenta.
import { pct } from '../calculo.js';
import { formatearCodigo } from '../codigos.js';
import { esSid } from '../listas.js';
import { iniciarBloquesAdmin } from './bloques-admin.js';
import {
  TIPOS, EST, $, esc, norm, todayStr, addDays, capi, fmtLong, fmtFull, fmtDow, fmtShort, fmtTime,
  splitSid, lvl, toast, descargar, copiar, logoBloque
} from './comun.js';

const VALID = { test: esSid };
const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'], MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const VACIO = { dancers: {}, sessions: {}, bloques: [], config: { minimo: 75, justifOk: true }, profesores: [], pendientes: false, cargado: false };

export function iniciarProfesor({ datos, yo, salir }) {
  const correo = yo.correo, esAdmin = yo.rol === 'admin';
  const VISTAS = esAdmin ? ['lista', 'panel', 'bailarines', 'bloques'] : ['lista', 'panel', 'bailarines'];
  const S = {
    real: VACIO, ready: false, sinPermiso: false,
    view: 'lista', sid: datos.proponerSid(todayStr(), 'ensayo'), busca: '', bf: '', soloSin: false, expanded: null,
    panel: { rango: 'todo', tipo: 'todos', bloque: '', orden: 'asc' }, chartSel: null, ficha: null,
    editing: null, armed: null, restore: null, picked: false, stripSel: '', nueva: null,
    migracion: '', // '', 'corriendo' o 'fallo'
    nuevas: {} // bloques de actividades recién creadas o movidas, hasta que llegue su documento
  };

  /* ---------- lectura ---------- */
  const data = () => S.real;
  function cfg() { const c = data().config || {}; return { minimo: Number(c.minimo) || 75, justifOk: c.justifOk !== false, lastBackup: c.ultimoRespaldo || '' }; }
  const sid = () => S.sid;
  const serverSess = (id) => data().sessions[id] || null;
  function sessExists(id) { return !!serverSess(id); }
  function recordsOf(id) { return Object.assign({}, (serverSess(id) || {}).records || {}); }
  function motivosOf(id) { return Object.assign({}, (serverSess(id) || {}).motivos || {}); }
  function notaOf(id) { return (serverSess(id) || {}).nota || ''; }
  function dayShort(f) { const d = new Date(f + 'T12:00:00'); return DIAS[d.getDay()] + ' ' + d.getDate(); }
  function dayMonth(f) { const d = new Date(f + 'T12:00:00'); return DIAS[d.getDay()] + ' ' + d.getDate() + ' ' + MESES[d.getMonth()]; }
  function cmpSid(a, b) { const x = splitSid(a), y = splitSid(b); return x.fecha.localeCompare(y.fecha) || x.tipo.localeCompare(y.tipo) || a.localeCompare(b); }
  function sessionIds() { return Object.keys(data().sessions).filter((v) => VALID.test(v)).sort(cmpSid); }
  const bloqueDe = (id) => data().bloques.find((b) => b.id === id) || null;
  const todosLosBloques = () => data().bloques.map((b) => b.id);
  // Bloques convocados a una actividad tal como están guardados (o los de por defecto si es nueva).
  function bloquesReales(id) {
    const s = serverSess(id);
    if (s && s.bloques && s.bloques.length) return s.bloques.slice();
    if (S.nuevas[id]) return S.nuevas[id].slice();
    return esAdmin ? todosLosBloques() : [yo.bloque];
  }
  // Los que este usuario puede ver: todos para el administrador, solo el suyo para un guía.
  function bloquesDe(id) { const bl = bloquesReales(id); return esAdmin ? bl : bl.filter((b) => b === yo.bloque); }
  function esParcial(id) { const s = serverSess(id), bl = (s && s.bloques) || []; return bl.length > 0 && bl.length < data().bloques.length; }
  function convocado(x, id) { return x.bloque ? bloquesDe(id).includes(x.bloque) : esAdmin; }
  // Un guía solo cambia (nota, fecha, borrar) las actividades que son solo de su bloque.
  function puedeEditar(id) {
    if (esAdmin) return true;
    const s = serverSess(id);
    return !s || (s.bloques.length === 1 && s.bloques[0] === yo.bloque);
  }
  function expected(x, fecha, recs) { return !!recs[x.id] || !x.alta || x.alta <= fecha; }
  function sessStatus(id, act) {
    const sp = splitSid(id), recs = recordsOf(id);
    let marked = 0, unm = 0;
    act.forEach((x) => {
      if (!convocado(x, id)) return;
      if (recs[x.id]) marked++; else if (expected(x, sp.fecha, recs)) unm++;
    });
    return { st: marked ? 'done' : 'none', unm };
  }
  function pickDefault() {
    const t = todayStr(), act = activeDancers(), ids = sessionIds();
    if (!ids.length) return null;
    const stat = (id) => sessStatus(id, act).st;
    const td = ids.filter((id) => splitSid(id).fecha === t);
    if (td.length) return td.filter((id) => stat(id) !== 'done')[0] || td[0];
    const lim = addDays(t, -14);
    const late = ids.filter((id) => { const f = splitSid(id).fecha; return f < t && f >= lim && stat(id) === 'none'; });
    if (late.length) return late[late.length - 1];
    const fut = ids.filter((id) => splitSid(id).fecha > t);
    if (fut.length) return fut[0];
    return ids[ids.length - 1];
  }
  function pick() {
    S.sid = pickDefault() || datos.proponerSid(todayStr(), 'ensayo');
    S.expanded = null; S.armed = null; S.soloSin = false; S.bf = '';
  }
  function allDancers() {
    const d = data().dancers;
    return Object.keys(d).map((id) => { const x = d[id] || {}; return { id, name: x.name || '', bloque: x.bloque || '', alta: x.alta || '', activo: x.activo !== false }; })
      .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }
  const activeDancers = () => allDancers().filter((x) => x.activo);
  function nombreProfe(c) {
    if (c === correo) return 'ti';
    const p = data().profesores.find((x) => x.correo === c);
    return (p && p.nombre) || c;
  }

  /* ---------- escrituras ---------- */
  function guardWrite() {
    if (S.sinPermiso) { toast('Tu cuenta ya no tiene permiso de profesor.'); return false; }
    if (!S.ready) { toast('Espera un momento, la app se está conectando.'); return false; }
    return true;
  }
  function w(p, msg) {
    return p.catch((e) => {
      if (e && e.code === 'permission-denied') { S.sinPermiso = true; renderAll(true); toast('Tu cuenta ya no tiene permiso de profesor.'); }
      else toast(msg || 'No se pudo guardar. Revisa la conexión.');
      throw e;
    });
  }
  const callar = () => {};
  function setMarks(id, map, undoMsg) {
    if (!guardWrite()) return;
    const recs = recordsOf(id), prev = {};
    Object.keys(map).forEach((k) => { prev[k] = recs[k] || null; });
    w(datos.marcar(id, map, correo)).catch(callar);
    if (undoMsg) toast(undoMsg, 'Deshacer', () => { w(datos.marcar(id, prev, correo)).catch(callar); });
  }
  function deleteSession(id) {
    if (!guardWrite()) return;
    const copia = JSON.parse(JSON.stringify(serverSess(id) || {}));
    w(datos.eliminarLista(id), 'No se pudo eliminar la lista. Revisa la conexión.').catch(callar);
    S.armed = null; $('#opts').open = false; pick(); renderAll();
    toast('Actividad eliminada.', 'Deshacer', () => {
      S.sid = id; S.picked = true;
      w(datos.ponerLista(id, copia)).catch(callar);
      renderAll();
    });
  }
  function moveSession(id, nf, nt) {
    if (!guardWrite()) return;
    if (!nf) { toast('Elige la nueva fecha.'); return; }
    const old = splitSid(id);
    if (nf === old.fecha && nt === old.tipo) { toast('La lista ya tiene esa fecha y actividad.'); return; }
    const conv = bloquesReales(id), r = datos.moverLista(id, nf, nt);
    S.nuevas[r.sid] = conv;
    w(r.guardado, 'No se pudo mover la lista. Revisa la conexión.').catch(callar);
    S.sid = r.sid; $('#opts').open = false; renderAll();
    toast('Lista movida al ' + fmtDow(nf) + '.', 'Deshacer', () => {
      const r2 = datos.moverLista(r.sid, old.fecha, old.tipo);
      S.nuevas[r2.sid] = conv;
      w(r2.guardado).catch(callar);
      S.sid = r2.sid; renderAll();
    });
  }
  function cambiarConvocados(id, b) {
    if (!guardWrite()) return;
    const bl = bloquesReales(id), nuevo = bl.includes(b) ? bl.filter((x) => x !== b) : bl.concat(b);
    if (!nuevo.length) { toast('Tiene que ir al menos un bloque.'); return; }
    const orden = todosLosBloques().filter((x) => nuevo.includes(x)).concat(nuevo.filter((x) => !todosLosBloques().includes(x)));
    datos.cambiarBloquesLista(id, orden).catch((e) => {
      if (e && e.message === 'tiene-marcas') toast('No puedes quitar ese bloque: ya tiene marcas en esta actividad.');
      else if (e && e.code === 'permission-denied') { S.sinPermiso = true; renderAll(true); }
      else toast('No se pudieron cambiar los bloques. Revisa la conexión.');
    });
  }
  function editDancer(id, patch, msg) {
    if (!guardWrite()) return;
    w(datos.editarBailarin(id, patch), msg || 'No se pudo guardar el cambio en la lista de bailarines.').catch(callar);
  }
  function saveConfig(patch) {
    if (!guardWrite()) return;
    w(datos.guardarConfig(patch), 'No se pudo guardar el ajuste.').catch(callar);
  }
  function addDancers(names, bloque) {
    const exist = {}; allDancers().forEach((x) => { exist[norm(x.name)] = 1; });
    const nuevos = []; let dup = 0;
    names.forEach((raw) => {
      const nm = String(raw).replace(/^\s*\d+[.)-]\s*/, '').replace(/\s+/g, ' ').trim();
      if (!nm) return;
      if (exist[norm(nm)]) { dup++; return; }
      exist[norm(nm)] = 1; nuevos.push({ name: nm, bloque: esAdmin ? bloque : yo.bloque });
    });
    if (!nuevos.length) { toast(dup ? 'Esos nombres ya estaban en la lista.' : 'No hay nombres para agregar.'); return false; }
    if (!guardWrite()) return false;
    w(datos.agregarBailarines(nuevos)).catch(callar);
    const n = nuevos.length;
    toast(n === 1 ? 'Bailarín agregado.' : n + ' bailarines agregados' + (dup ? ' (' + dup + ' ya estaban).' : '.'));
    return true;
  }

  /* ---------- cálculo ---------- */
  const pctOf = (asist, F, J) => pct(asist, F, J, cfg().justifOk);
  function computeStats() {
    const d = data(), c = cfg(), today = todayStr(), pf = S.panel;
    const minDate = pf.rango === 'todo' ? '' : addDays(today, -Number(pf.rango));
    const filtroB = esAdmin ? (pf.bloque || '') : yo.bloque;
    const act = activeDancers().filter((x) => !filtroB || x.bloque === filtroB);
    const sess = Object.keys(d.sessions)
      .map((id) => { const sp = splitSid(id), s = serverSess(id) || {}; return { id, fecha: s.fecha || sp.fecha, tipo: s.tipo || sp.tipo, records: recordsOf(id), motivos: motivosOf(id), nota: notaOf(id) }; })
      .filter((s) => {
        if (!s.fecha) return false;
        if (minDate && s.fecha < minDate) return false;
        if (pf.tipo !== 'todos' && s.tipo !== pf.tipo) return false;
        if (filtroB && !bloquesReales(s.id).includes(filtroB) && !act.some((x) => s.records[x.id])) return false;
        return Object.keys(s.records).some((k) => s.records[k]);
      }).sort((a, b) => a.fecha.localeCompare(b.fecha) || a.tipo.localeCompare(b.tipo));
    const G = { P: 0, T: 0, F: 0, J: 0 };
    const dancers = act.map((x) => {
      const k = { P: 0, T: 0, F: 0, J: 0 }; let streak = 0;
      sess.forEach((s) => { const v = s.records[x.id]; if (v && k[v] != null) k[v]++; });
      for (let i = sess.length - 1; i >= 0; i--) { const v = sess[i].records[x.id]; if (v === 'F') streak++; else if (v === 'P' || v === 'T') break; }
      G.P += k.P; G.T += k.T; G.F += k.F; G.J += k.J;
      return { id: x.id, name: x.name, bloque: x.bloque, P: k.P, T: k.T, F: k.F, J: k.J, pct: pctOf(k.P + k.T, k.F, k.J), streak };
    });
    const perSess = sess.map((s) => {
      const k = { P: 0, T: 0, F: 0, J: 0 }; let unm = 0;
      act.forEach((x) => {
        const v = s.records[x.id];
        if (v && k[v] != null) k[v]++;
        else if (!v && convocado(x, s.id) && expected(x, s.fecha, s.records)) unm++;
      });
      return { id: s.id, fecha: s.fecha, tipo: s.tipo, pres: k.P + k.T, marked: k.P + k.T + k.F + k.J, unm, pct: pctOf(k.P + k.T, k.F, k.J) };
    });
    const visibles = (esAdmin ? data().bloques : data().bloques.filter((b) => b.id === yo.bloque)).filter((b) => !filtroB || b.id === filtroB);
    const porBloque = visibles.map((b) => {
      const o = { ...b, n: 0, P: 0, F: 0, J: 0 };
      dancers.forEach((x) => { if (x.bloque === b.id) { o.n++; o.P += x.P + x.T; o.F += x.F; o.J += x.J; } });
      o.pct = pctOf(o.P, o.F, o.J);
      return o;
    });
    return { sess, dancers, perSess, group: { pct: pctOf(G.P + G.T, G.F, G.J) }, porBloque, min: c.minimo };
  }
  function periodLabel(st) {
    const r = { todo: 'Todo el historial', 90: 'Últimos 90 días', 30: 'Últimos 30 días' }[S.panel.rango];
    const t = S.panel.tipo === 'todos' ? 'todas las actividades' : ({ ensayo: 'solo ensayos', presentacion: 'solo presentaciones', reunion: 'solo reuniones' }[S.panel.tipo]);
    const fb = esAdmin ? S.panel.bloque : yo.bloque, bk = fb ? bloqueDe(fb) : null;
    const c = bk ? ' · ' + bk.nombre : '';
    const span = st && st.sess.length ? ' (' + fmtFull(st.sess[0].fecha) + ' – ' + fmtFull(st.sess[st.sess.length - 1].fecha) + ')' : '';
    return r + span + ' · ' + t + c;
  }

  /* ---------- render: cabecera ---------- */
  function renderHeader() {
    let t = 'Conectando…', c = '';
    if (S.sinPermiso) { t = 'Sin permiso'; c = 'bad'; }
    else if (!navigator.onLine) { t = 'Sin conexión'; c = 'warn'; }
    else if (!S.ready) { t = 'Conectando…'; c = ''; }
    else if (data().pendientes) { t = 'Guardando…'; c = 'warn'; }
    else { t = 'Guardado'; c = 'ok'; }
    const el = $('#sync'); el.className = 'sync ' + c; el.lastElementChild.textContent = t;
  }
  function renderBanner() {
    let h = '';
    if (S.sinPermiso) h = '<div class="note bad">Esta cuenta no tiene permiso de profesor. Pide a quien administra la app que agregue tu correo.</div>';
    else if (S.migracion === 'corriendo') h = '<div class="note">Preparando bloques…</div>';
    else if (S.migracion === 'fallo') h = '<div class="note bad">No se pudieron preparar los bloques. Revisa la conexión y que las reglas nuevas estén publicadas en Firebase, y vuelve a abrir la app.</div>';
    else if (!navigator.onLine) h = '<div class="note warn">Sin señal. Las marcas quedan guardadas en este celular y se envían solas cuando vuelva la conexión.</div>';
    $('#banner').innerHTML = h;
  }
  function emptyState() {
    return '<div class="card empty"><h2>Aún no hay bailarines</h2><p>Agrega los nombres una sola vez, pegando la columna de tu Excel, o restaura un respaldo. Después, pasar lista es un toque por persona.</p>' +
      '<button class="btn primary" data-tab="bailarines" type="button">Agregar bailarines</button></div>';
  }

  /* ---------- render: lista ---------- */
  function renderOpts(id, exists, recs) {
    const by = (serverSess(id) || {}).by || {}, ids = Object.keys(by);
    let reg = '';
    if (!Object.keys(recs).some((k) => recs[k])) reg = 'Todavía no se pasa lista.';
    else if (ids.length) {
      const names = ids.sort((a, b) => String(by[b]).localeCompare(String(by[a]))).map(nombreProfe);
      const last = ids.map((i) => by[i]).sort().pop();
      reg = 'Registrada por ' + names.join(', ') + ' · última edición ' + fmtTime(last);
    } else reg = 'Lista traída desde la app anterior.';
    $('#regPor').textContent = reg;
    const editable = puedeEditar(id), nota = $('#nota');
    nota.closest('label').hidden = !editable;
    if (document.activeElement !== nota) nota.value = notaOf(id);
    $('#movBox').hidden = !(exists && editable); $('#delBtn').hidden = !(exists && editable);
    const sp = splitSid(id);
    if (document.activeElement !== $('#movFecha')) $('#movFecha').value = sp.fecha;
    if (document.activeElement !== $('#movTipo')) $('#movTipo').value = sp.tipo;
    const conv = $('#convBox');
    conv.hidden = !(esAdmin && exists && data().bloques.length > 1);
    if (!conv.hidden) {
      const bl = bloquesReales(id);
      $('#convChips').innerHTML = data().bloques.map((b) => '<button type="button" class="chip" data-conv="' + esc(b.id) + '" aria-pressed="' + bl.includes(b.id) + '">' + logoBloque(b, 's') + esc(b.nombre) + '</button>').join('');
    }
    const del = $('#delBtn');
    if (S.armed === 'del:' + id) { del.className = 'btn sm armed'; del.textContent = 'Toca otra vez para eliminar'; }
    else { del.className = 'btn sm danger'; del.textContent = 'Eliminar esta actividad'; }
  }
  function rowHtml(x, v, mot) {
    let h = '<li class="row" data-id="' + esc(x.id) + '" data-s="' + (v || '') + '"><button class="who" type="button" data-act="expand" aria-expanded="' + (S.expanded === x.id) + '"><span class="n">' + esc(x.name) + '</span>' + (mot ? '<span class="c">' + esc(mot) + '</span>' : '') + '</button>' +
      '<div class="seg">' + ['P', 'T', 'J', 'F'].map((k) => '<button type="button" data-v="' + k + '" aria-pressed="' + (v === k) + '" aria-label="' + EST[k] + ': ' + esc(x.name) + '">' + k + '</button>').join('') + '</div>';
    if (S.expanded === x.id) {
      h += '<div class="more"><input type="text" class="motivo" data-id="' + esc(x.id) + '" value="' + esc(mot || '') + '" placeholder="Motivo o comentario (opcional)" aria-label="Motivo de ' + esc(x.name) + '">' +
        (v ? '<div class="inline"><button class="btn sm" type="button" data-act="clear">Quitar marca</button></div>' : '') + '</div>';
    }
    return h + '</li>';
  }
  function renderStrip(act) {
    const row = $('#stripRow'), note = $('#stripNote');
    row.hidden = !act.length; note.hidden = !act.length;
    if (!act.length) return;
    const t = todayStr(), cur = sid(), all = sessionIds();
    const ids = all.slice(); if (ids.indexOf(cur) < 0) ids.push(cur);
    ids.sort(cmpSid);
    const past = ids.filter((i) => splitSid(i).fecha < t), rest = ids.filter((i) => splitSid(i).fecha >= t);
    const win = past.slice(-10).concat(rest.slice(0, 12));
    if (win.indexOf(cur) < 0) { win.push(cur); win.sort(cmpSid); }
    const lab = (f) => f === t ? 'Hoy' : (f === addDays(t, 1) ? 'Mañana' : dayMonth(f));
    const html = win.map((i) => {
      const sp = splitSid(i), ex = sessExists(i), st = sessStatus(i, act).st;
      const dot = st === 'none' ? (sp.fecha < t ? 'late' : 'none') : st;
      const ttl = (serverSess(i) || {}).titulo || '';
      const txt = st === 'done' ? 'con marcas' : (sp.fecha < t ? 'sin pasar lista' : 'sin marcas');
      const parcial = esParcial(i) ? serverSess(i).bloques : [];
      const logos = parcial.slice(0, 3).map((b) => logoBloque(bloqueDe(b), 'xs')).join('');
      const quienes = parcial.length ? ', ' + parcial.map((b) => (bloqueDe(b) || {}).nombre).filter(Boolean).join(' y ') : '';
      return '<button type="button" class="sc' + (ex ? '' : ' virtual') + '" data-sess="' + esc(i) + '" data-st="' + dot + '" aria-pressed="' + (i === cur) + '" aria-label="' + esc(lab(sp.fecha) + ', ' + TIPOS[sp.tipo] + (ttl ? ', ' + ttl : '') + quienes + ', ' + txt) + '"><span class="d">' + esc(lab(sp.fecha)) + '</span><span class="t">' + esc(TIPOS[sp.tipo]) + logos + '</span><i class="dot"></i></button>';
    }).join('');
    const strip = $('#strip'), prev = strip.scrollLeft;
    strip.innerHTML = html;
    if (S.stripSel !== cur) {
      S.stripSel = cur;
      const el = strip.querySelector('[aria-pressed="true"]');
      if (el) strip.scrollLeft = el.offsetLeft - (strip.clientWidth - el.offsetWidth) / 2;
    } else strip.scrollLeft = prev;
    const parts = [];
    const hasToday = all.some((i) => splitSid(i).fecha === t);
    if (!hasToday && splitSid(cur).fecha !== t) parts.push('<span>Hoy no hay actividad.</span><button class="btn quiet" type="button" data-act="hoyEnsayo">Pasar lista de ensayo hoy</button>');
    const pend = all.filter((i) => { const f = splitSid(i).fecha; return f < t && i !== cur && sessStatus(i, act).st === 'none'; }).reverse();
    if (pend.length) parts.push('<span>Sin pasar lista:</span>' + pend.slice(0, 3).map((i) => { const sp = splitSid(i); return '<button class="btn quiet" type="button" data-sess="' + esc(i) + '">' + esc(dayMonth(sp.fecha)) + (sp.tipo === 'ensayo' ? '' : ' · ' + esc(TIPOS[sp.tipo])) + '</button>'; }).join('') + (pend.length > 3 ? '<span>y ' + (pend.length - 3) + ' más</span>' : ''));
    note.innerHTML = parts.join('');
  }
  function nuevaDays() {
    const t = todayStr(), out = [];
    for (let i = 0; i < 14; i++) out.push(addDays(t, i));
    Object.keys(S.nueva.fechas).forEach((f) => { if (out.indexOf(f) < 0) out.push(f); });
    return out.sort();
  }
  function renderNueva() {
    const box = $('#nueva'), N = S.nueva;
    if (!N) { box.hidden = true; box.innerHTML = ''; return; }
    const t = todayStr(), near = addDays(t, 13), ids = sessionIds();
    const sel = Object.keys(N.fechas).length;
    const tiene = (f) => ids.some((i) => { const sp = splitSid(i); return sp.fecha === f && sp.tipo === N.tipo; });
    const days = nuevaDays().map((f) => {
      const ya = tiene(f), label = f === t ? 'Hoy' : ((f > t && f <= near) ? dayShort(f) : dayMonth(f));
      return '<button type="button" class="chip' + (ya ? ' tiene' : '') + '" data-nday="' + f + '" aria-pressed="' + !!N.fechas[f] + '" aria-label="' + esc(fmtFull(f) + (ya ? ', ya tiene ' + TIPOS[N.tipo].toLowerCase() : '')) + '">' + esc(label) + '</button>';
    }).join('');
    const quienes = esAdmin
      ? '<button type="button" class="chip" data-nb="*" aria-pressed="' + (N.bl.length === data().bloques.length) + '">Todos</button>' +
        data().bloques.map((b) => '<button type="button" class="chip" data-nb="' + esc(b.id) + '" aria-pressed="' + N.bl.includes(b.id) + '">' + logoBloque(b, 's') + esc(b.nombre) + '</button>').join('')
      : (() => { const b = bloqueDe(yo.bloque) || { id: yo.bloque, nombre: 'Tu bloque', color: '#5B5F6B', logo: '' }; return '<button type="button" class="chip" data-nb="' + esc(b.id) + '" aria-pressed="true" disabled>' + logoBloque(b, 's') + esc(b.nombre) + '</button>'; })();
    const listo = sel && N.bl.length;
    box.innerHTML = '<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="nuevaT"><div class="sheet-head"><h2 id="nuevaT">Nueva actividad</h2><button class="btn sm" type="button" data-act="closeNueva">Cerrar</button></div>' +
      '<div class="stack" style="margin-top:16px">' +
      '<div class="fld"><span class="lbl">Tipo</span><div class="chips" style="margin:0">' + Object.keys(TIPOS).map((k) => '<button type="button" class="chip" data-ntipo="' + k + '" aria-pressed="' + (N.tipo === k) + '">' + TIPOS[k] + '</button>').join('') + '</div></div>' +
      '<div class="fld"><span class="lbl">¿Quiénes van?</span><div class="chips" style="margin:0">' + quienes + '</div>' +
      '<p class="small muted">' + (esAdmin ? 'Para un ensayo extra, deja marcados solo los bloques que van.' : 'Como guía, creas actividades solo para tu bloque.') + '</p></div>' +
      '<label class="fld"><span class="lbl">Nombre (opcional)</span><input type="text" id="nTitulo" maxlength="80" value="' + esc(N.titulo) + '" placeholder="Ej.: Aniversario de Arica"></label>' +
      '<div class="fld"><span class="lbl">Días</span><div class="chips" style="margin:0">' + days + '</div>' +
      '<p class="small muted">Puedes elegir varios días a la vez. Los días con punto ya tienen esta actividad; puedes crear otra, por ejemplo un ensayo extra.</p>' +
      '<div class="inline"><input type="date" id="nOtra" aria-label="Otra fecha"><button class="btn sm" type="button" data-act="nOtra">Agregar fecha</button></div></div>' +
      '<button class="btn primary block" type="button" data-act="nCrear"' + (listo ? '' : ' disabled') + '>' + (!N.bl.length ? 'Elige al menos un bloque' : sel ? (sel === 1 ? 'Crear actividad' : 'Crear ' + sel + ' actividades') : 'Elige al menos un día') + '</button></div></div>';
    box.hidden = false;
  }
  function openNueva() {
    if (!guardWrite()) return;
    S.nueva = { tipo: 'ensayo', fechas: {}, titulo: '', bl: esAdmin ? todosLosBloques() : [yo.bloque] };
    renderNueva();
  }
  function createActivities() {
    const N = S.nueva; if (!N) return;
    const dates = Object.keys(N.fechas).sort();
    if (!dates.length || !N.bl.length || !guardWrite()) return;
    const titulo = N.titulo.replace(/\s+/g, ' ').trim().slice(0, 80);
    const bl = esAdmin ? todosLosBloques().filter((b) => N.bl.includes(b)) : [yo.bloque];
    const made = dates.map((f) => ({ fecha: f, tipo: N.tipo, titulo, bloques: bl }));
    S.nueva = null; renderNueva();
    const r = datos.crearListas(made, correo);
    r.sids.forEach((x) => { S.nuevas[x] = bl; });
    w(r.guardado, 'No se pudo crear la actividad. Revisa la conexión.').catch(callar);
    const i = Math.max(0, made.findIndex((x) => x.fecha === todayStr()));
    S.sid = r.sids[i]; S.picked = true; S.expanded = null; S.armed = null; S.soloSin = false; S.bf = '';
    renderAll();
    toast(made.length === 1 ? 'Actividad creada.' : made.length + ' actividades creadas.');
  }
  function renderLista() {
    const act = activeDancers(), id = sid(), recs = recordsOf(id), mots = motivosOf(id), exists = sessExists(id);
    const sp = splitSid(id), ttl = (serverSess(id) || {}).titulo || '';
    $('#fechaTxt').innerHTML = esc(capi(fmtLong(sp.fecha))) + ' <span>· ' + esc(TIPOS[sp.tipo]) + '</span>' + (ttl ? '<small class="ttl">' + esc(ttl) + '</small>' : '');
    const reales = bloquesReales(id), todos = data().bloques.length > 0 && reales.length >= data().bloques.length;
    $('#tagsLista').innerHTML = todos ? '<span class="tag all">Todos los bloques</span>'
      : reales.map((b) => { const k = bloqueDe(b); return k ? '<span class="tag">' + logoBloque(k, 's') + esc(k.nombre) + '</span>' : ''; }).join('');
    const pill = $('#pillBloque');
    pill.hidden = esAdmin;
    if (!esAdmin) { const k = bloqueDe(yo.bloque); pill.innerHTML = logoBloque(k, 's') + 'Ves solo a ' + esc(k ? k.nombre : 'tu bloque'); }
    renderOpts(id, exists, recs);
    renderStrip(act);
    if (!act.length) { $('#listTools').hidden = true; $('#rows').innerHTML = emptyState(); return; }
    $('#listTools').hidden = false;
    const bl = bloquesDe(id);
    if (S.bf && !bl.includes(S.bf)) S.bf = '';
    const chips = esAdmin && bl.length > 1
      ? '<button class="chip" type="button" data-bf="" aria-pressed="' + !S.bf + '">Todos</button>' +
        bl.map((b) => { const k = bloqueDe(b); return k ? '<button class="chip" type="button" data-bf="' + esc(b) + '" aria-pressed="' + (S.bf === b) + '">' + logoBloque(k, 's') + esc(k.nombre) + '</button>' : ''; }).join('')
      : '';
    $('#catChips').innerHTML = chips; $('#catChips').hidden = !chips;
    const conv = act.filter((x) => convocado(x, id) && (!S.bf || x.bloque === S.bf));
    const k = { P: 0, T: 0, F: 0, J: 0 };
    conv.forEach((x) => { const v = recs[x.id]; if (v && k[v] != null) k[v]++; });
    const tot = conv.length, marked = k.P + k.T + k.F + k.J, unm = tot - marked;
    const wd = (n) => (tot ? n / tot * 100 : 0) + '%';
    $('#barP').style.width = wd(k.P + k.T); $('#barF').style.width = wd(k.F); $('#barJ').style.width = wd(k.J); $('#barN').style.width = '0%';
    $('#sumTxt').innerHTML = '<b>' + marked + ' de ' + tot + '</b>' + (unm ? ' · ' + unm + ' sin marcar' : ' · todos marcados') + (marked ? ' · ' + (k.P + k.T) + ' presentes' : '');
    const sb = $('#soloSin'); sb.setAttribute('aria-pressed', String(S.soloSin)); sb.hidden = !unm && !S.soloSin;
    const q = norm(S.busca);
    const vis = conv.filter((x) => (!q || norm(x.name).indexOf(q) >= 0) && (!S.soloSin || !recs[x.id] || S.expanded === x.id));
    const vu = vis.filter((x) => !recs[x.id]).length;
    $('#quick').innerHTML = vu ? '<button class="btn block" type="button" data-act="allP" style="margin-bottom:10px">Marcar presentes a los ' + vu + ' sin marcar</button>' : '';
    const grupos = bl.filter((b) => !S.bf || b === S.bf).map((b) => bloqueDe(b)).filter(Boolean);
    if (esAdmin && conv.some((x) => !x.bloque)) grupos.push({ id: '', nombre: 'Sin bloque', color: '#5B5F6B', logo: '' });
    const html = grupos.map((g) => {
      const todosG = conv.filter((x) => x.bloque === g.id), visG = vis.filter((x) => x.bloque === g.id);
      if (!visG.length && (q || S.soloSin)) return '';
      const hechos = todosG.filter((x) => recs[x.id]).length;
      return '<section class="grp"><div class="gh">' + logoBloque(g, 'm') + '<b>' + esc(g.nombre) + '</b><span class="cnt">' + hechos + ' de ' + todosG.length + ' marcados</span></div>' +
        (visG.length ? '<ul class="rows" style="--c:' + esc(g.color) + '">' + visG.map((x) => rowHtml(x, recs[x.id] || '', mots[x.id] || '')).join('') + '</ul>'
          : '<p class="small muted grp-vacio">Este bloque aún no tiene bailarines.</p>') + '</section>';
    }).join('');
    $('#rows').innerHTML = html || '<div class="card empty"><p>' + (S.soloSin ? 'No queda nadie sin marcar.' : 'Nadie coincide con la búsqueda.') + '</p></div>';
  }

  /* ---------- render: panel ---------- */
  function chartSvg(ps, sel, min) {
    const W = 360, H = 168, L = 28, R = 6, T = 10, B = 24, pw = W - L - R, ph = H - T - B, n = ps.length, band = pw / n, bw = Math.min(band * 0.62, 26), k = n > 10 ? 2 : 1;
    const y = (v) => T + ph * (1 - v / 100);
    let s = '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Asistencia por lista">';
    [0, 50, 100].forEach((v) => { s += '<line class="gl" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text class="gt" x="' + (L - 5) + '" y="' + (y(v) + 3.5) + '" text-anchor="end">' + v + '</text>'; });
    ps.forEach((p, i) => {
      const cx = L + band * i + band / 2, v = p.pct == null ? 0 : p.pct, h = ph * v / 100, col = (p.pct != null && p.pct < min) ? 'var(--warn)' : 'var(--ok)';
      s += '<g class="bg' + (i === sel ? ' sel' : '') + '" data-bar="' + i + '"><rect x="' + (L + band * i) + '" y="' + T + '" width="' + band + '" height="' + ph + '" fill="transparent"/><rect class="b" x="' + (cx - bw / 2) + '" y="' + y(v) + '" width="' + bw + '" height="' + h + '" rx="2" fill="' + col + '"/></g>';
      if ((n - 1 - i) % k === 0) s += '<text class="gt" x="' + cx + '" y="' + (H - 7) + '" text-anchor="middle">' + fmtShort(p.fecha) + '</text>';
    });
    return s + '<line class="ml" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(min) + '" y2="' + y(min) + '"/></svg>';
  }
  function renderPanel() {
    const el = $('#v-panel');
    if (!activeDancers().length) { el.innerHTML = emptyState(); return; }
    if (S.panel.bloque && !bloqueDe(S.panel.bloque)) S.panel.bloque = '';
    const st = computeStats(), min = st.min;
    let h = '<div class="filters"><div class="chips">' + [['todo', 'Todo'], ['90', '90 días'], ['30', '30 días']].map((r) => '<button class="chip" type="button" data-rango="' + r[0] + '" aria-pressed="' + (S.panel.rango === r[0]) + '">' + r[1] + '</button>').join('') + '</div>' +
      '<select id="pTipo" aria-label="Actividad">' + [['todos', 'Toda actividad'], ['ensayo', 'Ensayos'], ['presentacion', 'Presentaciones'], ['reunion', 'Reuniones']].map((t) => '<option value="' + t[0] + '"' + (S.panel.tipo === t[0] ? ' selected' : '') + '>' + t[1] + '</option>').join('') + '</select>' +
      (esAdmin ? '<select id="pBloque" aria-label="Bloque"><option value="">Todos los bloques</option>' + data().bloques.map((b) => '<option value="' + esc(b.id) + '"' + (S.panel.bloque === b.id ? ' selected' : '') + '>' + esc(b.nombre) + '</option>').join('') + '</select>' : '') + '</div>';
    if (!st.sess.length) {
      el.innerHTML = h + '<div class="card empty" style="margin-top:12px"><h2>Sin listas en este período</h2><p>Cuando pases lista, aquí aparecerán los porcentajes, la evolución y las alertas.</p></div>'; return;
    }
    const under = st.dancers.filter((x) => x.pct != null && x.pct < min).length, gp = st.group.pct;
    h += '<div class="card" style="margin-top:12px"><div class="hero"><div><div class="lbl" style="margin-bottom:8px">Asistencia</div><div class="big">' + (gp == null ? '—' : Math.round(gp) + '<small>%</small>') + '</div></div>' +
      '<ul class="facts"><li><b>' + st.sess.length + '</b>' + (st.sess.length === 1 ? 'lista' : 'listas') + '</li><li><b>' + under + '</b>bajo el ' + min + '%</li><li><b>' + st.dancers.length + '</b>bailarines</li></ul></div>' +
      '<div class="exp"><button class="btn sm primary" type="button" data-act="pdf">Resumen PDF</button><button class="btn sm" type="button" data-act="csv">Tabla para Excel</button></div></div>';
    const ps = st.perSess.slice(-14), sel = (S.chartSel != null && S.chartSel < ps.length) ? S.chartSel : ps.length - 1, p = ps[sel];
    h += '<h2 class="sec">Por lista</h2><div class="card">' + chartSvg(ps, sel, min) +
      '<p class="cap"><b>' + esc(capi(fmtDow(p.fecha))) + '</b> · ' + esc(TIPOS[p.tipo] || p.tipo) + ' · ' + p.pres + ' de ' + p.marked + ' · <b>' + (p.pct == null ? '—' : Math.round(p.pct) + '%') + '</b>' + (p.unm ? ' · <span class="muted">' + p.unm + ' sin marcar</span>' : '') + '</p>' +
      '<div class="key"><span class="k1">Sobre el mínimo</span><span class="k2">Bajo el mínimo</span></div></div>';
    const al = st.dancers.filter((x) => x.streak >= 2).sort((a, b) => b.streak - a.streak);
    if (al.length) h += '<h2 class="sec">Conviene contactar</h2><ul class="plain">' + al.map((x) => '<li><button class="it" type="button" data-ficha="' + esc(x.id) + '"><span>' + esc(x.name) + '</span><span class="tag bad">' + x.streak + ' faltas seguidas</span></button></li>').join('') + '</ul>';
    if (esAdmin && st.porBloque.length > 1) h += '<h2 class="sec">Por bloque</h2><ul class="plain">' + st.porBloque.map((b) => '<li><div class="static"><span class="blkrow">' + logoBloque(b, 's') + esc(b.nombre) + ' <span class="muted small">· ' + b.n + '</span></span><b style="font:700 21px/1 var(--font-display)">' + (b.pct == null ? '—' : Math.round(b.pct) + '%') + '</b></div></li>').join('') + '</ul>';
    const rows = st.dancers.slice(), o = S.panel.orden;
    rows.sort((a, b) => {
      if (o === 'nombre') return a.name.localeCompare(b.name, 'es');
      const av = a.pct == null ? (o === 'asc' ? 101 : -1) : a.pct, bv = b.pct == null ? (o === 'asc' ? 101 : -1) : b.pct;
      return (o === 'asc' ? av - bv : bv - av) || a.name.localeCompare(b.name, 'es');
    });
    h += '<h2 class="sec">Por bailarín</h2><select id="pOrden" aria-label="Orden" style="margin-bottom:10px">' + [['asc', 'Menor asistencia primero'], ['desc', 'Mayor asistencia primero'], ['nombre', 'Por nombre']].map((x) => '<option value="' + x[0] + '"' + (o === x[0] ? ' selected' : '') + '>' + x[1] + '</option>').join('') + '</select>' +
      '<ul class="plain rk">' + rows.map((x) => {
        const l = lvl(x.pct, min), bits = [x.P + x.T + ' asist.' + (x.T ? ' (' + x.T + ' tarde)' : ''), x.F + ' faltas', x.J + ' just.'];
        return '<li><button class="it" type="button" data-ficha="' + esc(x.id) + '"><span class="n">' + esc(x.name) + '</span><span class="pc ' + l + '">' + (x.pct == null ? '—' : Math.round(x.pct) + '%') + '</span>' +
          '<span class="meter"><i class="' + l + '" style="width:' + (x.pct || 0) + '%"></i></span><span class="sub">' + bits.join(' · ') + (esAdmin && bloqueDe(x.bloque) ? ' · ' + esc(bloqueDe(x.bloque).nombre) : '') + '</span></button></li>';
      }).join('') + '</ul>';
    el.innerHTML = h;
  }

  /* ---------- ficha ---------- */
  const enlaceApp = () => location.origin + location.pathname;
  function textoCodigo(name, c) {
    return 'Hola ' + name + '. Tu código para ver tu asistencia en Tobas Mayaqui es ' + formatearCodigo(c) + '. Entra aquí: ' + enlaceApp();
  }
  function renderFicha() {
    const box = $('#ficha');
    if (!S.ficha) { box.hidden = true; box.innerHTML = ''; return; }
    const st = computeStats();
    let x = st.dancers.filter((d) => d.id === S.ficha)[0];
    const dd = data().dancers[S.ficha];
    if (!dd) { S.ficha = null; box.hidden = true; return; }
    if (!x) x = { name: dd.name, bloque: dd.bloque, P: 0, T: 0, F: 0, J: 0, pct: null, streak: 0 };
    const bk = bloqueDe(dd.bloque);
    const l = lvl(x.pct, st.min);
    const hist = st.sess.slice().reverse().map((s) => {
      const v = s.records[S.ficha] || '', m = s.motivos[S.ficha] || '';
      if (!v && dd.alta && s.fecha < dd.alta) return '';
      return '<li><span>' + esc(capi(fmtDow(s.fecha))) + ' · ' + esc(TIPOS[s.tipo]) + '</span><span class="st ' + (v || 'X') + '">' + (v ? EST[v] : 'Sin marcar') + '</span>' + (m ? '<span class="m">' + esc(m) + '</span>' : '') + '</li>';
    }).join('');
    const armado = S.armed === 'cod:' + S.ficha;
    box.innerHTML = '<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="fichaT"><div class="sheet-head"><div><h2 id="fichaT">' + esc(x.name) + '</h2><p class="small muted">' + esc(bk ? bk.nombre : 'Sin bloque') + ' · ' + esc(periodLabel()) + '</p></div>' +
      '<button class="btn sm" type="button" data-act="closeFicha">Cerrar</button></div>' +
      '<div class="codebox"><span class="lbl">Código del estudiante</span><span class="cv" id="fichaCodigo">' + esc(formatearCodigo(S.ficha)) + '</span>' +
      '<div class="inline"><button class="btn sm" type="button" data-act="copiarCodigo">Copiar</button><button class="btn sm" type="button" data-act="compartirCodigo">Compartir</button>' +
      '<button class="btn sm ' + (armado ? 'armed' : 'danger') + '" type="button" data-act="cambiarCodigo">' + (armado ? 'Toca otra vez: el código actual dejará de servir' : 'Cambiar código') + '</button></div></div>' +
      '<div class="hero" style="margin-top:14px"><div class="big ' + l + '" style="font-size:64px">' + (x.pct == null ? '—' : Math.round(x.pct) + '<small>%</small>') + '</div>' +
      '<p class="muted">' + (x.pct == null ? 'Sin listas en este período.' : (x.pct >= st.min ? 'Sobre el mínimo de ' + st.min + '%.' : 'Bajo el mínimo de ' + st.min + '%.')) + (x.streak >= 2 ? ' Lleva ' + x.streak + ' faltas seguidas.' : '') + '</p></div>' +
      '<div class="counts"><div><b>' + x.P + '</b><span>Presente</span></div><div><b>' + x.T + '</b><span>Tarde</span></div><div><b>' + x.J + '</b><span>Justif.</span></div><div><b>' + x.F + '</b><span>Falta</span></div></div>' +
      (hist ? '<ul class="hist">' + hist + '</ul>' : '') + '</div>';
    box.hidden = false;
  }
  let armCod;
  function cambiarCodigoFicha() {
    const id = S.ficha, key = 'cod:' + id;
    if (S.armed !== key) {
      S.armed = key; renderFicha(); clearTimeout(armCod);
      armCod = setTimeout(() => { if (S.armed === key) { S.armed = null; renderFicha(); } }, 4000);
      return;
    }
    clearTimeout(armCod); S.armed = null;
    if (!guardWrite()) return;
    if (!navigator.onLine) { toast('Necesitas conexión para cambiar un código.'); renderFicha(); return; }
    w(datos.cambiarCodigo(id), 'No se pudo cambiar el código. Revisa la conexión.').then((nuevo) => {
      if (S.ficha === id) S.ficha = nuevo;
      renderAll();
      toast('Código cambiado a ' + formatearCodigo(nuevo) + '. El anterior ya no funciona.');
    }).catch(callar);
  }

  /* ---------- render: bailarines ---------- */
  function opcionesBloque(sel) {
    return data().bloques.map((b) => '<option value="' + esc(b.id) + '"' + (b.id === sel ? ' selected' : '') + '>' + esc(b.nombre) + '</option>').join('');
  }
  function rosterRow(x, baja) {
    if (S.editing === x.id) {
      return '<li class="rrow editing" data-id="' + esc(x.id) + '" data-bloque="' + esc(x.bloque) + '"><input type="text" class="e-name" value="' + esc(x.name) + '" aria-label="Nombre">' +
        (esAdmin ? '<select class="e-bloque" aria-label="Bloque">' + opcionesBloque(x.bloque) + '</select>' : '') +
        '<div class="act"><button class="btn sm" type="button" data-act="cancel">Cancelar</button><button class="btn sm primary" type="button" data-act="save">Guardar</button></div></li>';
    }
    const bk = baja && esAdmin ? bloqueDe(x.bloque) : null;
    return '<li class="rrow" data-id="' + esc(x.id) + '" data-bloque="' + esc(x.bloque) + '"><button class="who" type="button" data-ficha="' + esc(x.id) + '" style="flex:1 1 150px;min-width:0"><span class="nm"><b>' + esc(x.name) + '</b><span>' + (bk ? esc(bk.nombre) + ' · ' : '') + esc(formatearCodigo(x.id)) + '</span></span></button><div class="act">' +
      (baja ? '<button class="btn sm quiet" type="button" data-act="alta">Reactivar</button>' : '<button class="btn sm quiet" type="button" data-act="edit">Editar</button><button class="btn sm quiet" type="button" data-act="baja" style="color:var(--muted)">Dar de baja</button>') + '</div></li>';
  }
  function renderBackup() {
    const c = cfg();
    let h = '';
    const nS = Object.keys(data().sessions).length;
    const days = c.lastBackup ? Math.round((new Date(todayStr() + 'T12:00:00') - new Date(c.lastBackup + 'T12:00:00')) / 864e5) : null;
    const stale = nS && (days == null || days >= 30);
    h += '<p class="small' + (stale ? '' : ' muted') + '">' + (c.lastBackup ? 'Último respaldo: ' + (days === 0 ? 'hoy' : 'hace ' + days + (days === 1 ? ' día' : ' días')) : 'Todavía no hay respaldos.') + (stale ? ' Conviene descargar uno al mes.' : '') + '</p>';
    h += '<button class="btn block" type="button" data-act="backup">Descargar respaldo</button>';
    if (S.restore) {
      h += '<div class="note"><span>El archivo tiene ' + S.restore.nD + ' bailarines y ' + S.restore.nS + ' listas' + (S.restore.v1 ? ' (de la app anterior)' : '') + '. Se agregan a los datos actuales; un bailarín que ya existe se actualiza y las listas del mismo día y actividad se combinan.</span></div>' +
        '<div class="inline"><button class="btn sm" type="button" data-act="cancelRestore">Cancelar</button><button class="btn sm primary" type="button" data-act="doRestore">Restaurar</button></div>';
    } else h += '<label class="btn quiet" style="justify-self:start">Restaurar desde un archivo<input type="file" id="restoreFile" accept=".json,application/json" hidden></label>';
    $('#backupBox').innerHTML = h;
  }
  function renderRoster() {
    const all = allDancers(), act = all.filter((x) => x.activo), baja = all.filter((x) => !x.activo);
    for (const id of ['#addBloque', '#bulkBloque']) {
      const sel = $(id);
      sel.hidden = !esAdmin;
      if (esAdmin && document.activeElement !== sel) { const v = sel.value; sel.innerHTML = opcionesBloque(v || (data().bloques[0] || {}).id); }
    }
    $('#secCalculo').hidden = !esAdmin; $('#secRespaldo').hidden = !esAdmin;
    const c = cfg();
    if (document.activeElement !== $('#minimo')) $('#minimo').value = c.minimo;
    $('#justif').checked = c.justifOk;
    $('#actCount').textContent = act.length;
    const grupos = (esAdmin ? data().bloques : data().bloques.filter((b) => b.id === yo.bloque)).slice();
    if (esAdmin && act.some((x) => !bloqueDe(x.bloque))) grupos.push({ id: '', nombre: 'Sin bloque', color: '#5B5F6B', logo: '' });
    const html = grupos.map((g) => {
      const del = act.filter((x) => (g.id ? x.bloque === g.id : !bloqueDe(x.bloque)));
      if (!del.length && !esAdmin) return '';
      return '<li class="rhead">' + logoBloque(g, 's') + '<b>' + esc(g.nombre) + '</b><span class="cnt">' + del.length + '</span></li>' + del.map((x) => rosterRow(x, false)).join('');
    }).join('');
    $('#rosterList').innerHTML = act.length ? html : '<li class="rrow"><span class="muted">Todavía no hay bailarines. Agrégalos arriba.</span></li>';
    $('#bajaWrap').hidden = !baja.length; $('#bajaCount').textContent = baja.length;
    $('#bajaList').innerHTML = baja.map((x) => rosterRow(x, true)).join('');
    if (esAdmin) renderBackup();
  }

  /* ---------- orquestación ---------- */
  // Campos que un redibujo reemplazaría mientras se escribe. Los del formulario de agregar y la
  // búsqueda no se redibujan, así que no frenan la actualización.
  const FIJOS = ['q', 'addName', 'bulkText'];
  function typing() { const a = document.activeElement; return a && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && /^(text|number|date|email)$/.test(a.type))) && !FIJOS.includes(a.id); }
  function renderView() {
    VISTAS.forEach((v) => { $('#v-' + v).hidden = S.view !== v; });
    document.querySelectorAll('.tab').forEach((b) => { if (b.dataset.tab === S.view) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    if (S.view === 'lista') renderLista(); else if (S.view === 'panel') renderPanel();
    else if (S.view === 'bloques') bloquesAdmin.dibujar(); else renderRoster();
    renderFicha();
  }
  function renderAll(fromSnap) {
    renderHeader(); renderBanner();
    if (fromSnap && (typing() || (S.view === 'bailarines' && S.editing))) return;
    renderView();
  }
  function setView(v) {
    if (VISTAS.indexOf(v) < 0) v = 'lista';
    S.view = v; S.editing = null; S.expanded = null; S.ficha = null; S.nueva = null; renderNueva();
    if (location.hash.slice(1) !== v) { try { history.replaceState(null, '', '#' + v); } catch (e) { /* nada */ } }
    renderAll(); window.scrollTo(0, 0);
  }

  /* ---------- exportar ---------- */
  function exportCsv() {
    const st = computeStats(), q = (v) => '"' + String(v).replace(/"/g, '""') + '"';
    const head = ['Bailarín', 'Bloque'].concat(st.sess.map((s) => fmtShort(s.fecha) + ' ' + (TIPOS[s.tipo] || s.tipo)), ['Presente', 'Tarde', 'Justificada', 'Falta', '% asistencia']);
    const rows = st.dancers.slice().sort((a, b) => a.name.localeCompare(b.name, 'es')).map((x) =>
      [x.name, (bloqueDe(x.bloque) || {}).nombre || ''].concat(st.sess.map((s) => s.records[x.id] || ''), [x.P, x.T, x.J, x.F, x.pct == null ? '' : x.pct.toFixed(1).replace('.', ',')]));
    const csv = '﻿' + [head].concat(rows).map((r) => r.map(q).join(';')).join('\r\n');
    descargar('asistencia-tobas-mayaqui-' + todayStr() + '.csv', new Blob([csv], { type: 'text/csv' }), 'Tabla descargada.');
  }
  async function logoDataUrl() {
    const b = await (await fetch('logo.jpg')).blob();
    return new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => res(null); r.readAsDataURL(b); });
  }
  function buildPdf(JsPDF, st, LOGO) {
    const doc = new JsPDF({ unit: 'mm', format: 'a4' }), W = 210, H = 297, M = 16, CW = W - 2 * M;
    let y = M;
    const C = { ink: [24, 27, 42], muted: [98, 105, 133], line: [224, 227, 236], soft: [243, 244, 248], ok: [17, 128, 106], bad: [196, 61, 48], warn: [165, 105, 12], accent: [50, 71, 190] };
    const tc = (c) => doc.setTextColor(c[0], c[1], c[2]);
    const fc = (c) => doc.setFillColor(c[0], c[1], c[2]);
    const dc = (c) => doc.setDrawColor(c[0], c[1], c[2]);
    const font = (s, sz) => { doc.setFont('helvetica', s); doc.setFontSize(sz); };
    function fit(t, wd) { t = String(t); if (doc.getTextWidth(t) <= wd) return t; while (t.length > 1 && doc.getTextWidth(t + '…') > wd) t = t.slice(0, -1); return t + '…'; }
    function need(h, onBreak) { if (y + h > H - M - 8) { doc.addPage(); y = M; if (onBreak) onBreak(); } }
    function section(t) { need(16); y += 6; font('bold', 9); tc(C.muted); doc.text(t.toUpperCase(), M, y); y += 2.5; dc(C.line); doc.setLineWidth(0.3); doc.line(M, y, W - M, y); y += 5; }
    let lx = M;
    if (LOGO) { try { doc.addImage(LOGO, 'JPEG', M, y - 1, 16, 16); lx = M + 20; } catch (e) { /* sin logo */ } }
    font('bold', 20); tc(C.ink); doc.text('Tobas Mayaqui', lx, y + 7);
    font('normal', 11); tc(C.muted); doc.text('Resumen de asistencia', lx, y + 13);
    font('normal', 9); doc.text('Generado el ' + fmtFull(todayStr()), W - M, y + 7, { align: 'right' });
    y += 22; font('normal', 9.5); tc(C.ink);
    doc.splitTextToSize(periodLabel(st), CW).forEach((l) => { doc.text(l, M, y); y += 4.6; });
    y += 3;
    const gp = st.group.pct, under = st.dancers.filter((x) => x.pct != null && x.pct < st.min).length;
    const kp = [[gp == null ? '—' : Math.round(gp) + '%', 'Asistencia del grupo'], [String(st.sess.length), st.sess.length === 1 ? 'Lista' : 'Listas'], [String(under), 'Bajo el mínimo (' + st.min + '%)'], [String(st.dancers.length), 'Bailarines activos']];
    const bw = (CW - 9) / 4;
    kp.forEach((k, i) => { const x = M + i * (bw + 3); fc(C.soft); doc.roundedRect(x, y, bw, 20, 2, 2, 'F'); font('bold', 17); tc(i === 2 && under ? C.bad : C.ink); doc.text(k[0], x + 4, y + 10); font('normal', 8); tc(C.muted); doc.text(fit(k[1], bw - 8), x + 4, y + 16); });
    y += 28;
    const ps = st.perSess.slice(-14);
    if (ps.length) {
      section('Asistencia por lista');
      const ch = 42, cl = M + 8, cw = CW - 8, band = cw / ps.length, barw = Math.min(band * 0.6, 9);
      dc(C.line); doc.setLineWidth(0.2); font('normal', 7); tc(C.muted);
      [0, 50, 100].forEach((v) => { const yy = y + ch - ch * v / 100; doc.line(cl, yy, cl + cw, yy); doc.text(String(v), cl - 2, yy + 1, { align: 'right' }); });
      ps.forEach((p, i) => {
        const v = p.pct || 0, bh = ch * v / 100, cx = cl + band * i + band / 2, col = p.pct != null && p.pct < st.min ? C.warn : C.ok;
        fc(col); if (bh > 0) doc.rect(cx - barw / 2, y + ch - bh, barw, bh, 'F');
        if (ps.length <= 10 || (ps.length - 1 - i) % 2 === 0) { tc(C.muted); doc.text(fmtShort(p.fecha), cx, y + ch + 4, { align: 'center' }); }
      });
      const my = y + ch - ch * st.min / 100; dc(C.warn); doc.setLineWidth(0.35); doc.setLineDashPattern([1.2, 1], 0); doc.line(cl, my, cl + cw, my); doc.setLineDashPattern([], 0);
      y += ch + 8; font('normal', 7.5); tc(C.muted); doc.text('Línea punteada: mínimo de ' + st.min + '%.', M, y); y += 4;
    }
    const al = st.dancers.filter((x) => x.streak >= 2).sort((a, b) => b.streak - a.streak);
    if (al.length) {
      section('Conviene contactar');
      al.forEach((x) => { need(6); font('normal', 10); tc(C.ink); doc.text(fit(x.name, CW - 40), M, y); font('bold', 10); tc(C.bad); doc.text(x.streak + ' faltas seguidas', W - M, y, { align: 'right' }); y += 6; });
    }
    const cols = [{ t: 'Bailarín', w: 58, a: 'left' }, { t: 'Bloque', w: 34, a: 'left' }, { t: 'Pres.', w: 15, a: 'right' }, { t: 'Tarde', w: 15, a: 'right' }, { t: 'Just.', w: 15, a: 'right' }, { t: 'Faltas', w: 15, a: 'right' }, { t: '%', w: CW - 152, a: 'right' }];
    const head = () => { font('bold', 8.5); tc(C.muted); let x = M; cols.forEach((c) => { doc.text(c.t, c.a === 'right' ? x + c.w : x, y, { align: c.a }); x += c.w; }); y += 2; dc(C.line); doc.setLineWidth(0.3); doc.line(M, y, W - M, y); y += 4.6; };
    section('Asistencia por bailarín'); head();
    st.dancers.slice().sort((a, b) => { const av = a.pct == null ? 101 : a.pct, bv = b.pct == null ? 101 : b.pct; return av - bv || a.name.localeCompare(b.name, 'es'); }).forEach((d, i) => {
      need(6, head);
      if (i % 2 === 1) { fc(C.soft); doc.rect(M, y - 3.8, CW, 5.6, 'F'); }
      const v = [fit(d.name, cols[0].w - 2), fit((bloqueDe(d.bloque) || {}).nombre || '—', cols[1].w - 2), d.P, d.T, d.J, d.F, d.pct == null ? '—' : Math.round(d.pct) + '%'];
      let x = M;
      cols.forEach((c, j) => {
        if (j === 6) { font('bold', 9.5); tc(d.pct != null && d.pct < st.min ? C.bad : C.ink); } else { font('normal', 9.5); tc(j === 1 ? C.muted : C.ink); }
        doc.text(String(v[j]), c.a === 'right' ? x + c.w : x, y, { align: c.a }); x += c.w;
      });
      y += 5.6;
    });
    const lc = [{ t: 'Fecha', w: 44, a: 'left' }, { t: 'Actividad', w: 38, a: 'left' }, { t: 'Presentes', w: 30, a: 'right' }, { t: 'Sin marcar', w: 30, a: 'right' }, { t: '%', w: CW - 142, a: 'right' }];
    const head2 = () => { font('bold', 8.5); tc(C.muted); let x = M; lc.forEach((c) => { doc.text(c.t, c.a === 'right' ? x + c.w : x, y, { align: c.a }); x += c.w; }); y += 2; dc(C.line); doc.setLineWidth(0.3); doc.line(M, y, W - M, y); y += 4.6; };
    section('Listas del período'); head2();
    st.perSess.slice().reverse().forEach((p) => {
      need(6, head2); const notaTxt = notaOf(p.id);
      const v = [capi(fmtDow(p.fecha)), TIPOS[p.tipo] || p.tipo, p.pres + ' de ' + p.marked, p.unm ? String(p.unm) : '—', p.pct == null ? '—' : Math.round(p.pct) + '%'];
      let x = M;
      lc.forEach((c, j) => { font(j === 4 ? 'bold' : 'normal', 9.5); tc(C.ink); doc.text(String(v[j]), c.a === 'right' ? x + c.w : x, y, { align: c.a }); x += c.w; });
      y += 5.2;
      if (notaTxt) { need(5, head2); font('italic', 8.5); tc(C.muted); doc.text(fit('Nota: ' + notaTxt, CW), M, y); y += 4.8; }
    });
    const pages = doc.getNumberOfPages();
    for (let i = 1; i <= pages; i++) { doc.setPage(i); font('normal', 8); tc(C.muted); doc.text('Tobas Mayaqui · Asistencia', M, H - 8); doc.text('Página ' + i + ' de ' + pages, W - M, H - 8, { align: 'right' }); }
    return doc.output('blob');
  }
  async function exportPdf(btn) {
    const st = computeStats();
    if (!st.sess.length) { toast('No hay listas en este período.'); return; }
    if (btn) { btn.disabled = true; btn.textContent = 'Preparando…'; }
    try {
      const [{ jsPDF }, logo] = await Promise.all([import('jspdf'), logoDataUrl().catch(() => null)]);
      descargar('resumen-asistencia-' + todayStr() + '.pdf', buildPdf(jsPDF, st, logo), 'Resumen descargado.');
    } catch (e) {
      toast('No se pudo generar el PDF. Revisa la conexión.');
    } finally {
      if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = 'Resumen PDF'; }
    }
  }
  function downloadBackup() {
    descargar('respaldo-asistencia-' + todayStr() + '.json', new Blob([JSON.stringify(datos.respaldo())], { type: 'application/json' }), 'Respaldo descargado.');
    saveConfig({ ultimoRespaldo: todayStr() });
  }
  function readRestore(file) {
    const r = new FileReader();
    r.onload = () => {
      try {
        const o = JSON.parse(r.result);
        if (!o || o.app !== 'tobas-mayaqui-asistencia') throw new Error('x');
        if (o.version === 1 && typeof o.dancers === 'object' && typeof o.sessions === 'object') {
          S.restore = { obj: o, v1: true, nD: Object.keys(o.dancers).length, nS: Object.keys(o.sessions).filter((k) => VALID.test(k)).length };
        } else if (typeof o.bailarines === 'object' && typeof o.listas === 'object') {
          S.restore = { obj: o, v1: false, nD: Object.keys(o.bailarines).length, nS: Object.keys(o.listas).filter((k) => VALID.test(k)).length };
        } else throw new Error('x');
        renderBackup();
      } catch (e) { toast('Ese archivo no es un respaldo de esta app.'); }
    };
    r.readAsText(file);
  }
  function doRestore() {
    const R = S.restore; if (!R || !guardWrite()) return;
    if (!navigator.onLine) { toast('Necesitas conexión para restaurar un respaldo.'); return; }
    S.restore = null; renderBackup();
    toast('Restaurando…');
    w(datos.restaurar(R.obj), 'No se pudo restaurar el respaldo. Revisa la conexión.')
      .then((r) => { S.picked = false; toast('Respaldo restaurado: ' + r.bailarines + ' bailarines y ' + r.listas + ' listas.'); })
      .catch(callar);
  }
  function copiarCodigos() {
    const act = activeDancers();
    if (!act.length) { toast('Todavía no hay bailarines.'); return; }
    copiar('Códigos de asistencia Tobas Mayaqui\nEntra en: ' + enlaceApp() + '\n\n' + act.map((x) => x.name + ': ' + formatearCodigo(x.id)).join('\n'), 'Códigos copiados. Pégalos donde quieras guardarlos.');
  }
  async function compartirCodigo() {
    const x = data().dancers[S.ficha]; if (!x) return;
    const texto = textoCodigo(x.name, S.ficha);
    if (navigator.share) { try { await navigator.share({ text: texto }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    copiar(texto, 'Mensaje copiado. Pégalo en WhatsApp o donde quieras.');
  }

  /* ---------- eventos ---------- */
  let armT, armP;
  document.addEventListener('click', (e) => {
    if ($('#app-profesor').hidden) return;
    const t = e.target;
    if (t.id === 'ficha') { S.ficha = null; S.armed = null; renderFicha(); return; }
    if (t.id === 'nueva') { S.nueva = null; renderNueva(); return; }
    const tab = t.closest('[data-tab]'); if (tab) { setView(tab.dataset.tab); return; }
    const fi = t.closest('[data-ficha]'); if (fi) { S.ficha = fi.dataset.ficha; S.armed = null; renderFicha(); return; }
    const ss = t.closest('[data-sess]');
    if (ss) { S.sid = ss.dataset.sess; S.picked = true; S.expanded = null; S.armed = null; S.soloSin = false; renderLista(); return; }
    const nt = t.closest('[data-ntipo]'); if (nt && S.nueva) { S.nueva.tipo = nt.dataset.ntipo; renderNueva(); return; }
    const nb = t.closest('[data-nb]');
    if (nb && S.nueva) {
      if (esAdmin) {
        const N = S.nueva, b = nb.dataset.nb;
        if (b === '*') N.bl = N.bl.length === data().bloques.length ? [] : todosLosBloques();
        else N.bl = N.bl.includes(b) ? N.bl.filter((x) => x !== b) : N.bl.concat(b);
        renderNueva();
      }
      return;
    }
    const nd = t.closest('[data-nday]');
    if (nd && S.nueva) { const nf = nd.dataset.nday; if (S.nueva.fechas[nf]) delete S.nueva.fechas[nf]; else S.nueva.fechas[nf] = 1; renderNueva(); return; }
    const act = t.closest('[data-act]');
    if (act) {
      const a = act.dataset.act;
      if (a === 'salir') return salir();
      if (a === 'closeFicha') { S.ficha = null; S.armed = null; renderFicha(); return; }
      if (a === 'copiarCodigo') { copiar(formatearCodigo(S.ficha), 'Código copiado.'); return; }
      if (a === 'compartirCodigo') { compartirCodigo(); return; }
      if (a === 'cambiarCodigo') { cambiarCodigoFicha(); return; }
      if (a === 'copiarCodigos') { copiarCodigos(); return; }
      if (a === 'nueva') return openNueva();
      if (a === 'closeNueva') { S.nueva = null; renderNueva(); return; }
      if (a === 'nOtra') {
        const ov = $('#nOtra').value;
        if (!ov) { toast('Elige una fecha en el calendario.'); return; }
        if (S.nueva) { S.nueva.fechas[ov] = 1; renderNueva(); }
        return;
      }
      if (a === 'nCrear') return createActivities();
      if (a === 'hoyEnsayo') { S.sid = datos.proponerSid(todayStr(), 'ensayo'); S.picked = true; S.expanded = null; renderLista(); return; }
      if (a === 'csv') return exportCsv();
      if (a === 'pdf') { exportPdf(act); return; }
      if (a === 'backup') return downloadBackup();
      if (a === 'cancelRestore') { S.restore = null; renderBackup(); return; }
      if (a === 'doRestore') return doRestore();
      if (a === 'allP') {
        const recs = recordsOf(sid()), q = norm(S.busca), map = {};
        activeDancers().filter((x) => convocado(x, sid()) && (!S.bf || x.bloque === S.bf) && (!q || norm(x.name).indexOf(q) >= 0) && !recs[x.id]).forEach((x) => { map[x.id] = 'P'; });
        const n = Object.keys(map).length; if (n) setMarks(sid(), map, n + (n === 1 ? ' marcado presente.' : ' marcados presentes.')); return;
      }
      const li = act.closest('li[data-id]'); if (!li) return; const id = li.dataset.id;
      if (a === 'expand') { S.expanded = S.expanded === id ? null : id; renderLista(); return; }
      if (a === 'clear') { setMarks(sid(), { [id]: null }); return; }
      if (a === 'edit') { S.editing = id; renderRoster(); const inp = document.querySelector('.e-name'); if (inp) inp.focus(); return; }
      if (a === 'cancel') { S.editing = null; renderRoster(); return; }
      if (a === 'save') {
        const nm = li.querySelector('.e-name').value.replace(/\s+/g, ' ').trim(), eb = li.querySelector('.e-bloque');
        if (!nm) { toast('El nombre no puede quedar vacío.'); return; }
        const patch = { name: nm };
        if (eb && eb.value && eb.value !== li.dataset.bloque) patch.bloque = eb.value;
        S.editing = null; editDancer(id, patch); renderRoster(); return;
      }
      if (a === 'baja') { editDancer(id, { activo: false }); toast('Dado de baja. Su historial se conserva.', 'Deshacer', () => editDancer(id, { activo: true })); return; }
      if (a === 'alta') { editDancer(id, { activo: true }); return; }
      return;
    }
    const vb = t.closest('.seg button[data-v]');
    if (vb) {
      const row = vb.closest('.row'), did = row.dataset.id, v = vb.dataset.v, curv = recordsOf(sid())[did];
      const nv = curv === v ? null : v;
      if (nv === 'J') S.expanded = did; else if (S.expanded === did && nv !== 'J') S.expanded = null;
      setMarks(sid(), { [did]: nv }); return;
    }
    const cb = t.closest('[data-bf]'); if (cb) { S.bf = cb.dataset.bf; renderLista(); return; }
    const cv = t.closest('[data-conv]'); if (cv) { cambiarConvocados(sid(), cv.dataset.conv); return; }
    const rg = t.closest('[data-rango]'); if (rg) { S.panel.rango = rg.dataset.rango; S.chartSel = null; renderPanel(); return; }
    const bar = t.closest('[data-bar]'); if (bar) { S.chartSel = Number(bar.dataset.bar); renderPanel(); }
  });
  document.addEventListener('change', (e) => {
    if ($('#app-profesor').hidden) return;
    const t = e.target, id = t.id;
    if (id === 'pTipo') { S.panel.tipo = t.value; S.chartSel = null; renderPanel(); }
    else if (id === 'pBloque') { S.panel.bloque = t.value; S.chartSel = null; renderPanel(); }
    else if (id === 'pOrden') { S.panel.orden = t.value; renderPanel(); }
    else if (id === 'minimo') { const v = Math.max(1, Math.min(100, Math.round(Number(t.value) || 75))); t.value = v; saveConfig({ minimo: v }); }
    else if (id === 'justif') { saveConfig({ justifOk: t.checked }); }
    else if (id === 'nota') {
      const nv = t.value.trim();
      if (nv !== notaOf(sid()) && puedeEditar(sid()) && guardWrite()) { if (!sessExists(sid()) && !nv) return; w(datos.nota(sid(), nv, correo)).catch(callar); }
    }
    else if (id === 'restoreFile') { if (t.files && t.files[0]) readRestore(t.files[0]); }
    else if (t.classList.contains('motivo')) {
      const did = t.dataset.id, mv = t.value.trim();
      if (mv !== (motivosOf(sid())[did] || '') && guardWrite()) w(datos.motivo(sid(), did, mv, correo)).catch(callar);
    }
  });
  $('#q').addEventListener('input', (e) => { S.busca = e.target.value; renderLista(); });
  $('#soloSin').addEventListener('click', () => { S.soloSin = !S.soloSin; renderLista(); });
  $('#movBtn').addEventListener('click', () => { moveSession(sid(), $('#movFecha').value, $('#movTipo').value); });
  $('#delBtn').addEventListener('click', () => {
    const key = 'del:' + sid();
    if (S.armed === key) { clearTimeout(armT); deleteSession(sid()); return; }
    S.armed = key; renderLista(); clearTimeout(armT); armT = setTimeout(() => { S.armed = null; if (S.view === 'lista') renderLista(); }, 4000);
  });
  $('#addForm').addEventListener('submit', (e) => { e.preventDefault(); if (addDancers([$('#addName').value], $('#addBloque').value)) { $('#addName').value = ''; $('#addName').focus(); } });
  $('#bulkBtn').addEventListener('click', () => { if (addDancers($('#bulkText').value.split(/\r?\n/), $('#bulkBloque').value)) $('#bulkText').value = ''; });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { if (S.nueva) { S.nueva = null; renderNueva(); } else if (S.ficha) { S.ficha = null; renderFicha(); } }
    if (e.key === 'Enter' && e.target.classList && e.target.classList.contains('motivo')) e.target.blur();
  });
  document.addEventListener('input', (e) => { if (e.target.id === 'nTitulo' && S.nueva) S.nueva.titulo = e.target.value; });
  window.addEventListener('hashchange', () => { const v = location.hash.slice(1); if (v && v !== S.view) setView(v); });
  window.addEventListener('online', () => renderAll(true));
  window.addEventListener('offline', () => renderAll(true));

  /* ---------- arranque ---------- */
  $('#movTipo').innerHTML = Object.keys(TIPOS).map((k) => '<option value="' + k + '">' + TIPOS[k] + '</option>').join('');
  const bloquesAdmin = esAdmin ? iniciarBloquesAdmin({ datos, yo, obtenerEstado: () => S.real, alCambiar: () => renderAll() }) : null;
  document.querySelector('.tab[data-tab="bloques"]').hidden = !esAdmin;
  const h0 = location.hash.slice(1); if (VISTAS.indexOf(h0) >= 0) S.view = h0;
  renderAll();
  const detener = datos.suscribir((estado) => {
    // Solo se puede modificar con los datos completos (confirmados por el servidor, o la copia
    // local si no hay conexión): con datos a medias, "Todos los bloques" podría quedar incompleto.
    S.real = estado; S.ready = S.ready || estado.cargado;
    if (esAdmin && estado.cargado && Number(estado.config.esquema) !== 2 && !S.migracion) {
      S.migracion = 'corriendo';
      datos.migrarABloques()
        .then(() => { S.migracion = 'listo'; renderAll(true); })
        .catch(() => { S.migracion = 'fallo'; renderAll(true); });
    }
    if (!S.picked && estado.cargado) { S.picked = true; pick(); }
    renderAll(true);
  }, (err) => {
    if (err && err.code === 'permission-denied') S.sinPermiso = true;
    renderAll(true);
  });
  return { detener };
}
