// Pestaña Bloques (solo administradores): nombre, logo y color de cada bloque, su guía y sub guía,
// mover bailarines entre bloques, crear y eliminar bloques, y la lista de administradores.
import { PALETA } from '../bloques.js';
import { $, esc, toast, logoBloque } from './comun.js';
import { achicarLogo } from './logos.js';

const CORREO_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function iniciarBloquesAdmin({ datos, yo, obtenerEstado, alCambiar }) {
  const E = () => obtenerEstado();
  const S = { edit: null, armado: '' };
  let armadoT;

  const perfilDe = (bloque, rol) => E().profesores.find((p) => p.bloque === bloque && p.rol === rol) || null;
  const bailarinesDe = (bloque) => Object.entries(E().dancers)
    .filter(([, x]) => x.bloque === bloque)
    .map(([id, x]) => ({ id, ...x }))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const conexion = (que) => { if (navigator.onLine) return true; toast('Necesitas conexión para ' + que + '.'); return false; };
  function armar(clave, redibujar) {
    if (S.armado === clave) { clearTimeout(armadoT); S.armado = ''; return true; }
    S.armado = clave; redibujar(); clearTimeout(armadoT);
    armadoT = setTimeout(() => { if (S.armado === clave) { S.armado = ''; redibujar(); } }, 4000);
    return false;
  }

  function dibujar() {
    const bloques = E().bloques, admins = E().profesores.filter((p) => p.rol === 'admin');
    let h = '<p class="small muted" style="margin:0">El logo, el nombre y el color aparecen al pasar lista, en el panel y en la app de cada bailarín.</p>';
    h += bloques.map((b) => {
      const n = bailarinesDe(b.id).length, g = perfilDe(b.id, 'guia'), sg = perfilDe(b.id, 'subguia');
      return '<div class="bc" style="--c:' + esc(b.color) + '">' + logoBloque(b, 'l') + '<div class="tx"><b>' + esc(b.nombre) + '</b>' +
        '<small>' + n + (n === 1 ? ' bailarín' : ' bailarines') + '</small>' +
        '<small>Guía: ' + esc(g ? g.nombre || g.correo : '—') + ' · Sub guía: ' + esc(sg ? sg.nombre || sg.correo : '—') + '</small></div>' +
        '<button class="btn sm" type="button" data-eb="' + esc(b.id) + '">Editar</button></div>';
    }).join('');
    h += '<button class="btn block" type="button" data-act="bNuevo" style="margin-top:12px">+ Nuevo bloque</button>';
    h += '<h2 class="sec">Administradores</h2><div class="card stack"><p class="small muted">Pueden hacer todo, igual que tú. Entran con su cuenta de Google.</p><ul class="rlist">';
    if (!admins.some((p) => p.correo === yo.correo)) h += '<li class="rrow"><div class="nm"><b>Tú</b><span>' + esc(yo.correo) + '</span></div></li>';
    h += admins.map((p) => {
      const armado = S.armado === 'admin:' + p.correo, propio = p.correo === yo.correo;
      return '<li class="rrow"><div class="nm"><b>' + esc(p.nombre || p.correo) + (propio ? ' (tú)' : '') + '</b><span>' + esc(p.correo) + '</span></div>' +
        (propio ? '' : '<div class="act"><button class="btn sm ' + (armado ? 'armed' : 'quiet') + '" type="button" data-quitaradmin="' + esc(p.correo) + '">' + (armado ? 'Toca otra vez' : 'Quitar') + '</button></div>') + '</li>';
    }).join('');
    h += '</ul><form id="adminForm" class="stack" autocomplete="off"><input type="email" id="adminCorreo" placeholder="correo@gmail.com" aria-label="Correo del administrador" required>' +
      '<input type="text" id="adminNombre" placeholder="Nombre (opcional)" aria-label="Nombre del administrador"><button class="btn block" type="submit">Agregar administrador</button></form></div>';
    $('#v-bloques').innerHTML = h;
  }

  function abrir(id) {
    const b = id ? E().bloques.find((x) => x.id === id) : null;
    const g = id ? perfilDe(id, 'guia') : null, sg = id ? perfilDe(id, 'subguia') : null;
    S.edit = {
      id: b ? b.id : '', nombre: b ? b.nombre : '', color: b ? b.color : PALETA[E().bloques.length % PALETA.length], logo: b ? b.logo : '',
      guia: { correo: g ? g.correo : '', nombre: g ? g.nombre : '' }, sub: { correo: sg ? sg.correo : '', nombre: sg ? sg.nombre : '' },
      guiaAntes: g ? g.correo : '', subAntes: sg ? sg.correo : '', guardando: false
    };
    S.armado = '';
    dibujarHoja();
  }
  function cerrar() { S.edit = null; S.armado = ''; dibujarHoja(); }

  function dibujarHoja() {
    const box = $('#hojaBloque'), X = S.edit;
    if (!X) { box.hidden = true; box.innerHTML = ''; return; }
    const vista = { nombre: X.nombre || 'Nuevo', color: X.color, logo: X.logo };
    const otros = E().bloques.filter((b) => b.id !== X.id);
    const gente = X.id ? bailarinesDe(X.id) : [];
    const miembros = X.id
      ? '<h2 class="sec">Bailarines del bloque · ' + gente.length + '</h2>' + (gente.length
        ? '<ul class="rlist">' + gente.map((d) => '<li class="rrow mv"><span>' + esc(d.name) + (d.activo ? '' : ' <span class="muted small">(de baja)</span>') + '</span>' +
          '<select data-mv="' + esc(d.id) + '" aria-label="Mover a ' + esc(d.name) + ' a otro bloque"><option value="">Mover a…</option>' +
          otros.map((b) => '<option value="' + esc(b.id) + '">' + esc(b.nombre) + '</option>').join('') + '</select></li>').join('') + '</ul>'
        : '<p class="small muted">Este bloque no tiene bailarines.</p>')
      : '';
    const armado = S.armado === 'eliminar:' + X.id;
    const eliminar = X.id && !gente.length
      ? '<button class="btn block ' + (armado ? 'armed' : 'danger') + '" type="button" data-act="bEliminar" style="margin-top:10px">' + (armado ? 'Toca otra vez para eliminar el bloque' : 'Eliminar bloque') + '</button>'
      : (X.id ? '<p class="small muted" style="margin-top:10px">Para eliminar este bloque, primero mueve a sus bailarines a otro.</p>' : '');
    const persona = (pre, titulo, v) => '<div class="fld"><span class="lbl">' + titulo + '</span>' +
      '<input type="email" id="' + pre + 'Correo" value="' + esc(v.correo) + '" placeholder="correo@gmail.com" aria-label="Correo de ' + titulo.toLowerCase() + '">' +
      '<input type="text" id="' + pre + 'Nombre" value="' + esc(v.nombre) + '" placeholder="Nombre" aria-label="Nombre de ' + titulo.toLowerCase() + '"></div>';
    box.innerHTML = '<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="hojaBloqueT"><div class="sheet-head"><h2 id="hojaBloqueT">' + (X.id ? 'Editar bloque' : 'Nuevo bloque') + '</h2>' +
      '<button class="btn sm" type="button" data-act="bCerrar">Cerrar</button></div><div class="stack" style="margin-top:14px">' +
      '<div class="logorow">' + logoBloque(vista, 'xl') + '<div class="stack"><label class="btn sm" for="logoIn">Subir logo</label><input type="file" id="logoIn" accept="image/*" hidden>' +
      (X.logo ? '<button class="btn quiet sm" type="button" data-act="bQuitarLogo">Quitar logo</button>' : '') + '<span class="small muted">Una imagen desde tu teléfono o computador.</span></div></div>' +
      '<label class="fld"><span class="lbl">Nombre</span><input type="text" id="bNombre" maxlength="40" value="' + esc(X.nombre) + '"></label>' +
      '<div class="fld"><span class="lbl">Color</span><div class="sw8">' + PALETA.map((c) => '<button type="button" data-col="' + c + '" style="--c:' + c + '" aria-pressed="' + (X.color === c) + '" aria-label="Color ' + c + '"></button>').join('') + '</div></div>' +
      persona('bGuia', 'Guía', X.guia) + persona('bSub', 'Sub guía', X.sub) +
      '<p class="small muted" style="margin-top:-4px">Entran con esa cuenta de Google y solo ven este bloque.</p>' +
      '<button class="btn primary block" type="button" data-act="bGuardar"' + (X.guardando ? ' disabled' : '') + '>' + (X.guardando ? 'Guardando…' : 'Guardar') + '</button>' +
      miembros + eliminar + '</div></div>';
    box.hidden = false;
  }

  async function guardar() {
    const X = S.edit;
    if (!X || X.guardando) return;
    const nombre = X.nombre.replace(/\s+/g, ' ').trim();
    if (!nombre) { toast('Escribe el nombre del bloque.'); return; }
    const guia = X.guia.correo.trim().toLowerCase(), sub = X.sub.correo.trim().toLowerCase();
    for (const c of [guia, sub]) if (c && !CORREO_RE.test(c)) { toast('Revisa el correo: ' + c); return; }
    if (guia && guia === sub) { toast('El guía y el sub guía deben ser personas distintas.'); return; }
    // Cada cuenta tiene un solo papel: no se convierte sin aviso a un administrador en guía,
    // ni se saca al guía de otro bloque.
    for (const [c, papel] of [[guia, 'guía'], [sub, 'sub guía']]) {
      if (!c) continue;
      if (c === yo.correo) { toast('Tu cuenta ya es de administrador: ves y marcas todos los bloques.'); return; }
      const p = E().profesores.find((x) => x.correo === c);
      if (p && p.rol === 'admin') { toast('Esa cuenta ya es de administrador y ve todos los bloques. Para dejarla solo como ' + papel + ', primero quítala de Administradores.'); return; }
      const otro = p && p.bloque !== X.id ? E().bloques.find((b) => b.id === p.bloque) : null;
      if (otro) { toast('Esa cuenta ya es ' + (p.rol === 'subguia' ? 'sub guía' : 'guía') + ' de ' + otro.nombre + '. Para cambiarla de bloque, primero borra el correo en la hoja de ' + otro.nombre + '.'); return; }
    }
    if (!conexion('guardar el bloque')) return;
    X.guardando = true; dibujarHoja();
    try {
      let id = X.id;
      if (id) await datos.editarBloque(id, { nombre, color: X.color, logo: X.logo });
      else id = await datos.crearBloque({ nombre, color: X.color, logo: X.logo });
      for (const [rol, nuevo, antes, nom] of [['guia', guia, X.guiaAntes, X.guia.nombre], ['subguia', sub, X.subAntes, X.sub.nombre]]) {
        if (antes && antes !== nuevo && antes !== guia && antes !== sub) await datos.quitarProfesor(antes);
        if (nuevo) await datos.guardarProfesor(nuevo, { nombre: nom, rol, bloque: id }, yo.correo);
      }
      const nuevoBloque = !X.id;
      S.edit = null; dibujarHoja(); alCambiar();
      toast(nuevoBloque ? 'Bloque creado.' : 'Bloque guardado.');
    } catch (e) {
      X.guardando = false; dibujarHoja();
      toast('No se pudo guardar el bloque. Revisa la conexión.');
    }
  }

  async function eliminar() {
    const X = S.edit;
    if (!armar('eliminar:' + X.id, dibujarHoja)) return;
    if (!conexion('eliminar el bloque')) return;
    try {
      await datos.eliminarBloque(X.id);
      S.edit = null; dibujarHoja(); alCambiar();
      toast('Bloque eliminado.');
    } catch (e) {
      toast(e && e.message === 'tiene-bailarines' ? 'Primero mueve a sus bailarines a otro bloque.' : 'No se pudo eliminar el bloque. Revisa la conexión.');
      dibujarHoja();
    }
  }

  document.addEventListener('click', (e) => {
    if ($('#app-profesor').hidden) return;
    const t = e.target;
    if (t.id === 'hojaBloque') { cerrar(); return; }
    const eb = t.closest('[data-eb]'); if (eb) { abrir(eb.dataset.eb); return; }
    const col = t.closest('[data-col]'); if (col && S.edit) { S.edit.color = col.dataset.col; dibujarHoja(); return; }
    const qa = t.closest('[data-quitaradmin]');
    if (qa) {
      const c = qa.dataset.quitaradmin;
      if (!armar('admin:' + c, dibujar)) return;
      if (!conexion('quitar un administrador')) return;
      datos.quitarProfesor(c).then(() => toast('Administrador quitado.'), () => toast('No se pudo quitar. Revisa la conexión.'));
      return;
    }
    const a = t.closest('[data-act]');
    if (!a) return;
    const q = a.dataset.act;
    if (q === 'bNuevo') abrir('');
    else if (q === 'bCerrar') cerrar();
    else if (q === 'bGuardar') guardar();
    else if (q === 'bEliminar') eliminar();
    else if (q === 'bQuitarLogo' && S.edit) { S.edit.logo = ''; dibujarHoja(); }
  });
  document.addEventListener('input', (e) => {
    const X = S.edit, id = e.target.id;
    if (!X) return;
    if (id === 'bNombre') X.nombre = e.target.value;
    else if (id === 'bGuiaCorreo') X.guia.correo = e.target.value;
    else if (id === 'bGuiaNombre') X.guia.nombre = e.target.value;
    else if (id === 'bSubCorreo') X.sub.correo = e.target.value;
    else if (id === 'bSubNombre') X.sub.nombre = e.target.value;
  });
  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.id === 'logoIn' && t.files && t.files[0] && S.edit) {
      achicarLogo(t.files[0]).then((d) => { if (S.edit) { S.edit.logo = d; dibujarHoja(); } },
        (err) => toast(err && err.message === 'muy-grande' ? 'Esa imagen es demasiado pesada. Prueba con otra.' : 'Ese archivo no es una imagen.'));
      return;
    }
    if (t.dataset && t.dataset.mv && t.value) {
      if (!conexion('mover a un bailarín')) { t.value = ''; return; }
      const destino = E().bloques.find((b) => b.id === t.value), nombre = (E().dancers[t.dataset.mv] || {}).name || 'El bailarín';
      datos.editarBailarin(t.dataset.mv, { bloque: t.value })
        .then(() => { toast(nombre + ' ahora es de ' + (destino ? destino.nombre : 'otro bloque') + '.'); dibujarHoja(); alCambiar(); },
          () => toast('No se pudo mover. Revisa la conexión.'));
    }
  });
  document.addEventListener('submit', (e) => {
    if (e.target.id !== 'adminForm') return;
    e.preventDefault();
    const c = $('#adminCorreo').value.trim().toLowerCase(), n = $('#adminNombre').value.trim();
    if (!CORREO_RE.test(c)) { toast('Escribe un correo válido.'); return; }
    if (!conexion('agregar un administrador')) return;
    datos.guardarProfesor(c, { nombre: n, rol: 'admin' }, yo.correo)
      .then(() => toast('Administrador agregado. Ya puede entrar con su cuenta de Google.'), () => toast('No se pudo agregar. Revisa la conexión.'));
    $('#adminCorreo').value = ''; $('#adminNombre').value = '';
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && S.edit) cerrar(); });

  return { dibujar, abierta: () => !!S.edit };
}
