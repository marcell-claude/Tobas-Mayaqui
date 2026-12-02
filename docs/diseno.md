# Asistencia Tobas Mayaqui — app independiente

Fecha: 2026-12-02 · Estado: borrador para aprobar

## Para qué

Hoy la asistencia del grupo de baile Tobas Mayaqui se toma con una app hecha en Claude
(un artefacto). Funciona, pero depende de Claude. Se quiere la misma app, propia e
independiente, instalable desde un enlace web, y con dos tipos de usuario:

- **Profesores**: hacen todo (pasar lista presencial, editar bailarines y listas, panel, exportar).
- **Estudiantes**: solo ven **sus propios** datos. No modifican nada ni ven a otros.

Éxito = los profesores pasan lista en la sala igual de rápido que hoy, cada estudiante consulta
su asistencia con su código, y no se pierde nada del historial actual.

## Metas

1. Reproducir la app actual para profesores: pestañas Lista, Panel y Bailarines, con su
   comportamiento actual (estados Presente, Tarde, Justificada y Falta; motivos, notas, actividades ensayo/presentación/reunión,
   mover o eliminar una lista, altas y bajas, mínimo esperado,
   "justificadas no bajan el %", PDF, tabla para Excel, respaldo y restauración).
2. Vista de estudiante con código secreto.
3. Migrar los datos actuales: 30 bailarines (18 activos) y 33 listas de ensayo (17-jul a 27-nov-2026).
4. Instalable desde el enlace (PWA) en Android, iPhone y computador.
5. Funciona sin señal en la sala: guarda las marcas y las sube al volver internet.

## No metas

- Tiendas de apps (Play Store / App Store).
- Check-in del propio estudiante o QR: la asistencia la marca el profesor, presencialmente.
- Pagos, paquetes de clases, notificaciones.

## Anti-metas (sería un fracaso aunque "funcione")

- Que un estudiante pueda ver la asistencia de otro, o modificar cualquier cosa.
- Perder o alterar registros del historial al migrar.
- Que pasar lista se vuelva más lento o requiera más toques que hoy.
- Costos mensuales: debe caber en el plan gratuito de Firebase.

## Enfoques considerados

| Enfoque | A favor | En contra |
|---|---|---|
| **Firebase (elegido)** | Gratis a esta escala, modo sin conexión incluido, reglas de seguridad reales en el servidor | Requiere crear el proyecto en la cuenta de Google del dueño |
| Supabase | Base SQL, parecido | En plan gratis se pausa tras 7 días sin uso |
| Google Sheets + app | Datos visibles en una planilla | Lento, mal sin señal, difícil proteger los códigos |

El dueño eligió Firebase.

## Decisiones del dueño

- Estudiantes entran con **código secreto** (no correo ni contraseña). Se acepta que quien tenga el
  código ve los datos de ese estudiante. Un apoderado puede usar el mismo código.
- Asistencia presencial, marcada por profesores desde la app.
- Instalación desde enlace web.

## Diseño

### Acceso

- **Profesores**: inician sesión con Google. Son profesores los correos listados en la colección
  `profesores`. El correo del dueño queda fijo en las reglas como administrador inicial, para que
  pueda entrar la primera vez y agregar a los demás desde la app.
- **Estudiantes**: en la pantalla de inicio escriben su código (8 caracteres, p. ej. `K7M2-QX9P`,
  alfabeto sin caracteres confundibles como 0/O, 1/I). El teléfono lo recuerda; hay botón "Salir".
  No hay cuenta ni sesión de Firebase para estudiantes.

### Datos (Firestore)

La app actual guarda una ficha por lista con la asistencia de todos; un estudiante no puede leer
esa ficha sin ver a todos. Se reorganiza **por bailarín**, y el código del bailarín es el
identificador de su ficha:

- `bailarines/{codigo}`: `nombre`, `categoria`, `alta` (fecha), `activo`,
  `registros: { "<fecha>_<tipo>": { e: "P|T|J|F", m: "motivo opcional" } }`.
- `listas/{fecha_tipo}`: `fecha`, `tipo`, `titulo`, `nota`, `por` (quién y cuándo editó),
  `actualizado`. Solo profesores.
- `config/main`: `minimo` (75), `justifOk` (true), `ultimoRespaldo`.
- `profesores/{correo}`: `nombre`, `agregadoPor`, `fecha`.

### Reglas de seguridad (resumen)

- `bailarines`: **leer uno por su id** (get): cualquiera. **Listar** y **escribir**: solo profesores.
  Así, sin el código no se llega a ninguna ficha, y con el código solo a esa.
- `listas`, `profesores`: leer y escribir solo profesores (escribir `profesores`: solo profesores).
- `config/main`: leer cualquiera (el estudiante necesita el mínimo y la regla de justificadas para
  calcular su %); escribir solo profesores.
- Profesor = sesión de Google con correo verificado que existe en `profesores`, o el correo del dueño.

### Operaciones de profesor sobre el modelo nuevo

- Marcar estado o motivo: actualizar `registros.<id lista>` en la ficha del bailarín, y `por`/`actualizado`
  en `listas/<id>`.
- Mover lista (otra fecha o actividad) y eliminar actividad: un lote de escrituras sobre todas las
  fichas que tengan esa lista, más la ficha de la lista. (Con 30 bailarines cabe en un solo lote.)
- **Cambiar código** de un bailarín: crear la ficha con un código nuevo y borrar la anterior, en un lote.
  El código anterior deja de funcionar.
- Ver, copiar o compartir el código desde la ficha del bailarín (compartir usa el menú del teléfono,
  p. ej. para enviarlo por WhatsApp con el enlace de la app).

### Pantallas

- **Inicio**: logo, "Soy estudiante → ingresar código" y "Soy profesor → entrar con Google".
- **Profesor**: igual a la app actual (Lista, Panel, Bailarines), más en Bailarines: código de cada
  uno, cambiar código, y gestión de profesores (agregar / quitar correos).
- **Estudiante**: nombre, porcentaje grande comparado con el mínimo, conteo P/T/F/J, e historial
  (fecha, actividad, estado, motivo), lo más reciente arriba. Solo lectura.

Boceto estudiante:

```
 Tobas Mayaqui                    [Salir]
 Camila R.
 ┌────────────────────────────────┐
 │  82%   mínimo 75% ✓            │
 │  P 20 · T 3 · F 5 · J 1         │
 └────────────────────────────────┘
 Historial
  jue 27 nov · Ensayo        Falta
  mar 25 nov · Ensayo        Presente
  ...
```

### Estados de asistencia (decisión del dueño)

Solo cuatro: **Presente (P), Tarde (T), Justificada (J) y Falta (F)**. Se elimina "No convocado":
si un bailarín no debía asistir, simplemente no se marca, y esa lista no cuenta para él. Por eso:

- Se quita la opción "marcar como no convocados a los que faltan por marcar".
- Que queden bailarines sin marcar ya no se trata como lista incompleta ni atrasada; se muestra
  solo como dato ("3 sin marcar"), y se mantiene el filtro "Solo sin marcar" para revisar.
- En la vista del estudiante los estados van con palabra completa ("Presente", "Falta"...), no con letra.
- Los datos actuales no tienen ningún "No convocado", así que la migración no cambia.

### Cálculo del porcentaje

Igual que hoy: tarde cuenta como asistencia; quien queda sin marcar no cuenta; si `justifOk`,
% = (P+T) / (P+T+F), y si no, (P+T) / (P+T+F+J). El estudiante ve el mismo número que el
profesor ve para él en el Panel.

### Sin conexión

Se usa la persistencia sin conexión de Firestore: las marcas se guardan en el teléfono y se
sincronizan al volver la señal. El indicador de estado (conectado / pendiente) se mantiene. Reemplaza
la cola manual de pendientes de la app actual.

### Migración

1. Convertir los datos actuales (ficha de bailarines + 33 listas) al modelo nuevo, generando un código
   nuevo y aleatorio para cada bailarín. Los ids actuales no sirven como código porque son predecibles.
2. El dueño, ya como profesor, usa "Restaurar desde un respaldo" en la app nueva con el archivo convertido.
   La restauración acepta también el formato de respaldo de la app antigua.
3. Verificación: los mismos totales (P 284, T 15, F 305, J 10; 30 bailarines; 33 listas) y los
   porcentajes por bailarín iguales a los de la app antigua.
4. El día del cambio se repite con un respaldo fresco de la app antigua, para no perder marcas recientes.

### Tecnología

- Una página web estática (HTML, CSS y JavaScript sin framework, como la app actual) más un
  manifiesto y un service worker para instalarla. Firebase JS SDK y jsPDF desde CDN.
- Mismo diseño visual (tipografías Barlow, colores, modo oscuro, logo).
- Alojamiento gratuito con enlace propio (ver pendientes).

## Lo que necesita hacer el dueño (con pasos guiados)

1. Crear un proyecto Firebase gratuito con su cuenta de Google, activar Firestore y el inicio de sesión
   con Google, y pegar las reglas entregadas.
2. Enviar la configuración web del proyecto (datos públicos, no secretos).
3. Publicar la app (según el método elegido abajo).

## Decidido después

- Administrador inicial: el Gmail con el que el dueño usa Claude.
- Publicación: **GitHub Pages**, en un repositorio público del dueño. El código queda público
  (normal en GitHub Pages gratis); los datos no, porque viven en Firestore tras las reglas, y la
  configuración web de Firebase no es secreta. Las actualizaciones las publica Claude Code en ese
  repositorio.

## Decisiones de quien diseña (revisables)

- Los dados de baja conservan su código y pueden ver su historial.
- El estudiante ve el motivo anotado en sus faltas.
- Los profesores siguen viendo quién editó cada lista.

## Queda a criterio de quien construye

- Detalles visuales de la pantalla de inicio y de la vista del estudiante, dentro del estilo actual.
- Textos de ayuda y mensajes de error.
- Estructura de archivos.
