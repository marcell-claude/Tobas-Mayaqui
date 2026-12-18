# Bloques, guías y videos de pasos — Diseño

Fecha: 2026-12-18 · Estado: borrador para revisar
Boceto revisado por el dueño: https://claude.ai/artifact/Xns6ZCVtB1b5pQyMvvWAcD (privado)
Diseño anterior de la app: `docs/diseno.md`

## Para qué

Tobas Mayaqui tiene varios bloques: **Auqakuna** (todos los bailarines que hoy están en la app),
**Sumaqwarmi** y **Alkamari**, y pueden aparecer más. Ensayan juntos, cada uno con su bloque, y a veces
un bloque tiene un ensayo extra que los demás no tienen. Cada bloque tiene un **guía** y un **sub guía**.
Los videos de los pasos hoy están en Google Drive: una carpeta por bloque y, dentro, una carpeta por paso.

Se quiere:
- Separar a los bailarines por bloque y pasar lista por bloque.
- Que cada guía y sub guía trabaje solo con su bloque.
- Que cada bailarín vea, dentro de la app, los videos de pasos de su bloque. Solo el administrador agrega videos.
- Que el administrador personalice cada bloque: nombre, logo y color.
- Que la app use el naranja de la agrupación.

Éxito: en un ensayo conjunto cada guía marca a su bloque desde su teléfono sin ver a los demás; un bloque
puede tener su ensayo extra; los bailarines encuentran los videos de su bloque en la app, ordenados como en Drive.

## Metas

1. **Bloques** con nombre, logo y color. Se pueden crear más.
2. Cada bailarín pertenece a **un** bloque. El administrador puede cambiarlo de bloque.
3. **Actividades con bloques convocados**: un ensayo normal convoca a todos los bloques; un ensayo extra solo a algunos.
4. **Roles**:
   - **Administrador** (el dueño, y quien él designe): todo.
   - **Guía y sub guía** de un bloque, con los mismos permisos: ven y marcan solo su bloque, crean actividades
     solo para su bloque, agregan bailarines a su bloque y comparten sus códigos, ven el panel de su bloque.
     No agregan videos ni modifican otros bloques.
5. **Videos de pasos** por bloque, en carpetas como en Drive. Enlaces de YouTube (se ven dentro de la app, y el
   bailarín puede **repetir solo el tramo** que está aprendiendo, más lento si quiere) o de Drive (se abren
   aparte). Solo el administrador los agrega.
6. **Naranja de la agrupación** en toda la app.
7. Conservar todo: los 30 bailarines y su historial pasan a Auqakuna, con sus mismos códigos.

## No metas

- Un bailarín en varios bloques.
- Que guías o sub guías agreguen videos.
- Tramos guardados con nombre por el administrador en cada video (se puede sumar más adelante).
- Videos privados en YouTube o guardados en Firebase (el almacenamiento de archivos exige plan con tarjeta).
- Notificaciones, pagos, check-in del propio bailarín.

## Anti-metas (sería un fracaso aunque funcione)

- Que un guía pueda leer o marcar la asistencia de otro bloque, aunque sepa usar las herramientas del navegador.
- Que un bailarín pierda su código o su historial con la actualización.
- Que pasar lista en un ensayo conjunto tome más toques que hoy.
- Cualquier costo mensual: todo debe seguir en el plan gratuito de Firebase.
- Subir al repositorio público datos reales o el correo del dueño.

## Restricciones

- Firebase plan gratuito (Spark): Firestore y Authentication; sin Cloud Functions ni Storage.
- Reglas de Firestore: como máximo 10 lecturas `get()/exists()` por evaluación.
- GitHub Pages: sitio estático y repositorio público. Las reglas se publican **a mano** en la consola de Firebase.
- En iPhone y iPad, un video de Drive dentro de otra página muchas veces no se reproduce (Safari bloquea sus
  cookies); por eso Drive se abre aparte.
- Los videos de YouTube deben estar como **no listados** y con "Permitir inserción" activado. Los de Drive,
  compartidos con "Cualquier persona con el enlace".

## Enfoques considerados

| Enfoque | A favor | En contra |
|---|---|---|
| **Extender la app actual; permisos por bloque en las reglas de Firestore (elegido)** | Un solo sistema; la privacidad la impone el servidor | Reglas y consultas más elaboradas |
| Ocultar los otros bloques solo en la pantalla | Más simple | Un guía con conocimientos podría leer todo; no cumple "solo su bloque" |
| Una app o proyecto de Firebase por bloque | Separación total | Tres apps que mantener; el administrador no ve el conjunto |
| Videos y logos en Firebase Storage | Subida directa desde la app | Exige plan con tarjeta |

Entrega en **dos partes**, elegida por el dueño:
- **Parte 1:** naranja, bloques, roles de guía y sub guía, pasar lista por bloque.
- **Parte 2:** videos de pasos.

La parte 1 cambia la forma de pasar lista; se prueba en ensayos reales antes de sumar los videos.

## Decisiones del dueño

- Bloques Auqakuna, Sumaqwarmi y Alkamari; se pueden agregar más. Auqakuna es el que ya está en el sistema.
- Ensayan juntos, cada uno con su bloque; puede haber ensayos extra de un solo bloque.
- Cada bloque tiene guía y sub guía. Cada guía ve **solo su bloque**.
- Cada guía o sub guía pertenece a **un solo bloque**.
- Solo el administrador sube videos. Videos en YouTube como "no listados" y también enlaces de Drive.
- En la app, las carpetas de videos copian el orden de Drive (carpeta por paso).
- Cada bailarín marca el tramo del video que quiere repetir; no hay tramos guardados por el administrador.
- Cada bloque tiene su logo, que el administrador sube.
- Color de la app: el naranja del logo, con encabezado negro (aprobado en el boceto).
- Entrega en dos partes.

## Diseño · Parte 1

### Datos (Firestore)

- `bloques/{bloqueId}` **nuevo**: `nombre`, `color` (`#RRGGBB` de una paleta fija), `logo` (imagen achicada como
  `data:image/...;base64`, máximo ~200 000 caracteres), `orden`. El id es aleatorio de 20 caracteres
  (como los ids automáticos de Firestore): un bailarín lo conoce solo a través de su propia ficha.
- `bailarines/{codigo}`: agrega `bloque` (id). El campo `cat` (categoría) deja de usarse; hoy está vacío en todos.
- `listas/{id}`: agrega `bloques` (lista de ids convocados). Puede haber **más de una actividad del mismo tipo
  el mismo día** (un ensayo conjunto y un ensayo extra): el id pasa a ser `fecha_tipo` para la primera y
  `fecha_tipo_xxxxx` (sufijo aleatorio corto) para las siguientes. Las claves de `registros` en cada bailarín
  siguen siendo los ids de lista, así que el historial existente no cambia.
- `profesores/{correo}`: agrega `rol` (`admin`, `guia` o `subguia`) y `bloque` (id, para guía y sub guía).
  Un perfil sin `rol` cuenta como `admin`: así quien ya era profesor conserva su acceso hasta que el dueño lo reasigne.
- `config/main`: agrega `esquema: 2` cuando termina la migración.

### Quién es quién

- **Dueño**: su correo está en las reglas (reemplazando `__CORREO_DUENO__` al pegarlas). Siempre es administrador.
- **Administrador**: el dueño o un perfil con `rol: admin`.
- **Guía / sub guía**: perfil con `rol` `guia`/`subguia` y `bloque`. Mismos permisos; el rol es solo una etiqueta.
- **Bailarín**: sin cuenta; entra con su código, como hoy.

La app, al entrar con Google, lee el perfil propio (`profesores/{correo}`). Si no existe, prueba listar `bloques`:
si puede, es el dueño; si no, la cuenta no está autorizada.

### Reglas de seguridad (resumen)

- `bloques`: `get` cualquiera (el bailarín necesita nombre, logo y color de su bloque); `list` cualquier profesor;
  escribir solo administrador, validando color, tamaño y formato del logo.
- `bailarines`: `get` cualquiera (por código, como hoy). `list`: administrador, o un guía **solo con la consulta
  filtrada por su bloque** (`where('bloque','==', suBloque)`). Crear y actualizar: administrador, o guía si la
  ficha es y sigue siendo de su bloque (no puede mover bailarines). Borrar (cambiar código): administrador o guía de ese bloque.
- `listas`: leer: administrador, o guía si su bloque está en `bloques` (consulta `array-contains`). Crear, editar
  y borrar: administrador, o guía si `bloques` es exactamente `[suBloque]`. En una actividad conjunta, el guía solo
  puede tocar `by` y `updatedAt` (lo que escribe al marcar asistencia).
- `profesores`: administrador lee y escribe todo; cada profesor puede leer su propio perfil.
- `config`: `get` cualquiera; escribir solo administrador.

Pruebas de reglas con el emulador para cada caso, incluidos los intentos de un guía de leer, listar o escribir otro bloque.

### Migración (automática)

La primera vez que un administrador abre la app nueva y `config.esquema` no es 2:
1. Crea el bloque **Auqakuna** si no hay ningún bloque.
2. Asigna Auqakuna a todo bailarín sin `bloque`.
3. Pone `bloques: [Auqakuna]` en toda lista sin `bloques`. Las 33 listas actuales son de Auqakuna.
4. Marca `esquema: 2`.

Es repetible sin daño. Mientras corre, la app muestra "Preparando bloques…". Restaurar un respaldo antiguo
(versión 1 o 2) pone a sus bailarines y listas en el primer bloque. El respaldo nuevo pasa a versión 3 e
incluye los bloques (con logos), el bloque de cada bailarín, los bloques de cada lista y los perfiles de
profesores; en la parte 2, también las carpetas de videos.

**Orden obligatorio al publicar:** primero el dueño pega las reglas nuevas en la consola de Firebase, después
se publica la app. Las reglas nuevas no impiden que el administrador use la app anterior mientras tanto.

### Pantallas

**Todos**
- Naranja de la agrupación (el del logo, `#E98A2E`) en botones principales, selecciones y pestaña activa, con texto
  oscuro sobre naranja para que se lea bien. Encabezado negro como el fondo del logo. En textos y enlaces se usa un naranja
  más oscuro (`#A85A12` en modo claro). Los colores de asistencia no cambian.
- `manifest` y `theme-color` con el negro del encabezado.

**Administrador** — pestañas Lista · Panel · Bailarines · Bloques
- **Lista**: la fila de fechas muestra todas las actividades; las de algunos bloques llevan los logos pequeños.
  La tarjeta indica "Todos los bloques" o los bloques convocados. Botones para filtrar por bloque (reemplazan a
  las categorías). Bailarines agrupados por bloque, con logo, nombre, "x de y marcados" y el color del bloque al
  costado. "+ Nueva" agrega "¿Quiénes van?" (Todos o algunos bloques). "Pasar lista de ensayo hoy" crea un
  ensayo de todos los bloques. En las opciones de una actividad, el administrador puede **agregar bloques
  convocados** (por ejemplo, convertir en ensayo de todos el que creó un guía para su bloque, en vez de crear
  otra lista el mismo día) y quitar un bloque solo si ninguno de sus bailarines tiene marca en esa actividad.
- **Panel**: asistencia general y por bloque; al tocar un bloque, sus bailarines. Filtros de período y tipo como
  hoy; el de categoría pasa a ser de bloque. PDF y Excel respetan el filtro.
- **Bailarines**: lista agrupada por bloque; al agregar se elige el bloque; se puede cambiar de bloque a un
  bailarín. Mínimo de asistencia, justificadas y respaldo, como hoy, solo para administradores.
- **Bloques** (nueva): una tarjeta por bloque con logo, nombre, cantidad de bailarines, guía y sub guía.
  Editar: subir o quitar logo, nombre, color, guía y sub guía (correo de Google y nombre), y mover bailarines.
  "+ Nuevo bloque". Un bloque se puede eliminar solo si no tiene bailarines. Lista de administradores
  adicionales (agregar o quitar).

**Guía y sub guía** — pestañas Lista · Panel · Bailarines
- Ven solo su bloque, con un aviso "Ves solo a ⟨bloque⟩". Marcan su bloque en las actividades conjuntas y en las
  de su bloque. "+ Nueva" crea solo actividades de su bloque, y si hoy no hay actividad, "Pasar lista de ensayo
  hoy" crea un ensayo de su bloque. En actividades conjuntas no ven opciones de mover o eliminar la lista.
  Lo habitual es que el administrador deje creados por adelantado los ensayos de todos los bloques
  ("+ Nueva" permite elegir varios días a la vez).
- Panel, PDF y Excel de su bloque. Bailarines: los de su bloque; agregar, dar de baja, ver, copiar, compartir y
  cambiar códigos. No mueven bailarines de bloque.

**Bailarín**
- Como hoy, más el logo y el nombre de su bloque.

### Logos

El administrador elige una imagen; la app la achica a 256×256 como máximo, sin recortarla (fondo
transparente), y la guarda como PNG en `bloques/{id}.logo`. Si no hay logo, se muestra un cuadrado del color
del bloque con sus dos primeras letras.

## Diseño · Parte 2 (videos)

### Datos

`bloques/{bloqueId}/carpetas/{carpetaId}`: `nombre`, `orden`, `items` (lista de `{ id, titulo, url, tipo, nota }`,
con `tipo` `yt`, `drive` o `carpeta`). Reglas: `get` y `list` cualquiera (hace falta conocer el id del bloque);
escribir solo administrador.

### Pantallas

- **Bailarín**: pestañas Asistencia · Videos. Videos muestra las carpetas de su bloque en orden, plegables.
  Un video de YouTube se abre en una hoja con el reproductor de YouTube dentro de la app (dominio sin cookies,
  con sus controles normales) y, debajo, controles para practicar. Los videos duran cerca de un minuto, así que
  lo central es **repetir solo un tramo** (pedido del dueño al revisar el boceto):
  - **Inicio aquí** y **Fin aquí** marcan el tramo en la posición actual. El video repite solo ese tramo: la app
    revisa la posición varias veces por segundo y vuelve al inicio del tramo al pasar el fin. **Quitar tramo**
    vuelve al video completo. Un fin antes del inicio se rechaza con un aviso.
  - Barra propia con el tramo marcado en naranja; se arrastra para ubicarse. Botones **−5 s** y **+5 s**.
  - **Velocidad** 0,5×, 0,75× y 1×.
  - El tramo y la velocidad de cada video se recuerdan en ese teléfono.
  - En iPhone y iPad el primer "play" tiene que ser un toque sobre el propio video (regla de Safari); después
    los controles de la app funcionan.
  Drive y carpetas de Drive abren el enlace aparte, sin estos controles. Sin conexión: "Los videos necesitan internet".
- **Guía**: pestaña Videos de su bloque, solo para ver.
- **Administrador**: pestaña Videos con selector de bloque; crear, renombrar, ordenar y eliminar carpetas;
  agregar, editar, ordenar y quitar videos pegando el enlace y escribiendo título y nota opcional. La app reconoce
  el tipo de enlace y avisa si no es de YouTube ni de Drive. Recordatorio fijo: YouTube como "no listado",
  Drive con "Cualquier persona con el enlace".

Enlaces de YouTube aceptados: `watch?v=`, `youtu.be/`, `shorts/`, `embed/`, `live/`. Enlaces de Drive:
`/file/d/…`, `open?id=…` y `/drive/folders/…`.

## Casos que hay que cuidar

1. Dos guías marcando a la vez en el mismo ensayo conjunto: escriben en fichas distintas y combinan `by` en la lista; ninguno pisa al otro.
2. Un bailarín que cambia de bloque conserva su historial; desde ese momento aparece en las listas de su nuevo bloque.
3. Un guía sin bloque asignado no tiene acceso.
4. Un guía que intenta listar bailarines o listas sin filtrar por su bloque recibe "sin permiso" (prueba de reglas).
5. Un logo muy grande o un archivo que no es imagen: se achica o se rechaza con un aviso.
6. Un video de YouTube que su dueño no permite insertar, o un enlace roto: la hoja muestra "Este video no se puede
   ver aquí" y un botón para abrirlo en YouTube.
7. Sin señal: marcar sigue funcionando como hoy. Crear bloques, mover bailarines y cambiar códigos piden conexión.

## Lo que hace el dueño (con pasos guiados)

1. Antes de la parte 1: pegar las reglas nuevas en la consola de Firebase.
2. Después: abrir la app como administrador (la migración corre sola), crear Sumaqwarmi y Alkamari, subir los
   logos, agregar a sus bailarines y registrar a guías y sub guías con su correo de Google.
3. Parte 2: crear las carpetas y pegar los enlaces de los videos.

## Queda a criterio de quien construye

- Formato exacto del sufijo de ids de listas; textos de ayuda y mensajes.
- Detalles visuales dentro del estilo aprobado en el boceto.
- Estructura de archivos y de las pruebas.
