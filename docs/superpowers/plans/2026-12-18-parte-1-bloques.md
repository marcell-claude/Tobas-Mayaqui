# Parte 1 · Bloques, guías y naranja — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Agregar bloques (con logo y color), roles de administrador y guía/sub guía con permisos por bloque impuestos por Firestore, actividades con bloques convocados y el naranja de la agrupación, migrando los datos actuales a Auqakuna.

**Architecture:** Se extiende la app actual. Lógica pura nueva en `src/listas.js` y `src/bloques.js`; `src/datos.js` recibe un *alcance* (`admin` o `guia` de un bloque) que decide qué consultas hace; las reglas de `firestore.rules` imponen el alcance en el servidor. La UI de profesor sigue en `src/ui/profesor.js`, salvo la pestaña Bloques, que va en `src/ui/bloques-admin.js`.

**Tech Stack:** Node 22, esbuild, Firebase JS SDK 12 (Firestore + Auth), node:test, @firebase/rules-unit-testing, emuladores de Firestore/Auth, Playwright (preinstalado).

**Spec:** `docs/superpowers/specs/2026-12-18-bloques-y-videos-design.md` (secciones "Diseño · Parte 1" y comunes). La parte 2 (videos) **no** entra en este plan.

## Global Constraints

- Estados de asistencia solo `P`, `T`, `J`, `F`; sin marca no cuenta. Sus colores no cambian.
- Plan gratuito de Firebase: sin Cloud Functions ni Storage. Logos dentro del doc del bloque.
- Id de bloque: 20 caracteres `[A-Za-z0-9]`. Color: `^#[0-9A-Fa-f]{6}$` de la paleta `['#B4432F','#7B3FA6','#16756A','#C27C0E','#2F5BB7','#B0306A','#4E7D23','#5B5F6B']`. Logo: `data:image/(png|jpeg|webp);base64,…`, máximo 200 000 caracteres, o vacío.
- Id de lista: `fecha_tipo` (la primera) o `fecha_tipo_xxxxx` (5 caracteres `[a-z0-9]`) para las siguientes del mismo día y tipo.
- Perfil de profesor: `rol` ∈ `admin | guia | subguia`; **sin `rol` = admin**. Guía y sub guía llevan `bloque`. Una persona, un bloque.
- El dueño (correo en las reglas) es administrador siempre, tenga o no perfil.
- Naranja: `--brand` `#E98A2E` (claro) / `#F09A3E` (oscuro); texto sobre naranja `#1B1411`; naranja como texto `#A85A12` (claro) / `#F4A64F` (oscuro); fondo suave `#FBEBDA` / `#3A2617`; encabezado `#120D0A` con texto `#F6EEE6` y secundario `#C9B8A6`.
- Repositorio público: nada de datos reales ni el correo del dueño; `firestore.rules` conserva `__CORREO_DUENO__`.
- Textos en español. Pruebas de emulador con `--test-concurrency=1`.

## Review Focus

1. Un perfil antiguo sin `rol` sigue siendo administrador (prueba de reglas, Task 3).
2. El dueño con un perfil de guía sigue siendo administrador (prueba de reglas, Task 3).
3. Un bailarín agregado de noche en Chile (después de las 21:00) queda con `alta` de ese día, no del siguiente (prueba de `fechaLocal`, Task 1, y `agregarBailarines` la usa, Task 4).
4. Dos actividades del mismo tipo el mismo día tienen ids distintos y el bailarín ve las dos en su historial (Task 1 y Task 5).
5. Un logo de foto grande o con mucho detalle se guarda igual, con respaldo en JPEG si el PNG supera el límite (e2e, Task 9).

---

### Task 1: Ids de lista y fecha local

**Files:** Create `src/listas.js`, `tests/listas.test.mjs`. Modify `src/migracion.js` (usar `SID_RE`), `src/ui/comun.js` (`splitSid` → `partesSid`, `todayStr` → `fechaLocal`), `src/ui/profesor.js` y `src/ui/estudiante.js` (reemplazar sus `VALID` por `esSid`), `package.json` (agregar el test a `npm test`).

**Interfaces — Produces:**
- `SID_RE`, `esSid(s): boolean`
- `partesSid(sid): {fecha, tipo}` — `fecha` = 10 primeros caracteres, `tipo` = segundo segmento.
- `nuevoSid(fecha, tipo, ocupado: (sid) => boolean, rand = Math.random): string`
- `fechaLocal(d = new Date()): 'YYYY-MM-DD'` en hora local.

- [ ] Tests: `esSid('2026-12-17_ensayo')`, `esSid('2026-12-17_ensayo_a1b2c')` verdaderos; `esSid('2026-12-17_ensayo_A1B2C')`, `esSid('2026-12-17_baile')` falsos; `partesSid('2026-12-17_presentacion_x9y8z')` → `{fecha:'2026-12-17', tipo:'presentacion'}`; `nuevoSid('2026-12-17','ensayo',()=>false)` → `'2026-12-17_ensayo'`; con `ocupado = s => s==='2026-12-17_ensayo'` → cumple `/^2026-12-17_ensayo_[a-z0-9]{5}$/`; `fechaLocal(new Date(2026,11,17,23,30))` → `'2026-12-17'`.
- [ ] `npm test` falla; implementar; pasa. Las pruebas existentes siguen pasando.
- [ ] Commit.

### Task 2: Ayudas de bloques

**Files:** Create `src/bloques.js`, `tests/bloques.test.mjs`; agregar a `npm test`.

**Interfaces — Produces:** `PALETA` (los 8 colores), `LOGO_MAX = 200000`, `iniciales(nombre): string`, `colorValido(c): boolean`, `logoValido(s): boolean`, `nuevoIdBloque(rand = Math.random): string`, `ordenarBloques(lista): lista` (por `orden`, luego `nombre` con `localeCompare('es')`).

- [ ] Tests: `iniciales('sumaqwarmi')` → `'Su'`; `iniciales('  ')` → `'?'`; `colorValido('#B4432F')` sí, `'#b4432f'` sí, `'red'` no; `logoValido('data:image/png;base64,iVBORw0KGgo=')` sí; `logoValido('data:text/html;base64,PGI+')` no; `logoValido('data:image/png;base64,' + 'A'.repeat(200000))` no; `nuevoIdBloque()` cumple `/^[A-Za-z0-9]{20}$/`; `ordenarBloques` ordena `[{orden:2,nombre:'B'},{orden:1,nombre:'Z'},{orden:1,nombre:'A'}]` como A, Z, B.
- [ ] Rojo, implementar, verde. Commit.

### Task 3: Reglas con roles y bloques

**Files:** Modify `firestore.rules`, `tests/reglas.test.mjs`.

**Interfaces — Produces** (funciones de reglas): `esDueno()`, `tienePerfil()`, `perfil()`, `rol()` (por defecto `'admin'`), `esAdmin()`, `esProfesor()`, `esGuia()` (rol guía o sub guía, con `bloque`, y no dueño), `miBloque()`, `esGuiaDe(b)`. Permisos exactamente como la sección "Reglas de seguridad" del spec, más: `profesores` solo acepta `rol` válido al escribir; `bloques` valida `nombre` (1–40), `colorValido` y `logo` (vacío o formato y largo válidos).

- [ ] Tests (siembra: bloques `BA` y `BB`; bailarines `AAAA2222` en BA y `BBBB3333` en BB; lista conjunta `L1` con `[BA,BB]`, lista `L2` solo `[BB]`; perfiles: `guia@t.cl` guía de BA, `sub@t.cl` sub guía de BA, `admin2@t.cl` rol admin, `viejo@t.cl` sin rol, `sinbloque@t.cl` guía sin bloque, `dueno@test.cl` con perfil de guía de BB):
  - anónimo: `get` de bailarín, bloque y config sí; `list` de bailarines, bloques, listas y profesores no; cualquier escritura no.
  - `viejo@t.cl` y `admin2@t.cl` leen y escriben todo (Review 1). `dueno@test.cl` también, pese a su perfil de guía (Review 2).
  - guía de BA: `list` de bailarines con `where('bloque','==',BA)` sí, sin filtro no; `get` de `BBBB3333` sí (lectura por código, igual que un bailarín); `update` de `AAAA2222` (registros) sí, moverlo a BB no, `update` de `BBBB3333` no; crear bailarín en BA sí, en BB no; listas con `where('bloques','array-contains',BA)` sí, sin filtro no, `get` de `L2` no; en `L1` cambiar solo `by` y `updatedAt` sí, cambiar `nota` no, borrar no; crear lista `[BA]` sí, `[BA,BB]` no; borrar una lista `[BA]` sí; leer su propio perfil sí, el de otro no; escribir perfiles, bloques o config no.
  - `sub@t.cl`: mismos resultados que el guía en dos casos representativos.
  - `sinbloque@t.cl` e intruso: sin acceso de profesor.
  - administrador: crear bloque con color inválido o logo `data:text/html` no; con logo PNG válido sí; perfil con `rol:'jefe'` no.
- [ ] `npm run test:reglas` falla; implementar; pasa. Si el emulador no acepta `miBloque() in resource.data.bloques` para la consulta `array-contains`, agregar a cada lista el mapa `convocados: {id: true}` y usar `resource.data.convocados[miBloque()] == true` con `where('convocados.'+id,'==',true)`; anotar la decisión en el ledger.
- [ ] Commit.

### Task 4: Capa de datos con bloques y alcance

**Files:** Modify `src/datos.js`, `tests/datos.test.mjs`.

**Interfaces — Consumes:** Task 1 (`SID_RE`, `partesSid`, `nuevoSid`, `fechaLocal`), Task 2 (`nuevoIdBloque`, `ordenarBloques`, `PALETA`).

**Produces:**
- `crearDatos(db, alcance = {rol:'admin'})`; `alcance` = `{rol:'admin'}` o `{rol:'guia'|'subguia', bloque}`. El guía consulta `bailarines` con `where('bloque','==',bloque)` y `listas` con el filtro de Task 3; no consulta `profesores`.
- `estado()`: `{ dancers:{[c]:{name,alta,activo,bloque}}, sessions:{[sid]:{fecha,tipo,titulo,nota,by,updatedAt,bloques,records,motivos}}, bloques:[{id,nombre,color,logo,orden}], config, profesores:[{correo,nombre,rol,bloque}], pendientes, cargado }`. `cargado` exige haber recibido bailarines, listas y bloques. Sesiones sin doc de lista solo se sintetizan para el administrador.
- `marcar(sid, mapa, quien)`, `motivo(sid, c, texto, quien)`, `nota(sid, texto, quien)`: si la lista existe, actualizan solo `by.<correo>` (con `FieldPath`) y `updatedAt` (y `nota`); si no existe, la crean con los bloques por defecto del alcance (admin: todos; guía: `[bloque]`).
- `crearListas(items:{fecha,tipo,titulo,bloques}[], quien): Promise<string[]>` (usa `nuevoSid`).
- `moverLista(sid, fecha, tipo): Promise<string>`; `eliminarLista(sid)`; `ponerLista(sid, sesion)` (incluye `bloques`).
- `cambiarBloquesLista(sid, bloques)`: rechaza con `Error('tiene-marcas')` si se quita un bloque con marcas en esa lista.
- `agregarBailarines(lista:{name,bloque}[], alta = fechaLocal()): Promise<string[]>`; `editarBailarin(c, {name?, activo?, bloque?})`; `cambiarCodigo(c): Promise<string>`.
- `crearBloque({nombre,color,logo}): Promise<string>` (`orden` = máximo + 1); `editarBloque(id, patch)`; `eliminarBloque(id)`: rechaza con `Error('tiene-bailarines')`.
- `guardarProfesor(correo, {nombre, rol, bloque}, quien)`; `quitarProfesor(correo)`; `guardarConfig(patch)`.
- `migrarABloques(): Promise<boolean>`: si `config.esquema !== 2`, crea "Auqakuna" (color `PALETA[0]`) si no hay bloques, asigna el primer bloque a bailarines sin `bloque` y listas sin `bloques`, y guarda `esquema: 2`; devuelve `true` si hizo algo.
- `respaldo()` versión 3 (agrega `bloques` y `profesores`); `restaurar(obj)` acepta versiones 1, 2 y 3; lo que no trae bloque va al primer bloque (creando Auqakuna si no hay ninguno); devuelve `{bailarines, listas, bloques}`.
- `leerEstudiante(db, codigo)`: agrega `bloque: {id,nombre,color,logo} | null`.
- `perfilProfesor(db, correo): Promise<{rol,bloque,nombre} | null>`.

- [ ] Ajustar los tests existentes a las firmas nuevas (`agregarBailarines` con `bloque`, `moverLista(sid, fecha, tipo)`) y agregar:
  - guía de BA con `crearDatos(dbGuia, {rol:'guia', bloque:BA})`: el estado trae solo bailarines y listas de BA, sin errores de permisos; marca en la lista conjunta y la ficha guarda la marca.
  - `marcar` sobre una lista inexistente la crea con todos los bloques (admin) o con `[BA]` (guía).
  - `crearListas` dos veces el mismo día y tipo → dos sids distintos; `moverLista` devuelve el sid nuevo y mueve las marcas.
  - `cambiarBloquesLista` agrega un bloque; quitar BA con marcas en BA → `tiene-marcas`.
  - `eliminarBloque` con bailarines → `tiene-bailarines`; sin bailarines → borra.
  - `migrarABloques` sobre datos antiguos: crea un solo bloque "Auqakuna", todos los bailarines y listas quedan en él, `esquema: 2`; segunda llamada → `false` y sin bloques nuevos.
  - `respaldo()` → `restaurar()` ida y vuelta con bloques y logo; `restaurar` de un respaldo versión 2 pone todo en el primer bloque.
  - `leerEstudiante` anónimo devuelve el bloque con nombre y color.
  - `agregarBailarines` sin `alta` usa `fechaLocal()` (Review 3).
- [ ] `npm run test:emu` muestra los fallos; implementar; todo pasa. Commit.

### Task 5: Naranja, logos en pantalla y vista del bailarín

**Files:** Modify `src/ui/estilos.css`, `src/ui/plantilla.html`, `static/manifest.webmanifest`, `src/ui/comun.js`, `src/ui/estudiante.js`. Create `tests/estudiante.test.mjs` (en `npm test`).

**Interfaces — Produces:** `logoBloque(b, clase = ''): string` en `comun.js`: `<img>` si hay logo, si no un cuadrado del color con `iniciales`; clases de tamaño `xs`, `s`, `m`, `l`, `xl` como en el boceto.

- [ ] Test: `htmlEstudiante` con un bloque `{nombre:'Sumaqwarmi', color:'#7B3FA6', logo:''}` y registros en `2026-12-17_ensayo` y `2026-12-17_ensayo_a1b2c` incluye "Sumaqwarmi" y dos filas de historial del 17 de diciembre (Review 4); con `bloque: null` no falla.
- [ ] Rojo, implementar, verde.
- [ ] Tokens naranja de los Global Constraints en modo claro y oscuro: botones principales, chips, fechas y pestaña activa en naranja con texto oscuro; enlaces y botones discretos con el naranja de texto; encabezado negro de ancho completo; `theme_color` y `background_color` del manifest `#120D0A`. El inicio usa los mismos tokens.
- [ ] `npm run build` sin errores; captura de inicio y de la vista del bailarín a 390 px en claro y oscuro. Commit.

### Task 6: Roles al entrar y migración

**Files:** Modify `src/main.js`, `src/ui/profesor.js` (firma `iniciarProfesor({datos, yo, salir})`), `tests/e2e.test.mjs`.

**Interfaces — Consumes:** `perfilProfesor`, `crearDatos(db, alcance)`, `migrarABloques`. **Produces:** `yo = {correo, rol:'admin'|'guia'|'subguia', bloque}`.

- [ ] E2E:
  - Datos sembrados sin bloques; entra el dueño → en el emulador aparece un solo bloque "Auqakuna", los bailarines y listas lo tienen y `config.esquema` es 2.
  - Entra `sinbloque@t.cl` → aviso "Tu cuenta no tiene un bloque asignado" y no entra.
  - Entra la guía de un bloque → en la lista aparecen solo los bailarines de su bloque.
- [ ] Rojo, implementar, verde:
  - Entrar: leer el perfil. Sin perfil, probar `list` de `bloques`: si funciona es el dueño; si no, no autorizado. Sin conexión, usar el último `yo` guardado para ese correo (`localStorage`, con try/catch).
  - Administrador con `esquema !== 2`: llamar `migrarABloques()` al primer estado `cargado`, con el aviso "Preparando bloques…" mientras se guarda.
  - Las pruebas e2e existentes siguen pasando.
- [ ] Commit.

### Task 7: Pasar lista por bloque

**Files:** Modify `src/ui/profesor.js`, `src/ui/plantilla.html`, `src/ui/estilos.css`, `tests/e2e.test.mjs`.

- [ ] E2E:
  - El administrador crea con "+ Nueva" un ensayo solo de Sumaqwarmi → en la lista aparecen solo bailarines de Sumaqwarmi y el doc tiene `bloques:[su]`.
  - En un ensayo conjunto el administrador ve un encabezado por bloque con su nombre y "x de y marcados", y el filtro por bloque deja uno solo.
  - La guía no ve "Mover lista", "Eliminar" ni la nota editable en un ensayo conjunto, y sí en uno de su bloque.
  - El administrador agrega Alkamari a un ensayo de Sumaqwarmi desde las opciones; quitar Sumaqwarmi con marcas muestra un aviso y no cambia nada.
- [ ] Rojo, implementar, verde:
  - Filas agrupadas por bloque con `logoBloque` y el color al costado.
  - Botones de filtro por bloque en lugar de categorías.
  - Logos pequeños en la fila de fechas para actividades de algunos bloques.
  - Etiquetas "Todos los bloques" o los bloques convocados.
  - "¿Quiénes van?" en "+ Nueva": el administrador elige; el guía tiene su bloque fijo.
  - "Pasar lista de ensayo hoy" crea la actividad con los bloques por defecto del alcance.
  - Opciones según permisos: el guía solo puede editar actividades de su bloque. El administrador además cambia los bloques convocados.
  - "Sin marcar", "Marcar presentes" y "Sin pasar lista" cuentan solo a los bailarines convocados.
  - Aviso "Ves solo a ⟨bloque⟩" para el guía.
- [ ] Commit.

### Task 8: Panel, exportaciones y bailarines por bloque

**Files:** Modify `src/ui/profesor.js`, `src/ui/plantilla.html`, `tests/e2e.test.mjs`.

- [ ] E2E:
  - El administrador agrega un bailarín eligiendo Alkamari y aparece bajo Alkamari.
  - El administrador cambia de bloque a un bailarín desde Editar.
  - La guía agrega un bailarín y queda en su bloque.
  - La guía no ve las secciones "Cómo se calcula" ni "Respaldo", ni el selector de bloque.
  - El Excel tiene la columna "Bloque".
- [ ] Rojo, implementar, verde:
  - Panel con filtro de bloque, en lugar del de categoría. La sección "Por bloque" reemplaza a "Por categoría"; el guía ve solo su bloque. La ficha muestra el bloque.
  - PDF y Excel con "Bloque".
  - Bailarines agrupados por bloque, con el código. El formulario de agregar y el de pegar varios piden el bloque (fijo para el guía).
  - Las secciones de mínimo de asistencia, respaldo y restaurar son solo para el administrador.
  - La sección Profesores sale de aquí y pasa a Bloques (Task 9).
- [ ] Commit.

### Task 9: Pestaña Bloques (administrador)

**Files:** Create `src/ui/bloques-admin.js`, `src/ui/logos.js`. Modify `src/ui/profesor.js` (pestaña y hoja), `src/ui/plantilla.html`, `src/ui/estilos.css`, `tests/e2e.test.mjs`.

**Interfaces — Produces:**
- `achicarLogo(file): Promise<string>`: imagen contenida en 192×192 sin recortar. Prueba primero PNG; si supera `LOGO_MAX`, usa JPEG 0,85 con fondo blanco. Rechaza lo que no sea imagen.
- `iniciarBloquesAdmin({ datos, yo, obtenerEstado, alCambiar })` devuelve `{ dibujar() }` y maneja sus propios eventos dentro de `#v-bloques` y `#hojaBloque`.

- [ ] E2E:
  - Editar Sumaqwarmi: subir `static/icono-192.png`, cambiar el color y guardar. El doc queda con un logo `data:image/png` y el color nuevo, y la lista muestra el logo.
  - Subir una imagen de 1600×1600 con ruido (generada por la prueba) se guarda con un logo de 200 000 caracteres o menos (Review 5).
  - Asignar `guia2@t.cl` como guía de Alkamari crea su perfil con `rol: 'guia'` y ese `bloque`; cambiarlo por otro correo borra el perfil anterior.
  - Mover un bailarín desde la hoja del bloque.
  - Crear un bloque nuevo. Eliminar uno con bailarines no se permite; uno vacío sí, con doble toque.
  - Agregar y quitar un administrador.
- [ ] Rojo, implementar, verde:
  - Tarjetas de bloque (logo, nombre, cantidad de bailarines, guía y sub guía).
  - Hoja de edición como en el boceto, más correo y nombre de guía y sub guía, y "Eliminar bloque".
  - Sección Administradores ("Tú" para el dueño sin perfil).
  - Pestaña visible solo para el administrador. La barra de pestañas se reparte en el número de pestañas visibles.
  - Crear o eliminar bloques, mover bailarines y guardar logos piden conexión: sin señal, aviso y no se intenta.
- [ ] Commit.

### Task 10: Preparar la publicación

**Files:** Modify `README.md`.

- [ ] README:
  - Pasos para pegar las reglas nuevas **antes** de publicar.
  - Primer ingreso del administrador: la migración automática.
  - Crear bloques, subir logos y registrar guías.
- [ ] `npm run test:todo` y `npm run build` pasan completos. Capturas de las vistas de administrador y guía a 390 px.
- [ ] Commit. Publicar en `main` se hace con el dueño, después de que pegue las reglas.
