// Convierte un respaldo de la app antigua (version 1: una ficha por lista con la
// asistencia de todos) al formato nuevo (version 2: registros dentro de cada bailarín).
export const SID = /^\d{4}-\d{2}-\d{2}_(ensayo|presentacion|reunion)$/;
const ESTADOS = ['P', 'T', 'J', 'F'];

export function desdeV1(obj, generar) {
  if (!obj || obj.app !== 'tobas-mayaqui-asistencia' || typeof obj.dancers !== 'object' || typeof obj.sessions !== 'object') {
    throw new Error('No es un respaldo de esta app');
  }
  const codigoDe = {}, bailarines = {}, listas = {};
  for (const [id, x] of Object.entries(obj.dancers)) {
    let c;
    do c = generar(); while (bailarines[c]);
    codigoDe[id] = c;
    bailarines[c] = {
      name: String(x?.name || '').slice(0, 120),
      cat: String(x?.cat || '').slice(0, 60),
      alta: String(x?.alta || ''),
      activo: x?.activo !== false,
      idAntiguo: id,
      registros: {}
    };
  }
  for (const [sid, s] of Object.entries(obj.sessions)) {
    if (!SID.test(sid) || !s) continue;
    const [fecha, tipo] = sid.split('_');
    listas[sid] = {
      fecha, tipo,
      titulo: String(s.titulo || '').slice(0, 80),
      nota: String(s.nota || ''),
      by: {},
      updatedAt: s.updatedAt || new Date().toISOString()
    };
    const ids = new Set([...Object.keys(s.records || {}), ...Object.keys(s.motivos || {})]);
    for (const id of ids) {
      const c = codigoDe[id];
      if (!c) continue;
      const r = {};
      const e = s.records?.[id];
      if (ESTADOS.includes(e)) r.e = e;
      const m = String(s.motivos?.[id] || '').trim();
      if (m) r.m = m;
      if (Object.keys(r).length) bailarines[c].registros[sid] = r;
    }
  }
  const cfg = obj.config || {};
  return {
    app: 'tobas-mayaqui-asistencia', version: 2, exportado: new Date().toISOString(),
    bailarines, listas,
    config: { minimo: Number(cfg.minimo) || 75, justifOk: cfg.justifOk !== false }
  };
}
