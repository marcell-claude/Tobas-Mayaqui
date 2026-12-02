// Tarde cuenta como asistencia. Sin marca no cuenta. Las justificadas cuentan
// en el denominador solo si justifOk es false.
export function pct(asist, F, J, justifOk) {
  const den = justifOk ? asist + F : asist + F + J;
  return den ? (asist / den) * 100 : null;
}

export function resumenBailarin(registros, cfg) {
  const k = { P: 0, T: 0, F: 0, J: 0 };
  for (const r of Object.values(registros || {})) if (r && k[r.e] != null) k[r.e]++;
  return { ...k, pct: pct(k.P + k.T, k.F, k.J, cfg.justifOk !== false) };
}
