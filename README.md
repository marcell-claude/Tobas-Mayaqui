# Asistencia Tobas Mayaqui

App web instalable para pasar lista en los ensayos de Tobas Mayaqui.

- Los bailarines están separados por **bloques** (por ejemplo Auqakuna, Sumaqwarmi y Alkamari), cada uno con su logo y su color.
- **Administradores** entran con Google y pueden hacer todo: pasar lista, editar bailarines, listas y bloques, ver el panel y descargar PDF, Excel y respaldos.
- **Guía y sub guía** de un bloque entran con Google y solo ven y cambian su propio bloque.
- **Bailarines** escriben su código secreto (por ejemplo `K7M2-QX9P`) y ven solo su propia asistencia.
- Funciona sin señal: las marcas quedan en el teléfono y se envían al volver la conexión.

Los datos viven en Firebase (Firestore) y están protegidos por las reglas de `firestore.rules`.
El código de este repositorio es público, pero **los datos no**.

## Puesta en marcha (una sola vez)

### 1. Crear el proyecto de Firebase
1. Entra a <https://console.firebase.google.com> con tu cuenta de Google y toca **Crear un proyecto**
   (por ejemplo `tobas-mayaqui`). Puedes desactivar Google Analytics.
2. Menú **Compilación → Firestore Database → Crear base de datos**. Elige la ubicación
   `southamerica-west1 (Santiago)` y el **modo de producción**.
3. En Firestore, pestaña **Reglas**: borra lo que haya, pega el contenido de `firestore.rules`
   **reemplazando `__CORREO_DUENO__` por tu Gmail en minúsculas**, y toca **Publicar**.
4. Menú **Compilación → Authentication → Comenzar**. En **Método de acceso**, activa **Google**
   (elige tu correo como correo de asistencia) y guarda.
5. En **Authentication → Configuración → Dominios autorizados**, agrega `marcell-claude.github.io`.
6. En **Configuración del proyecto** (engranaje) → **Tus apps** → ícono **`</>`** (Web), ponle un nombre
   y registra la app. Copia los valores de `firebaseConfig` en `src/config.js`.

### 2. Publicar en GitHub Pages
1. En el repositorio: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
2. Cada vez que se sube un cambio a la rama `main`, la app se publica sola en
   `https://marcell-claude.github.io/Tobas-Mayaqui/`.

### 3. Traer los datos de la app anterior
1. Entra a la app nueva como profesor.
2. Pestaña **Bailarines → Respaldo → Restaurar desde un archivo** y elige el respaldo
   (sirve el archivo que descarga la app anterior o el convertido con `scripts/convertir-artefacto.mjs`).
3. En **Bailarines → Códigos de estudiantes → Copiar todos los códigos** obtienes la lista para repartir.

## Actualizar a bloques (una sola vez)

El orden importa: **primero las reglas, después la app nueva**. La app nueva no funciona con las reglas antiguas;
la app antigua, en cambio, sigue sirviendo para pasar lista con las reglas nuevas mientras tanto.

1. **Pegar las reglas nuevas.** En <https://console.firebase.google.com> → tu proyecto →
   **Firestore Database → Reglas**: borra todo, pega el contenido nuevo de `firestore.rules`
   **reemplazando `__CORREO_DUENO__` por tu Gmail en minúsculas**, y toca **Publicar**.
2. **Publicar la app nueva** subiendo los cambios a la rama `main` (se publica sola en un par de minutos).
3. **Primer ingreso del administrador.** Entra con tu cuenta de Google. La app muestra
   «Preparando bloques…» y hace el cambio sola, una única vez: crea el bloque **Auqakuna** y deja en él
   a todos los bailarines y todas las listas que ya existían. No se pierde ni cambia ninguna marca.
   Si aparece «No se pudieron preparar los bloques», revisa la conexión y que publicaste las reglas del paso 1,
   y vuelve a abrir la app.
4. **Crear los otros bloques.** Pestaña **Bloques → + Nuevo bloque**: escribe el nombre, elige un color,
   toca **Subir logo** para elegir la imagen desde el teléfono o el computador, y toca **Guardar**.
5. **Registrar guía y sub guía.** En la hoja de cada bloque escribe el Gmail (y el nombre) del guía y del
   sub guía, y toca **Guardar**. Esas personas entran con su cuenta de Google y solo ven su bloque.
   Cada persona puede estar en un solo bloque. A un administrador (ni a ti) no hace falta anotarlo como guía:
   ya ve y marca todos los bloques. Si eliminas un bloque, su guía y sub guía dejan de tener acceso.
6. **Mover bailarines.** En la hoja del bloque, cada bailarín tiene un selector para pasarlo a otro bloque.
   También se puede cambiar desde **Bailarines** al editar a cada uno.
7. **Otros administradores.** En **Bloques → Administradores** agrega el Gmail de quien deba poder hacer todo.

Al pasar lista, **+ Nueva** pregunta «¿Quiénes van?»: todos los bloques (ensayo conjunto) o solo algunos
(por ejemplo, un ensayo extra de un bloque). Un guía crea actividades solo para su bloque.

## Para desarrollar

Requiere Node 22 y Java 21 (para los emuladores de Firebase).

```bash
npm install
npm run test:todo   # pruebas unitarias + reglas + datos + punta a punta con emuladores
npm run build       # genera public/
```

Para probar a mano: `npm run emuladores` en una terminal, `npm run build && npm run servir` en otra,
y abre <http://127.0.0.1:5173>. En modo local la app usa los emuladores (proyecto `demo-tobas`).

**Nunca subas datos reales** (respaldos, la carpeta `datos/`) a este repositorio: es público.
