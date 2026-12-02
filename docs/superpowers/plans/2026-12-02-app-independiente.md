# Asistencia Tobas Mayaqui independiente — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Una PWA estática (GitHub Pages) con Firebase (Firestore + Auth Google) que reproduce la app de asistencia actual para profesores y agrega una vista de solo lectura por código para estudiantes.

**Architecture:** JS sin framework, módulos ES en `src/` empaquetados con esbuild a `public/`. Lógica pura (códigos, cálculo, migración) separada de la capa de datos (`src/datos.js`, Firestore) y de la UI (`src/ui/*`). La UI de profesor es un port de la app actual que trabaja sobre la misma forma en memoria `{dancers, sessions, config}`, armada por `datos.js` desde el modelo por bailarín.

**Tech Stack:** Node 22, esbuild, firebase (SDK modular, empaquetado, no CDN), jsPDF (empaquetado), node:test, @firebase/rules-unit-testing, Firestore/Auth emulators (firebase-tools 15.37.0), Playwright (preinstalado).

**Spec:** `docs/diseno.md`

## Global Constraints

- Estados solo `P`, `T`, `J`, `F`; sin marca = no cuenta. No existe `N`.
- % = (P+T)/(P+T+F) si `justifOk`, si no (P+T)/(P+T+F+J); `null` si denominador 0. Mínimo por defecto 75, `justifOk` por defecto true.
- Ids de lista: `/^\d{4}-\d{2}-\d{2}_(ensayo|presentacion|reunion)$/`.
- Código: 8 caracteres del alfabeto `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, mostrado como `XXXX-XXXX`, guardado sin guion como id de `bailarines/{codigo}`.
- Colecciones: `bailarines`, `listas`, `config/main`, `profesores/{correo en minúsculas}`.
- El repositorio es público: **nunca** commitear datos reales (nombres, respaldos) ni el correo del dueño. `firestore.rules` usa el marcador `__CORREO_DUENO__`.
- Textos de la app en español de Chile, mismo estilo visual (Barlow, tokens de color, modo oscuro).
- Plan gratuito de Firebase (sin Cloud Functions).

## Review Focus

1. Un estudiante con código válido intenta `list` de `bailarines` o leer `listas` → debe ser rechazado (test de reglas).
2. Marcar sin señal y recargar → la marca sigue visible y se sube al volver (persistencia IndexedDB habilitada; test e2e con red cortada en emulador).
3. Código escrito con minúsculas, espacios o guion (`k7m2 qx9p`) → se normaliza y entra (test unitario).
4. Cambiar el código de un bailarín mientras su ficha tiene registros → el código nuevo tiene todo el historial y el viejo deja de existir (test de datos).
5. Restaurar dos veces el mismo respaldo → no duplica bailarines (match por id/código antiguo guardado en `idAntiguo`) (test de datos).

---

### Task 1: Proyecto base y lógica pura

**Files:** Create `package.json`, `.gitignore`, `src/codigos.js`, `src/calculo.js`, `tests/codigos.test.mjs`, `tests/calculo.test.mjs`

**Interfaces — Produces:**
- `generarCodigo(rand?: () => number): string` (8 chars, sin guion)
- `normalizarCodigo(input: string): string | null` (mayúsculas, quita espacios/guiones; null si no son 8 chars válidos)
- `formatearCodigo(c: string): string` → `XXXX-XXXX`
- `pct(asist: number, F: number, J: number, justifOk: boolean): number|null`
- `resumenBailarin(registros: {[sid]: {e, m?}}, cfg): {P,T,J,F,pct}`

- [ ] Tests: `normalizarCodigo(' k7m2-qx9p ')==='K7M2QX9P'`; `normalizarCodigo('K7M2QX90')===null` (0 no válido); `generarCodigo()` cumple regex `^[A-HJ-NP-Z2-9]{8}$`; `pct(3,1,1,true)===75`; `pct(3,1,1,false)===60`; `pct(0,0,2,true)===null`; `resumenBailarin` con P,T,F,J → `{P:1,T:1,F:1,J:1,pct:66.67…}`.
- [ ] Correr `npm test` → falla; implementar; pasa. `.gitignore`: `node_modules`, `public/`, `datos/`, `*.respaldo.json`.
- [ ] Commit.

### Task 2: Reglas de seguridad

**Files:** Create `firestore.rules`, `firebase.json` (emuladores firestore 8080, auth 9099), `tests/reglas.test.mjs`

- [ ] Tests (emulador, `__CORREO_DUENO__` reemplazado por `dueno@test.cl` al cargar): sin sesión `get bailarines/X` OK; sin sesión `list bailarines` y `get listas/X` y escribir cualquier cosa → denegado; dueño (token email verificado) lee/escribe todo; correo en `profesores` lee/escribe todo; usuario Google no profesor → denegado igual que anónimo; correo no verificado → no es profesor; `get config/main` sin sesión OK, escribir denegado.
- [ ] Script `npm run test:reglas` = `firebase emulators:exec --only firestore "node --test tests/reglas.test.mjs"`.
- [ ] Commit.

### Task 3: Capa de datos

**Files:** Create `src/datos.js`, `tests/datos.test.mjs`

**Interfaces — Produces** (todas async salvo `suscribir`):
- `crearDatos(db): Datos` con:
  - `suscribir(onCambio: (estado) => void, onError)` → estado `{dancers:{[codigo]:{name,cat,alta,activo}}, sessions:{[sid]:{fecha,tipo,titulo,nota,by,updatedAt,records:{[codigo]:e},motivos:{[codigo]:m}}}, config, profesores:[...], pendientes:boolean}`; devuelve función para desuscribir.
  - `marcar(sid, mapa: {[codigo]: e|null}, quien)`; `motivo(sid, codigo, texto, quien)`; `nota(sid, texto, quien)`
  - `crearListas([{fecha,tipo,titulo}], quien)`; `moverLista(sid, nuevoSid)`; `eliminarLista(sid)`; `ponerLista(sid, sesion)` (para deshacer)
  - `agregarBailarines([{name,cat}])` → genera códigos; `editarBailarin(codigo, patch)`; `cambiarCodigo(codigo) → nuevoCodigo`
  - `guardarConfig(patch)`; `agregarProfesor(correo, nombre)`; `quitarProfesor(correo)`
  - `respaldo() → objeto {app:'tobas-mayaqui-asistencia', version:2, bailarines, listas, config}`; `restaurar(obj)` acepta version 1 (app antigua) y 2.
- `leerEstudiante(db, codigo) → {name, cat, registros, config} | null` (solo `getDoc`, nunca list).
- `quien` = correo del profesor; `by` en listas = `{[correo]: iso}`.

- [ ] Tests contra emulador (reglas desactivadas): marcar y desmarcar (null borra el campo); motivo; mover lista reescribe claves en todas las fichas; eliminar lista borra claves y doc; cambiar código conserva registros y borra el viejo (Review 4); restaurar v1 dos veces no duplica (Review 5); `respaldo()`→`restaurar()` ida y vuelta idéntico; `leerEstudiante` código inexistente → null.
- [ ] Commit.

### Task 4: Migración y verificación con datos reales (local, no se commitean datos)

**Files:** Create `src/migracion.js` (pura: `desdeV1(obj, generar) → v2`), `tests/migracion.test.mjs`, `scripts/convertir-artefacto.mjs` (lee `datos/roster/main.json` + `datos/sessions/*.json` → `datos/migracion.respaldo.json`)

- [ ] Test: v1 de ejemplo con 2 bailarines y 2 listas → v2 con registros por bailarín, `idAntiguo` conservado, `N` descartado, motivos y notas conservados.
- [ ] Correr el script con los datos reales; verificar totales P 284, T 15, F 305, J 10; 30 bailarines; 33 listas; % por bailarín igual al cálculo antiguo.
- [ ] Commit (solo código).

### Task 5: Interfaz, PWA y build

**Files:** Create `src/ui/estilos.css`, `src/ui/plantilla.html`, `src/ui/comun.js` (helpers de fecha/esc/toast), `src/ui/inicio.js`, `src/ui/estudiante.js`, `src/ui/profesor.js` (port de la app actual), `src/main.js`, `src/config.js` (config Firebase, vacía = pantalla "falta configurar"), `scripts/build.mjs`, `static/manifest.webmanifest`, `static/sw.js`, `static/icono-192.png`, `static/icono-512.png`

- [ ] Inicio: "Soy estudiante" (input código + Entrar) y "Soy profesor" (Google). Recuerda rol/código en localStorage (try/catch). Correo Google no autorizado → mensaje "Esta cuenta no es de profesor" + salir.
- [ ] Estudiante: nombre, % grande vs mínimo, conteos con palabras, historial reciente primero con motivo; código inválido → "Código no encontrado".
- [ ] Profesor: port de Lista/Panel/Bailarines sin `N`, sin "no convocado", "incompleta" → solo "X sin marcar"; en ficha: código formateado + copiar + compartir (`navigator.share`, fallback copiar) + cambiar código (doble toque); sección Profesores en Bailarines; descargas con `<a download>`; indicador "Guardado / Guardando… / Sin conexión" desde `pendientes` y `navigator.onLine`.
- [ ] `?emu=1` o `localhost` → conecta a emuladores.
- [ ] Service worker: cachea el shell; red primero para `index.html`.
- [ ] `npm run build` genera `public/`; commit.

### Task 6: Pruebas de punta a punta

**Files:** Create `tests/e2e.test.mjs`, `scripts/sembrar.mjs`

- [ ] Con emuladores + servidor estático: profesor entra (Google del emulador), marca P a un bailarín, escribe motivo; estudiante con su código ve el registro y el %; código de otro estudiante no muestra nada del primero; cortar red (`context.setOffline`) → marcar → recargar → marca visible → volver online → aparece en el emulador (Review 2). Capturas a 390px.
- [ ] Commit.

### Task 7: Publicación y guía

**Files:** Create `.github/workflows/pages.yml` (build + deploy de `public/` con actions/deploy-pages), `README.md` (pasos Firebase para el dueño en español)

- [ ] Commit y push cuando el repositorio esté conectado.
