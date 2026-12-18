// Capa de datos sobre Firestore.
// Modelo: bailarines/{codigo} guarda los datos del bailarín y sus registros
// ({ "<fecha>_<tipo>": { e, m } }); listas/{fecha_tipo} guarda los datos de cada lista.
// La interfaz entrega a la UI la misma forma que usaba la app antigua:
// { dancers, sessions: { sid: { ..., records, motivos } }, config, profesores }.
import {
  collection, doc, getDoc, getDocs, onSnapshot, writeBatch, deleteField, FieldPath
} from 'firebase/firestore';
import { generarCodigo, normalizarCodigo } from './codigos.js';
import { desdeV1 } from './migracion.js';
import { SID_RE as SID } from './listas.js';

const CONFIG_DEF = { minimo: 75, justifOk: true };
const ESTADOS = ['P', 'T', 'J', 'F'];
const MAX_LOTE = 400;

function partes(sid) {
  const i = sid.indexOf('_');
  return { fecha: sid.slice(0, i), tipo: sid.slice(i + 1) };
}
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

export function crearDatos(db) {
  const crudo = { bailarines: {}, listas: {}, config: {}, profesores: [] };
  const pendiente = { b: false, l: false, c: false, p: false };
  const recibido = { b: false, l: false };
  let estado = construir();

  function construir() {
    const dancers = {}, sessions = {};
    for (const [sid, l] of Object.entries(crudo.listas)) {
      sessions[sid] = {
        fecha: l.fecha || partes(sid).fecha, tipo: l.tipo || partes(sid).tipo,
        titulo: l.titulo || '', nota: l.nota || '', by: l.by || {}, updatedAt: l.updatedAt || '',
        records: {}, motivos: {}
      };
    }
    for (const [c, b] of Object.entries(crudo.bailarines)) {
      dancers[c] = { name: b.name || '', cat: b.cat || '', alta: b.alta || '', activo: b.activo !== false };
      for (const [sid, r] of Object.entries(b.registros || {})) {
        if (!SID.test(sid) || !r) continue;
        const s = sessions[sid] || (sessions[sid] = { ...partes(sid), titulo: '', nota: '', by: {}, updatedAt: '', records: {}, motivos: {} });
        if (ESTADOS.includes(r.e)) s.records[c] = r.e;
        if (r.m) s.motivos[c] = r.m;
      }
    }
    return {
      dancers, sessions,
      config: { ...CONFIG_DEF, ...crudo.config },
      profesores: crudo.profesores.slice(),
      pendientes: Object.values(pendiente).some(Boolean),
      cargado: recibido.b && recibido.l
    };
  }

  function suscribir(onCambio, onError) {
    const opts = { includeMetadataChanges: true };
    const emitir = () => { estado = construir(); onCambio(estado); };
    const subs = [
      onSnapshot(collection(db, 'bailarines'), opts, (sn) => {
        const m = {}; sn.forEach((d) => { m[d.id] = d.data(); });
        crudo.bailarines = m; recibido.b = true; pendiente.b = sn.metadata.hasPendingWrites; emitir();
      }, onError),
      onSnapshot(collection(db, 'listas'), opts, (sn) => {
        const m = {}; sn.forEach((d) => { m[d.id] = d.data(); });
        crudo.listas = m; recibido.l = true; pendiente.l = sn.metadata.hasPendingWrites; emitir();
      }, onError),
      onSnapshot(doc(db, 'config', 'main'), opts, (sn) => {
        crudo.config = sn.exists() ? sn.data() : {}; pendiente.c = sn.metadata.hasPendingWrites; emitir();
      }, onError),
      onSnapshot(collection(db, 'profesores'), opts, (sn) => {
        crudo.profesores = sn.docs.map((d) => ({ correo: d.id, ...d.data() }))
          .sort((a, b) => a.correo.localeCompare(b.correo));
        pendiente.p = sn.metadata.hasPendingWrites; emitir();
      }, onError)
    ];
    return () => subs.forEach((u) => u());
  }

  const refB = (c) => doc(db, 'bailarines', c);
  const refL = (sid) => doc(db, 'listas', sid);

  function tocarLista(lote, sid, quien, extra = {}) {
    const p = partes(sid), t = ahora();
    lote.set(refL(sid), { fecha: p.fecha, tipo: p.tipo, updatedAt: t, ...(quien ? { by: { [quien]: t } } : {}), ...extra }, { merge: true });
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

  async function crearListas(items, quien) {
    const b = writeBatch(db);
    for (const it of items) {
      const sid = it.fecha + '_' + it.tipo;
      tocarLista(b, sid, null, { titulo: String(it.titulo || '').slice(0, 80), nota: '', by: {} });
    }
    await b.commit();
  }

  function conRegistro(sid) {
    return Object.entries(crudo.bailarines).filter(([, x]) => x.registros && x.registros[sid]);
  }

  async function moverLista(sid, nuevo) {
    const l = lotes(db), p = partes(nuevo);
    for (const [c, x] of conRegistro(sid)) {
      l.op((b) => b.update(refB(c),
        new FieldPath('registros', nuevo), x.registros[sid],
        new FieldPath('registros', sid), deleteField()));
    }
    const vieja = crudo.listas[sid] || {};
    l.op((b) => b.set(refL(nuevo), { ...vieja, fecha: p.fecha, tipo: p.tipo, updatedAt: ahora() }));
    l.op((b) => b.delete(refL(sid)));
    await l.commit();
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

  function codigoLibre(usados) {
    let c;
    do c = generarCodigo(); while (crudo.bailarines[c] || usados.has(c));
    usados.add(c);
    return c;
  }

  async function agregarBailarines(lista, alta = new Date().toISOString().slice(0, 10)) {
    const l = lotes(db), usados = new Set(), cods = [];
    for (const x of lista) {
      const c = codigoLibre(usados);
      cods.push(c);
      l.op((b) => b.set(refB(c), {
        name: String(x.name || '').slice(0, 120), cat: String(x.cat || '').slice(0, 60),
        alta, activo: true, registros: {}
      }));
    }
    await l.commit();
    return cods;
  }

  async function editarBailarin(c, patch) {
    const b = writeBatch(db), limpio = {};
    if ('name' in patch) limpio.name = String(patch.name).slice(0, 120);
    if ('cat' in patch) limpio.cat = String(patch.cat).slice(0, 60);
    if ('activo' in patch) limpio.activo = !!patch.activo;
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

  async function guardarConfig(patch) {
    const b = writeBatch(db);
    b.set(doc(db, 'config', 'main'), patch, { merge: true });
    await b.commit();
  }

  async function agregarProfesor(correo, nombre, quien) {
    const b = writeBatch(db);
    b.set(doc(db, 'profesores', String(correo).trim().toLowerCase()), {
      nombre: String(nombre || '').trim().slice(0, 80), agregadoPor: quien || '', fecha: ahora()
    });
    await b.commit();
  }

  async function quitarProfesor(correo) {
    const b = writeBatch(db);
    b.delete(doc(db, 'profesores', String(correo).trim().toLowerCase()));
    await b.commit();
  }

  function respaldo() {
    const bailarines = {};
    for (const [c, x] of Object.entries(crudo.bailarines)) {
      bailarines[c] = {
        name: x.name || '', cat: x.cat || '', alta: x.alta || '', activo: x.activo !== false,
        ...(x.idAntiguo ? { idAntiguo: x.idAntiguo } : {}), registros: x.registros || {}
      };
    }
    const listas = {};
    for (const [sid, x] of Object.entries(crudo.listas)) listas[sid] = { ...x };
    return {
      app: 'tobas-mayaqui-asistencia', version: 2, exportado: ahora(),
      bailarines, listas, config: { minimo: estado.config.minimo, justifOk: estado.config.justifOk }
    };
  }

  // Acepta respaldos de la app antigua (version 1) y de esta (version 2). Agrega a los
  // datos actuales: un bailarín que ya existe (mismo código o mismo id antiguo) se actualiza.
  async function restaurar(obj) {
    if (!obj || obj.app !== 'tobas-mayaqui-asistencia') throw new Error('No es un respaldo de esta app');
    const v2 = obj.version === 1 ? desdeV1(obj, generarCodigo) : obj;
    if (typeof v2.bailarines !== 'object' || typeof v2.listas !== 'object') throw new Error('Respaldo incompleto');

    const existentes = await getDocs(collection(db, 'bailarines'));
    const codigos = new Set(), porAntiguo = {};
    existentes.forEach((d) => { codigos.add(d.id); const a = d.data().idAntiguo; if (a) porAntiguo[a] = d.id; });

    const l = lotes(db), usados = new Set(codigos);
    let nB = 0, nL = 0;
    for (const [c0, x] of Object.entries(v2.bailarines)) {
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
        name: String(x.name || '').slice(0, 120), cat: String(x.cat || '').slice(0, 60),
        alta: String(x.alta || ''), activo: x.activo !== false, registros
      };
      if (x.idAntiguo) datosB.idAntiguo = String(x.idAntiguo);
      l.op((b) => b.set(refB(c), datosB, { merge: true }));
      nB++;
    }
    for (const [sid, x] of Object.entries(v2.listas)) {
      if (!SID.test(sid)) continue;
      const p = partes(sid);
      l.op((b) => b.set(refL(sid), {
        fecha: p.fecha, tipo: p.tipo, titulo: String(x.titulo || '').slice(0, 80),
        nota: String(x.nota || ''), by: x.by || {}, updatedAt: x.updatedAt || ahora()
      }, { merge: true }));
      nL++;
    }
    if (v2.config) {
      l.op((b) => b.set(doc(db, 'config', 'main'), {
        minimo: Number(v2.config.minimo) || 75, justifOk: v2.config.justifOk !== false
      }, { merge: true }));
    }
    await l.commit();
    return { bailarines: nB, listas: nL };
  }

  return {
    suscribir, estado: () => estado,
    marcar, motivo, nota, crearListas, moverLista, eliminarLista, ponerLista,
    agregarBailarines, editarBailarin, cambiarCodigo,
    guardarConfig, agregarProfesor, quitarProfesor, respaldo, restaurar
  };
}

// Vista de estudiante: solo lee su propia ficha por código (nunca lista la colección).
export async function leerEstudiante(db, codigoEscrito) {
  const c = normalizarCodigo(codigoEscrito);
  if (!c) return null;
  const [b, cfg] = await Promise.all([getDoc(doc(db, 'bailarines', c)), getDoc(doc(db, 'config', 'main'))]);
  if (!b.exists()) return null;
  const x = b.data();
  return {
    codigo: c, name: x.name || '', cat: x.cat || '', activo: x.activo !== false,
    registros: x.registros || {}, config: { ...CONFIG_DEF, ...(cfg.exists() ? cfg.data() : {}) }
  };
}
