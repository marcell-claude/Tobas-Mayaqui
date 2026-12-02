// Convierte los datos leídos del artefacto antiguo (datos/roster/main.json y
// datos/sessions/*.json) en un respaldo version 2 listo para "Restaurar".
// Verifica que los totales y porcentajes coincidan. La carpeta datos/ no se sube a GitHub.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { desdeV1 } from '../src/migracion.js';
import { generarCodigo } from '../src/codigos.js';
import { resumenBailarin, pct } from '../src/calculo.js';

const dir = process.argv[2] || 'datos';
const dancers = JSON.parse(readFileSync(`${dir}/roster/main.json`, 'utf8')).dancers;
const sessions = {};
for (const f of readdirSync(`${dir}/sessions`)) {
  if (f.endsWith('.json')) sessions[f.slice(0, -5)] = JSON.parse(readFileSync(`${dir}/sessions/${f}`, 'utf8'));
}
const v1 = { app: 'tobas-mayaqui-asistencia', version: 1, dancers, sessions, config: { minimo: 75, justifOk: true } };
const v2 = desdeV1(v1, generarCodigo);

// Totales antiguos vs nuevos
const antes = { P: 0, T: 0, F: 0, J: 0 }, despues = { P: 0, T: 0, F: 0, J: 0 };
for (const s of Object.values(sessions)) for (const e of Object.values(s.records || {})) if (antes[e] != null) antes[e]++;
for (const b of Object.values(v2.bailarines)) for (const r of Object.values(b.registros)) if (despues[r.e] != null) despues[r.e]++;

// Porcentaje por bailarín, calculado como la app antigua (por sesión) y como la nueva (por ficha)
let distintos = 0;
for (const [c, b] of Object.entries(v2.bailarines)) {
  const k = { P: 0, T: 0, F: 0, J: 0 };
  for (const s of Object.values(sessions)) { const e = s.records?.[b.idAntiguo]; if (k[e] != null) k[e]++; }
  const viejo = pct(k.P + k.T, k.F, k.J, true), nuevo = resumenBailarin(b.registros, v2.config).pct;
  if (viejo !== nuevo) { distintos++; console.log('DISTINTO', c, viejo, nuevo); }
}
writeFileSync(`${dir}/migracion.respaldo.json`, JSON.stringify(v2));
console.log(JSON.stringify({
  bailarines: Object.keys(v2.bailarines).length,
  activos: Object.values(v2.bailarines).filter((b) => b.activo).length,
  listas: Object.keys(v2.listas).length, antes, despues, porcentajesDistintos: distintos
}));
