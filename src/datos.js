// Capa de datos sobre Firestore.
// Modelo: bloques/{id} (nombre, color, logo, orden); bailarines/{codigo} (datos, bloque y registros
// { "<id de lista>": { e, m } }); listas/{id} (datos de la actividad y los bloques convocados);
// profesores/{correo} (rol y bloque); config/main.
// La UI recibe la forma { dancers, sessions: { sid: { ..., bloques, records, motivos } }, bloques, ... }.
// El *alcance* decide qué se consulta: el administrador ve todo; un guía, solo su bloque.
import {
  collection, doc, getDoc, getDocs, onSnapshot, writeBatch, deleteField, FieldPath, query, where
} from 'firebase/firestore';
import { generarCodigo, normalizarCodigo } from './codigos.js';
import { desdeV1 } from './migracion.js';
import { SID_RE as SID, partesSid as partes, nuevoSid, fechaLocal } from './listas.js';
import { PALETA, nuevoIdBloque, ordenarBloques, colorValido, logoValido } from './bloques.js';

const CONFIG_DEF = { minimo: 75, justifOk: true };
const ESTADOS = ['P', 'T', 'J', 'F'];
const ROLES = ['admin', 'guia', 'subguia'];
const MAX_LOTE = 400;
const ahora = () => new Date().toISOString();

// Agrupa escrituras en lotes de Firestore (máximo 500 operaciones por lote).
function lotes(db) {
  const todos = [];
  let actual = null, n = 0;
  return {
    op(fn) {
      if (!actual || n >= MAX_LOTE) { actual = writeBatch(db); todos.push(actual); n = 0; }
      fn(actual); n++;
    },
    commit() { return Promise.all(todos.map((b) => b.commit())); }
  };
}

function bloqueDe(id, x) {
  return { id, nombre: x.nombre || '', color: colorValido(x.color) ? x.color : PALETA[0], logo: x.logo || '', orden: Number(x.orden) || 0 };
}

export function crearDatos(db, alcance = { rol: 'admin' }) {
  const admin = !alcance || alcance.rol === 'admin';
  const miBloque = admin ? '' : alcance.bloque;
  const crudo = { bailarines: {}, listas: {}, bloques: {}, config: {}, profesores: [] };
  const pendiente = { b: false, l: false, k: false, c: false, p: false };
  const recibido = { b: false, l: false, k: false };
  let estado = construir();

  const bloquesOrdenados = () => ordenarBloques(Object.entries(crudo.bloques).map(([id, x]) => bloqueDe(id, x)));
  const bloquesPorDefecto = () => (admin ? bloquesOrdenados().map((b) => b.id) : [miBloque]);

  function construir() {
    const dancers = {}, sessions = {};
    for (const [sid, l] of Object.entries(crudo.listas)) {
      const p = partes(sid);
      sessions[sid] = {
        fecha: l.fecha || p.fecha, tipo: l.tipo || p.tipo, titulo: l.titulo || '', nota: l.nota || '',
        by: l.by || {}, updatedAt: l.updatedAt || '', bloques: Array.isArray(l.bloques) ? l.bloques.slice() : [],
        records: {}, motivos: {}
      };
    }
    for (const [c, b] of Object.entries(crudo.bailarines)) {
      dancers[c] = { name: b.name || '', alta: b.alta || '', activo: b.activo !== false, bloque: b.bloque || '' };
      for (const [sid, r] of Object.entries(b.registros || {})) {
        if (!SID.test(sid) || !r) continue;
        let s = sessions[sid];
        if (!s) {
          if (!admin) continue; // un guía solo ve las listas que puede leer
          s = sessions[sid] = { ...partes(sid), titulo: '', nota: '', by: {}, updatedAt: '', bloques: [], records: {}, motivos: {} };
        }
        if (ESTADOS.includes(r.e)) s.records[c] = r.e;
        if (r.m) s.motivos[c] = r.m;
      }
    }
    return {
      dancers, sessions, bloques: ordenarBloques(Object.entries(crudo.bloques).map(([id, x]) => bloqueDe(id, x))),
      config: { ...CONFIG_DEF, ...crudo.config },
      profesores: crudo.profesores.slice(),
      pendientes: Object.values(pendiente).some(Boolean),
      cargado: recibido.b && recibido.l && recibido.k
    };
  }

  function suscribir(onCambio, onError) {
    const opts = { includeMetadataChanges: true };
    const emitir = () => { estado = construir(); onCambio(estado); };
    const qB = admin ? collection(db, 'bailarines') : query(collection(db, 'bailarines'), where('bloque', '==', miBloque));
    const qL = admin ? collection(db, 'listas') : query(collection(db, 'listas'), where('bloques', 'array-contains', miBloque));
    const mapa = (sn) => { const m = {}; sn.forEach((d) => { m[d.id] = d.data(); }); return m; };
    // Una copia guardada en el teléfono puede estar incompleta: con conexión, solo cuenta como
    // cargado lo que confirmó el servidor. Sin conexión, la copia es lo que hay.
    const confirmado = (sn) => !sn.metadata.fromCache || (typeof navigator !== 'undefined' && navigator.onLine === false);
    const subs = [
      onSnapshot(qB, opts, (sn) => { crudo.bailarines = mapa(sn); recibido.b = recibido.b || confirmado(sn); pendiente.b = sn.metadata.hasPendingWrites; emitir(); }, onError),
      onSnapshot(qL, opts, (sn) => { crudo.listas = mapa(sn); recibido.l = recibido.l || confirmado(sn); pendiente.l = sn.metadata.hasPendingWrites; emitir(); }, onError),
      onSnapshot(collection(db, 'bloques'), opts, (sn) => { crudo.bloques = mapa(sn); recibido.k = recibido.k || confirmado(sn); pendiente.k = sn.metadata.hasPendingWrites; emitir(); }, onError),
      onSnapshot(doc(db, 'config', 'main'), opts, (sn) => {
        crudo.config = sn.exists() ? sn.data() : {}; pendiente.c = sn.metadata.hasPendingWrites; emitir();
      }, onError)
    ];
    if (admin) {
      subs.push(onSnapshot(collection(db, 'profesores'), opts, (sn) => {
        crudo.profesores = sn.docs.map((d) => {
          const x = d.data();
          return { correo: d.id, nombre: x.nombre || '', rol: x.rol || 'admin', bloque: x.bloque || '' };
        }).sort((a, b) => a.correo.localeCompare(b.correo));
        pendiente.p = sn.metadata.hasPendingWrites; emitir();
      }, onError));
    }
    return () => subs.forEach((u) => u());
  }

  const refB = (c) => doc(db, 'bailarines', c);
  const refL = (sid) => doc(db, 'listas', sid);
  const ocupados = () => new Set(Object.keys(estado.sessions).concat(Object.keys(crudo.listas)));
  // Id para una actividad nueva. Un guía no ve las listas de otros bloques, así que sus actividades
  // siempre llevan sufijo para no chocar con una lista que existe pero no puede leer.
  function proponerSid(fecha, tipo, usados = ocupados()) {
    const base = fecha + '_' + tipo;
    return nuevoSid(fecha, tipo, (s) => usados.has(s) || (!admin && s === base));
  }

  // Registra quién tocó la lista. Si la lista no existe todavía, la crea con los bloques por defecto.
  function tocarLista(lote, sid, quien, extra = {}) {
    const t = ahora();
    if (crudo.listas[sid]) {
      const args = ['updatedAt', t];
      if (quien) args.push(new FieldPath('by', quien), t);
      for (const [k, v] of Object.entries(extra)) args.push(k, v);
      lote.update(refL(sid), ...args);
    } else {
      const p = partes(sid);
      lote.set(refL(sid), {
        fecha: p.fecha, tipo: p.tipo, titulo: '', nota: '', bloques: bloquesPorDefecto(),
        by: quien ? { [quien]: t } : {}, updatedAt: t, ...extra
      });
    }
  }

  async function marcar(sid, mapa, quien) {
    const b = writeBatch(db);
    for (const [c, e] of Object.entries(mapa)) {
      b.update(refB(c), new FieldPath('registros', sid, 'e'), ESTADOS.includes(e) ? e : deleteField());
    }
    tocarLista(b, sid, quien);
    await b.commit();
  }

  async function motivo(sid, c, texto, quien) {
    const b = writeBatch(db), m = String(texto || '').trim();
    b.update(refB(c), new FieldPath('registros', sid, 'm'), m || deleteField());
    tocarLista(b, sid, quien);
    await b.commit();
  }

  async function nota(sid, texto, quien) {
    const b = writeBatch(db);
    tocarLista(b, sid, quien, { nota: String(texto || '').trim() });
    await b.commit();
  }

  // Devuelve los ids enseguida (sirven aunque no haya señal) y la promesa de guardado.
  function crearListas(items, quien) {
    const b = writeBatch(db), usados = ocupados(), sids = [];
    for (const it of items) {
      const sid = proponerSid(it.fecha, it.tipo, usados);
      usados.add(sid); sids.push(sid);
      b.set(refL(sid), {
        fecha: it.fecha, tipo: it.tipo, titulo: String(it.titulo || '').slice(0, 80), nota: '',
        bloques: it.bloques && it.bloques.length ? it.bloques.slice() : bloquesPorDefecto(),
        by: {}, updatedAt: ahora()
      });
    }
    return { sids, guardado: b.commit() };
  }

  function conRegistro(sid) {
    return Object.entries(crudo.bailarines).filter(([, x]) => x.registros && x.registros[sid]);
  }

  function moverLista(sid, fecha, tipo) {
    const usados = ocupados();
    usados.delete(sid);
    const nuevo = proponerSid(fecha, tipo, usados);
    const l = lotes(db);
    for (const [c, x] of conRegistro(sid)) {
      l.op((b) => b.update(refB(c),
        new FieldPath('registros', nuevo), x.registros[sid],
        new FieldPath('registros', sid), deleteField()));
    }
    const vieja = crudo.listas[sid] || {};
    l.op((b) => b.set(refL(nuevo), {
      titulo: '', nota: '', by: {}, ...vieja, fecha, tipo,
      bloques: Array.isArray(vieja.bloques) && vieja.bloques.length ? vieja.bloques : bloquesPorDefecto(), updatedAt: ahora()
    }));
    l.op((b) => b.delete(refL(sid)));
    return { sid: nuevo, guardado: l.commit() };
  }

  async function eliminarLista(sid) {
    const l = lotes(db);
    for (const [c] of conRegistro(sid)) {
      l.op((b) => b.update(refB(c), new FieldPath('registros', sid), deleteField()));
    }
    l.op((b) => b.delete(refL(sid)));
    await l.commit();
  }

  // Vuelve a escribir una lista completa (para deshacer). `s` tiene la forma de estado.sessions[sid].
  async function ponerLista(sid, s) {
    const l = lotes(db), p = partes(sid);
    l.op((b) => b.set(refL(sid), {
      fecha: p.fecha, tipo: p.tipo, titulo: s.titulo || '', nota: s.nota || '',
      bloques: s.bloques && s.bloques.length ? s.bloques : bloquesPorDefecto(),
      by: s.by || {}, updatedAt: s.updatedAt || ahora()
    }));
    const cods = new Set([...Object.keys(s.records || {}), ...Object.keys(s.motivos || {})]);
    for (const c of cods) {
      if (!crudo.bailarines[c]) continue;
      const r = {};
      if (ESTADOS.includes(s.records?.[c])) r.e = s.records[c];
      if (s.motivos?.[c]) r.m = s.motivos[c];
      l.op((b) => b.update(refB(c), new FieldPath('registros', sid), r));
    }
    await l.commit();
  }

  // Cambia los bloques convocados. No se quita un bloque si alguno de sus bailarines tiene marca.
  async function cambiarBloquesLista(sid, bloques) {
    const antes = (crudo.listas[sid] && crudo.listas[sid].bloques) || [];
    const quitados = antes.filter((b) => !bloques.includes(b));
    const conMarca = Object.values(crudo.bailarines).some((x) =>
      quitados.includes(x.bloque) && x.registros && x.registros[sid] && ESTADOS.includes(x.registros[sid].e));
    if (conMarca) throw new Error('tiene-marcas');
    const b = writeBatch(db);
    b.update(refL(sid), { bloques: bloques.slice(), updatedAt: ahora() });
    await b.commit();
  }

  function codigoLibre(usados) {
    let c;
    do c = generarCodigo(); while (crudo.bailarines[c] || usados.has(c));
    usados.add(c);
    return c;
  }

  async function agregarBailarines(lista, alta = fechaLocal()) {
    const l = lotes(db), usados = new Set(), cods = [], primero = bloquesPorDefecto()[0] || '';
    for (const x of lista) {
      const c = codigoLibre(usados);
      cods.push(c);
      l.op((b) => b.set(refB(c), {
        name: String(x.name || '').slice(0, 120), bloque: x.bloque || primero,
        alta, activo: true, registros: {}
      }));
    }
    await l.commit();
    return cods;
  }

  async function editarBailarin(c, patch) {
    const b = writeBatch(db), limpio = {};
    if ('name' in patch) limpio.name = String(patch.name).slice(0, 120);
    if ('activo' in patch) limpio.activo = !!patch.activo;
    if ('bloque' in patch) limpio.bloque = String(patch.bloque);
    b.update(refB(c), limpio);
    await b.commit();
  }

  async function cambiarCodigo(c) {
    const actual = crudo.bailarines[c] || (await getDoc(refB(c))).data();
    if (!actual) throw new Error('Bailarín no encontrado');
    const nuevo = codigoLibre(new Set([c]));
    const b = writeBatch(db);
    b.set(refB(nuevo), actual);
    b.delete(refB(c));
    await b.commit();
    return nuevo;
  }

  async function crearBloque({ nombre, color, logo }) {
    const id = nuevoIdBloque();
    const orden = Math.max(-1, ...Object.values(crudo.bloques).map((x) => Number(x.orden) || 0)) + 1;
    const b = writeBatch(db);
    b.set(doc(db, 'bloques', id), {
      nombre: String(nombre || '').trim().slice(0, 40), color: colorValido(color) ? color : PALETA[0],
      logo: logo || '', orden
    });
    await b.commit();
    return id;
  }

  async function editarBloque(id, patch) {
    const limpio = {};
    if ('nombre' in patch) limpio.nombre = String(patch.nombre).trim().slice(0, 40);
    if ('color' in patch) limpio.color = patch.color;
    if ('logo' in patch) limpio.logo = patch.logo || '';
    const b = writeBatch(db);
    b.update(doc(db, 'bloques', id), limpio);
    await b.commit();
  }

  // Al eliminar un bloque, su guía y sub guía pierden el acceso: ya no les queda bloque que ver.
  async function eliminarBloque(id) {
    if (Object.values(crudo.bailarines).some((x) => x.bloque === id)) throw new Error('tiene-bailarines');
    const suyos = await getDocs(query(collection(db, 'profesores'), where('bloque', '==', id)));
    const b = writeBatch(db);
    b.delete(doc(db, 'bloques', id));
    suyos.forEach((d) => { if ((d.data().rol || 'admin') !== 'admin') b.delete(d.ref); });
    await b.commit();
  }

  async function guardarConfig(patch) {
    const b = writeBatch(db);
    b.set(doc(db, 'config', 'main'), patch, { merge: true });
    await b.commit();
  }

  async function guardarProfesor(correo, { nombre, rol, bloque }, quien) {
    if (!ROLES.includes(rol)) throw new Error('rol-invalido');
    const datosP = { nombre: String(nombre || '').trim().slice(0, 80), rol, agregadoPor: quien || '', fecha: ahora() };
    if (rol !== 'admin') datosP.bloque = String(bloque || '');
    const b = writeBatch(db);
    b.set(doc(db, 'profesores', String(correo).trim().toLowerCase()), datosP);
    await b.commit();
  }

  async function quitarProfesor(correo) {
    const b = writeBatch(db);
    b.delete(doc(db, 'profesores', String(correo).trim().toLowerCase()));
    await b.commit();
  }

  // Pasa los datos de antes de los bloques a Auqakuna. Se puede llamar varias veces.
  async function migrarABloques() {
    if (Number(crudo.config.esquema) === 2) return false;
    const l = lotes(db);
    let primero = bloquesOrdenados().map((b) => b.id)[0];
    if (!primero) {
      primero = nuevoIdBloque();
      const id = primero;
      l.op((b) => b.set(doc(db, 'bloques', id), { nombre: 'Auqakuna', color: PALETA[0], logo: '', orden: 0 }));
    }
    for (const [c, x] of Object.entries(crudo.bailarines)) {
      if (!x.bloque) l.op((b) => b.update(refB(c), { bloque: primero }));
    }
    for (const [sid, x] of Object.entries(crudo.listas)) {
      if (!Array.isArray(x.bloques) || !x.bloques.length) l.op((b) => b.update(refL(sid), { bloques: [primero] }));
    }
    l.op((b) => b.set(doc(db, 'config', 'main'), { esquema: 2 }, { merge: true }));
    await l.commit();
    return true;
  }

  function respaldo() {
    const bailarines = {};
    for (const [c, x] of Object.entries(crudo.bailarines)) {
      bailarines[c] = {
        name: x.name || '', alta: x.alta || '', activo: x.activo !== false, bloque: x.bloque || '',
        ...(x.idAntiguo ? { idAntiguo: x.idAntiguo } : {}), registros: x.registros || {}
      };
    }
    const listas = {};
    for (const [sid, x] of Object.entries(crudo.listas)) listas[sid] = { ...x };
    const bloques = {};
    for (const b of bloquesOrdenados()) bloques[b.id] = { nombre: b.nombre, color: b.color, logo: b.logo, orden: b.orden };
    const profesores = {};
    for (const p of crudo.profesores) profesores[p.correo] = { nombre: p.nombre, rol: p.rol, ...(p.rol !== 'admin' ? { bloque: p.bloque } : {}) };
    return {
      app: 'tobas-mayaqui-asistencia', version: 3, exportado: ahora(),
      bailarines, listas, bloques, profesores,
      config: { minimo: estado.config.minimo, justifOk: estado.config.justifOk }
    };
  }

  // Acepta respaldos versión 1 (app antigua), 2 (sin bloques) y 3. Agrega a los datos actuales:
  // un bailarín que ya existe (mismo código o mismo id antiguo) se actualiza. Lo que no trae
  // bloque, o trae uno desconocido, va al primer bloque.
  async function restaurar(obj) {
    if (!obj || obj.app !== 'tobas-mayaqui-asistencia') throw new Error('No es un respaldo de esta app');
    const v = obj.version === 1 ? desdeV1(obj, generarCodigo) : obj;
    if (typeof v.bailarines !== 'object' || typeof v.listas !== 'object') throw new Error('Respaldo incompleto');
    const l = lotes(db);
    let nK = 0;

    const existentes = (await getDocs(collection(db, 'bloques'))).docs.map((d) => bloqueDe(d.id, d.data()));
    const entrantes = v.version === 3 && v.bloques && typeof v.bloques === 'object'
      ? Object.entries(v.bloques).filter(([id]) => /^[A-Za-z0-9]{1,40}$/.test(id)).map(([id, x]) => bloqueDe(id, x || {}))
      : [];
    const idsB = new Set(existentes.map((b) => b.id));
    for (const b of entrantes) {
      l.op((w) => w.set(doc(db, 'bloques', b.id), {
        nombre: (b.nombre || 'Bloque').slice(0, 40), color: b.color, logo: logoValido(b.logo) ? b.logo : '', orden: b.orden
      }, { merge: true }));
      idsB.add(b.id); nK++;
    }
    let primero = (ordenarBloques(entrantes)[0] || ordenarBloques(existentes)[0] || {}).id;
    if (!primero) {
      primero = nuevoIdBloque();
      const id = primero;
      l.op((w) => w.set(doc(db, 'bloques', id), { nombre: 'Auqakuna', color: PALETA[0], logo: '', orden: 0 }));
      idsB.add(id); nK++;
    }

    const actuales = await getDocs(collection(db, 'bailarines'));
    const codigos = new Set(), porAntiguo = {};
    actuales.forEach((d) => { codigos.add(d.id); const a = d.data().idAntiguo; if (a) porAntiguo[a] = d.id; });
    const usados = new Set(codigos);
    let nB = 0, nL = 0;
    for (const [c0, x] of Object.entries(v.bailarines)) {
      let c = normalizarCodigo(c0);
      if (!(c && codigos.has(c))) c = (x.idAntiguo && porAntiguo[x.idAntiguo]) || (c && !usados.has(c) ? c : null);
      if (!c) { do c = generarCodigo(); while (usados.has(c)); }
      usados.add(c);
      const registros = {};
      for (const [sid, r] of Object.entries(x.registros || {})) {
        if (!SID.test(sid) || !r) continue;
        const o = {};
        if (ESTADOS.includes(r.e)) o.e = r.e;
        if (r.m) o.m = String(r.m);
        if (Object.keys(o).length) registros[sid] = o;
      }
      const datosB = {
        name: String(x.name || '').slice(0, 120), alta: String(x.alta || ''), activo: x.activo !== false,
        bloque: x.bloque && idsB.has(x.bloque) ? x.bloque : primero, registros
      };
      if (x.idAntiguo) datosB.idAntiguo = String(x.idAntiguo);
      const cod = c;
      l.op((w) => w.set(refB(cod), datosB, { merge: true }));
      nB++;
    }
    for (const [sid, x] of Object.entries(v.listas)) {
      if (!SID.test(sid) || !x) continue;
      const p = partes(sid), bl = (Array.isArray(x.bloques) ? x.bloques : []).filter((b) => idsB.has(b));
      l.op((w) => w.set(refL(sid), {
        fecha: p.fecha, tipo: p.tipo, titulo: String(x.titulo || '').slice(0, 80), nota: String(x.nota || ''),
        bloques: bl.length ? bl : [primero], by: x.by || {}, updatedAt: x.updatedAt || ahora()
      }, { merge: true }));
      nL++;
    }
    if (v.version === 3 && v.profesores && typeof v.profesores === 'object') {
      for (const [correo, p] of Object.entries(v.profesores)) {
        if (!p || !ROLES.includes(p.rol) || (p.rol !== 'admin' && !idsB.has(p.bloque))) continue;
        l.op((w) => w.set(doc(db, 'profesores', correo.toLowerCase()), {
          nombre: String(p.nombre || ''), rol: p.rol, ...(p.rol !== 'admin' ? { bloque: p.bloque } : {})
        }, { merge: true }));
      }
    }
    if (v.config) {
      l.op((w) => w.set(doc(db, 'config', 'main'), {
        minimo: Number(v.config.minimo) || 75, justifOk: v.config.justifOk !== false, esquema: 2
      }, { merge: true }));
    }
    await l.commit();
    return { bailarines: nB, listas: nL, bloques: nK };
  }

  return {
    suscribir, estado: () => estado, proponerSid: (fecha, tipo) => proponerSid(fecha, tipo),
    marcar, motivo, nota, crearListas, moverLista, eliminarLista, ponerLista, cambiarBloquesLista,
    agregarBailarines, editarBailarin, cambiarCodigo,
    crearBloque, editarBloque, eliminarBloque,
    guardarConfig, guardarProfesor, quitarProfesor, migrarABloques, respaldo, restaurar
  };
}

// Vista de estudiante: solo lee su propia ficha por código (nunca lista la colección) y su bloque.
export async function leerEstudiante(db, codigoEscrito) {
  const c = normalizarCodigo(codigoEscrito);
  if (!c) return null;
  const [b, cfg] = await Promise.all([getDoc(doc(db, 'bailarines', c)), getDoc(doc(db, 'config', 'main'))]);
  if (!b.exists()) return null;
  const x = b.data();
  let bloque = null;
  if (x.bloque) {
    try {
      const k = await getDoc(doc(db, 'bloques', x.bloque));
      if (k.exists()) { const d = bloqueDe(k.id, k.data()); bloque = { id: d.id, nombre: d.nombre, color: d.color, logo: d.logo }; }
    } catch (e) { bloque = null; }
  }
  return {
    codigo: c, name: x.name || '', activo: x.activo !== false,
    registros: x.registros || {}, config: { ...CONFIG_DEF, ...(cfg.exists() ? cfg.data() : {}) }, bloque
  };
}

// Perfil del profesor que inició sesión, o null si no tiene. Un perfil sin rol es administrador.
export async function perfilProfesor(db, correo) {
  const s = await getDoc(doc(db, 'profesores', String(correo || '').trim().toLowerCase()));
  if (!s.exists()) return null;
  const x = s.data();
  return { rol: x.rol || 'admin', bloque: x.bloque || '', nombre: x.nombre || '' };
}
