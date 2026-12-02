# Asistencia Tobas Mayaqui

App web instalable para pasar lista en los ensayos de Tobas Mayaqui.

- **Profesores** entran con Google y pueden pasar lista, editar bailarines y listas, ver el panel y descargar PDF, Excel y respaldos.
- **Estudiantes** escriben su código secreto (por ejemplo `K7M2-QX9P`) y ven solo su propia asistencia.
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
