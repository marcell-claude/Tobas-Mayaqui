// Arranque: conecta Firebase y decide qué pantalla mostrar.
import { initializeApp } from 'firebase/app';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, connectFirestoreEmulator,
  getDocs, query, collection, limit
} from 'firebase/firestore';
import {
  getAuth, connectAuthEmulator, GoogleAuthProvider, signInWithPopup, signInWithCredential, signInWithRedirect, signOut, onAuthStateChanged
} from 'firebase/auth';
import { firebaseConfig } from './config.js';
import { crearDatos, leerEstudiante, perfilProfesor } from './datos.js';
import { normalizarCodigo } from './codigos.js';
import { iniciarProfesor } from './ui/profesor.js';
import { htmlEstudiante } from './ui/estudiante.js';
import { $, esc, mostrar, guardado, iniciarToast } from './ui/comun.js';

const K_ROL = 'tm-rol', K_COD = 'tm-codigo', K_YO = 'tm-yo';
const params = new URLSearchParams(location.search);
const EMU = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) || params.has('emu');

iniciarToast();

if ('serviceWorker' in navigator && !params.has('nosw')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

function aviso(titulo, texto, boton) {
  $('#pantalla-aviso').innerHTML = '<div class="card empty aviso"><img src="logo.jpg" alt="" width="64" height="64" style="border-radius:14px"><h2>' + esc(titulo) + '</h2><p>' + texto + '</p>' +
    (boton ? '<button class="btn primary" type="button" id="avisoBtn">' + esc(boton.txt) + '</button>' : '') + '</div>';
  if (boton) $('#avisoBtn').onclick = boton.fn;
  mostrar('pantalla-aviso');
}

const config = EMU ? { apiKey: 'demo-key', authDomain: 'localhost', projectId: 'demo-tobas', appId: 'demo' } : firebaseConfig;

if (!config.apiKey) {
  aviso('Falta conectar la app', 'Esta copia de la app todavía no tiene configurada su base de datos de Firebase.');
} else {
  arrancar();
}

function arrancar() {
  const app = initializeApp(config);
  let db;
  try {
    db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
  } catch (e) {
    db = initializeFirestore(app, {});
  }
  const auth = getAuth(app);
  if (EMU) {
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    // Solo para pruebas locales con el emulador: entrar como profesor sin la ventana de Google.
    window.__entrarPrueba = (email) => {
      guardado.set(K_ROL, 'profesor');
      return signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: 'prueba-' + email, email, email_verified: true })));
    };
  }

  /* ---------- inicio ---------- */
  function errorEn(id, txt) { const el = $(id); el.textContent = txt || ''; el.hidden = !txt; }
  function verInicio() { mostrar('pantalla-inicio'); }

  $('#codigo').addEventListener('input', (e) => {
    const t = e.target, limpio = t.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    t.value = limpio.length > 4 ? limpio.slice(0, 4) + '-' + limpio.slice(4) : limpio;
    errorEn('#codigoErr', '');
  });
  $('#formCodigo').addEventListener('submit', async (e) => {
    e.preventDefault();
    const c = normalizarCodigo($('#codigo').value);
    if (!c) { errorEn('#codigoErr', 'El código tiene 8 letras y números, por ejemplo K7M2-QX9P.'); return; }
    const btn = $('#codigoBtn'); btn.disabled = true; btn.textContent = 'Buscando…';
    try { await entrarEstudiante(c, false); } finally { btn.disabled = false; btn.textContent = 'Ver mi asistencia'; }
  });
  $('#googleBtn').addEventListener('click', async () => {
    errorEn('#googleErr', '');
    guardado.set(K_ROL, 'profesor');
    const prov = new GoogleAuthProvider();
    prov.setCustomParameters({ prompt: 'select_account' });
    try {
      await signInWithPopup(auth, prov);
    } catch (e) {
      const code = e && e.code;
      console.warn('Inicio de sesión con Google falló:', code, e && e.message);
      if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
        try { await signInWithRedirect(auth, prov); return; } catch (e2) { /* sigue abajo */ }
      }
      guardado.del(K_ROL);
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        errorEn('#googleErr', navigator.onLine ? 'No se pudo entrar con Google. Inténtalo otra vez.' : 'Necesitas conexión para entrar la primera vez.');
      }
    }
  });

  let promptInstalar = null;
  function textoInstalar() {
    const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    const el = $('#instalarTxt');
    if (standalone) { el.innerHTML = ''; return; }
    if (promptInstalar) {
      el.innerHTML = '<button class="btn quiet" type="button" id="instalarBtn">Instalar la app en este teléfono</button>';
      $('#instalarBtn').onclick = async () => { promptInstalar.prompt(); await promptInstalar.userChoice.catch(() => {}); promptInstalar = null; textoInstalar(); };
    } else {
      el.textContent = /iphone|ipad|ipod/i.test(navigator.userAgent)
        ? 'Para instalarla: botón Compartir → "Agregar a inicio".'
        : 'Para instalarla: menú del navegador → "Instalar app" o "Agregar a la pantalla principal".';
    }
  }
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); promptInstalar = e; textoInstalar(); });
  textoInstalar();

  /* ---------- estudiante ---------- */
  let codigoActual = null;
  async function entrarEstudiante(c, guardadoAntes) {
    let f;
    try {
      f = await leerEstudiante(db, c);
    } catch (e) {
      if (guardadoAntes) {
        aviso('Sin conexión', 'No se pudo cargar tu asistencia. Revisa tu conexión e inténtalo otra vez.', { txt: 'Reintentar', fn: () => entrarEstudiante(c, true) });
      } else errorEn('#codigoErr', 'No se pudo revisar el código. Revisa tu conexión.');
      return;
    }
    if (!f) {
      guardado.del(K_COD);
      if (guardadoAntes) { verInicio(); errorEn('#codigoErr', 'Tu código ya no es válido. Pide uno nuevo a tu profesor.'); }
      else errorEn('#codigoErr', 'Código no encontrado. Revísalo con tu profesor.');
      return;
    }
    codigoActual = c;
    guardado.set(K_COD, c); guardado.set(K_ROL, 'estudiante');
    $('#pantalla-estudiante').innerHTML = htmlEstudiante(f);
    if ($('#pantalla-estudiante').hidden) mostrar('pantalla-estudiante');
  }
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-est="salir"]')) {
      codigoActual = null; guardado.del(K_COD); guardado.del(K_ROL);
      $('#codigo').value = ''; verInicio();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && codigoActual && !$('#pantalla-estudiante').hidden) entrarEstudiante(codigoActual, true);
  });

  /* ---------- profesor ---------- */
  let profesorIniciado = false;
  // Quién es: un perfil en /profesores (administrador, guía o sub guía) o el dueño, que no
  // necesita perfil y es el único que puede listar los bloques sin tenerlo. Sin conexión se usa
  // lo último que se supo de este correo en este teléfono.
  function yoGuardado(correo) {
    try { const y = JSON.parse(guardado.get(K_YO) || 'null'); return y && y.correo === correo ? y : null; } catch (e) { return null; }
  }
  async function quienSoy(correo) {
    if (!navigator.onLine) { const y = yoGuardado(correo); if (y) return y; throw new Error('sin-conexion'); }
    try {
      const p = await perfilProfesor(db, correo);
      if (p && p.rol === 'admin') return { correo, rol: 'admin', bloque: '' };
      // Administrador es quien puede listar los perfiles: así el dueño sigue siéndolo aunque
      // tenga un perfil de guía. Si no puede, vale su perfil de guía o sub guía.
      try {
        await getDocs(query(collection(db, 'profesores'), limit(1)));
        return { correo, rol: 'admin', bloque: '' };
      } catch (e) {
        if (!(e && e.code === 'permission-denied')) throw e;
      }
      return p ? { correo, rol: p.rol, bloque: p.bloque } : null;
    } catch (e) {
      if (e && e.code === 'permission-denied') return null;
      const y = yoGuardado(correo);
      if (y) return y;
      throw e;
    }
  }
  async function noEntra(texto) {
    guardado.del(K_ROL); guardado.del(K_YO);
    await signOut(auth).catch(() => {});
    verInicio();
    errorEn('#googleErr', texto);
  }
  async function entrarProfesor(user) {
    const correo = String(user.email || '').toLowerCase();
    let yo;
    try {
      yo = await quienSoy(correo);
    } catch (e) {
      verInicio();
      errorEn('#googleErr', 'Necesitas conexión para entrar la primera vez.');
      return;
    }
    if (!yo) return noEntra('La cuenta ' + correo + ' no está autorizada como profesor. Pide a quien administra la app que agregue tu correo.');
    if (yo.rol !== 'admin' && !yo.bloque) return noEntra('Tu cuenta no tiene un bloque asignado. Pide a quien administra la app que te asigne uno.');
    if (profesorIniciado) return;
    profesorIniciado = true;
    guardado.set(K_ROL, 'profesor'); guardado.del(K_COD); guardado.set(K_YO, JSON.stringify(yo));
    mostrar('app-profesor');
    iniciarProfesor({
      datos: crearDatos(db, yo.rol === 'admin' ? { rol: 'admin' } : { rol: yo.rol, bloque: yo.bloque }), yo,
      salir: async () => {
        guardado.del(K_ROL); guardado.del(K_YO);
        await signOut(auth).catch(() => {});
        location.replace(location.pathname);
      }
    });
  }

  /* ---------- decidir pantalla ---------- */
  let primera = true;
  onAuthStateChanged(auth, (user) => {
    const rol = guardado.get(K_ROL);
    if (user && rol === 'profesor') { entrarProfesor(user); primera = false; return; }
    if (!primera) return;
    primera = false;
    const c = guardado.get(K_COD);
    if (c && rol === 'estudiante') entrarEstudiante(c, true);
    else verInicio();
  });
}
