/* Vimocol · Sistema del equipo · ingreso y panel */
(async () => {
  'use strict';
  const { sb, esc } = window.VM;
  const $ = id => document.getElementById(id);
  const qs = new URLSearchParams(location.search);
  // Solo se vuelve a rutas internas (evita redirecciones a otros sitios)
  const volver = (() => { const v = qs.get('volver'); return v && /^\/(?!\/)[\w\-./?=&%]*$/.test(v) ? v : null; })();

  const msg = (id, tipo, html) => { $(id).innerHTML = html ? `<div class="aviso ${tipo}">${html}</div>` : ''; };
  const traducir = m => {
    const t = String(m || '');
    if (/invalid login credentials/i.test(t)) return 'Correo o contraseña incorrectos.';
    if (/email not confirmed/i.test(t)) return 'El usuario no está confirmado. Pídale al administrador que lo active.';
    if (/rate limit|too many/i.test(t)) return 'Demasiados intentos. Espere unos minutos y vuelva a intentar.';
    if (/should be different/i.test(t)) return 'La contraseña nueva debe ser distinta de la anterior.';
    if (/password should be at least|weak/i.test(t)) return 'La contraseña es muy débil: use al menos 8 caracteres, con letras y números.';
    if (/network|fetch/i.test(t)) return 'Sin conexión con el sistema. Revise el internet.';
    return t;
  };

  function mostrarAcceso(form) {
    document.body.classList.remove('cargando');
    $('vistaPanel').hidden = true; $('vistaAcceso').hidden = false;
    ['formIngreso', 'formRecuperar', 'formClave'].forEach(f => { $(f).hidden = f !== form; });
    const primero = $(form).querySelector('input'); if (primero) setTimeout(() => primero.focus(), 30);
  }

  // ---------- ingreso ----------
  if (qs.get('inactivo')) msg('msgIngreso', 'err', 'Su usuario está desactivado. Hable con el administrador.');
  $('formIngreso').addEventListener('submit', async e => {
    e.preventDefault();
    const b = $('btnIngresar'); b.disabled = true; b.textContent = 'Ingresando…'; msg('msgIngreso');
    const { data, error } = await sb.auth.signInWithPassword({ email: $('correo').value.trim(), password: $('clave').value });
    b.disabled = false; b.textContent = 'Ingresar';
    if (error) { msg('msgIngreso', 'err', esc(traducir(error.message))); $('clave').value = ''; return; }
    if (volver) { location.replace(volver); return; }
    iniciarPanel(data.session);
  });
  $('btnOlvide').addEventListener('click', () => { $('correoRec').value = $('correo').value; mostrarAcceso('formRecuperar'); });
  $('btnVolverIngreso').addEventListener('click', () => mostrarAcceso('formIngreso'));
  $('formRecuperar').addEventListener('submit', async e => {
    e.preventDefault();
    const b = $('btnRecuperar'); b.disabled = true;
    const { error } = await sb.auth.resetPasswordForEmail($('correoRec').value.trim(), { redirectTo: location.origin + '/' });
    b.disabled = false;
    // Mismo mensaje exista o no el correo (no se revela quién tiene cuenta)
    if (error && /rate|too many/i.test(error.message)) msg('msgRecuperar', 'err', esc(traducir(error.message)));
    else msg('msgRecuperar', 'ok', 'Si ese correo tiene cuenta, en unos minutos le llega el enlace. Revise también la carpeta de spam.');
  });

  // ---------- contraseña nueva (invitación, recuperación o cambio) ----------
  $('formClave').addEventListener('submit', async e => {
    e.preventDefault();
    const c1 = $('clave1').value, c2 = $('clave2').value;
    if (c1.length < 8) return msg('msgClave', 'err', 'Use al menos 8 caracteres.');
    if (c1 !== c2) return msg('msgClave', 'err', 'Las dos contraseñas no coinciden.');
    const b = $('btnClave'); b.disabled = true;
    const { error } = await sb.auth.updateUser({ password: c1 });
    b.disabled = false;
    if (error) return msg('msgClave', 'err', esc(traducir(error.message)));
    $('clave1').value = $('clave2').value = '';
    history.replaceState(null, '', '/');
    const { data: { session } } = await sb.auth.getSession();
    iniciarPanel(session, 'Contraseña guardada.');
  });
  $('btnCancelarClave').addEventListener('click', async () => { const { data: { session } } = await sb.auth.getSession(); iniciarPanel(session); });
  $('btnCambiarClave').addEventListener('click', () => { $('btnCancelarClave').hidden = false; msg('msgClave'); mostrarAcceso('formClave'); });

  sb.auth.onAuthStateChange(ev => { if (ev === 'PASSWORD_RECOVERY') mostrarAcceso('formClave'); });

  // ---------- panel ----------
  async function iniciarPanel(session, aviso) {
    if (!session) return mostrarAcceso('formIngreso');
    let perfil;
    try { perfil = await window.VM.perfilDe(session.user.id); }
    catch (e) { mostrarAcceso('formIngreso'); return msg('msgIngreso', 'err', esc(traducir(e.message))); }
    if (!perfil || !perfil.activo) { await sb.auth.signOut(); mostrarAcceso('formIngreso'); return msg('msgIngreso', 'err', 'Su usuario está desactivado. Hable con el administrador.'); }
    $('vistaAcceso').hidden = true; $('vistaPanel').hidden = false;
    document.body.classList.remove('cargando');
    // barra superior
    $('usuario').innerHTML = `<span class="quien"><b>${esc(perfil.nombre || perfil.correo)}</b><small>${perfil.rol === 'admin' ? 'Administrador' : 'Equipo'}</small></span><button class="btn chico" id="btnSalir" type="button">Salir</button>`;
    $('btnSalir').addEventListener('click', window.VM.salir);
    const nombre = (perfil.nombre || '').split(' ')[0];
    $('saludo').textContent = nombre ? `Hola, ${nombre.charAt(0).toUpperCase() + nombre.slice(1)}` : 'Hola';
    if (perfil.rol === 'admin') { $('cardConfig').hidden = false; $('cardPagina').hidden = false; $('descInventario').textContent = 'Perfilería, vidrios y accesorios: precios de venta, costos, márgenes e historial de cambios.'; cargarEquipo(perfil); }
    if (aviso) { const d = document.createElement('div'); d.className = 'aviso ok'; d.textContent = aviso; document.querySelector('.intro').appendChild(d); setTimeout(() => d.remove(), 5000); }
  }

  async function cargarEquipo(yo) {
    $('secEquipo').hidden = false;
    const { data, error } = await sb.from('perfiles').select('id, nombre, correo, rol, activo').order('creado');
    if (error) return msg('msgEquipo', 'err', esc(error.message));
    $('filasEquipo').innerHTML = data.map(p => {
      const soyYo = p.id === yo.id;
      return `<tr data-id="${p.id}">
        <td><b>${esc(p.nombre || '—')}</b>${soyYo ? ' <span class="tag gris">usted</span>' : ''}</td>
        <td class="correo">${esc(p.correo || '')}</td>
        <td><select data-k="rol" ${soyYo ? 'disabled title="No puede cambiar su propio rol"' : ''} aria-label="Rol de ${esc(p.nombre)}">
          <option value="equipo" ${p.rol === 'equipo' ? 'selected' : ''}>Equipo</option>
          <option value="admin" ${p.rol === 'admin' ? 'selected' : ''}>Administrador</option></select></td>
        <td><label class="sw"><input type="checkbox" data-k="activo" ${p.activo ? 'checked' : ''} ${soyYo ? 'disabled' : ''} aria-label="Activo"><span>${p.activo ? 'Sí' : 'No'}</span></label></td>
      </tr>`;
    }).join('');
  }
  $('filasEquipo').addEventListener('change', async e => {
    const el = e.target, tr = el.closest('tr'); if (!tr) return;
    const cambio = el.dataset.k === 'rol' ? { rol: el.value } : { activo: el.checked };
    el.disabled = true;
    const { error } = await sb.from('perfiles').update(cambio).eq('id', tr.dataset.id);
    el.disabled = false;
    if (error) msg('msgEquipo', 'err', esc(error.message.replace(/^.*?:\s*/, '')));
    else msg('msgEquipo', 'ok', 'Cambio guardado.');
    const { data: { session } } = await sb.auth.getSession();
    cargarEquipo(await window.VM.perfilDe(session.user.id));
  });

  // ---------- arranque ----------
  const { data: { session } } = await sb.auth.getSession();
  if (window.VM.tipoEnlace === 'invite' || window.VM.tipoEnlace === 'recovery') {
    if (session) return mostrarAcceso('formClave');
  }
  if (!session) return mostrarAcceso('formIngreso');
  if (volver) return location.replace(volver);
  iniciarPanel(session);
})();
