/* Vimocol · Sistema del equipo · sesión y utilidades comunes
 * Cada página llama a VM.requerir() antes de mostrar nada: sin sesión válida y perfil activo, no hay acceso.
 */
(function () {
  'use strict';
  // El enlace de invitación o de recuperar contraseña trae "type=..." en la URL; se lee antes de que Supabase la limpie
  const params = new URLSearchParams(location.hash.slice(1));
  const tipoEnlace = params.get('type') || new URLSearchParams(location.search).get('type');

  const sb = window.supabase.createClient(window.VM_CONFIG.url, window.VM_CONFIG.key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const cop = n => (n == null || n === '' || !isFinite(+n)) ? '—' : '$' + Math.round(+n).toLocaleString('es-CO');
  const nunca = () => new Promise(() => {});

  async function perfilDe(userId) {
    const { data, error } = await sb.from('perfiles').select('id, nombre, correo, rol, activo').eq('id', userId).maybeSingle();
    if (error) throw error;
    return data;
  }

  function falla(e) {
    document.body.classList.remove('cargando');
    const m = document.querySelector('main') || document.body;
    m.innerHTML = `<div class="aviso err" style="margin:40px auto;max-width:620px">No se pudo conectar con el sistema. Revise el internet e intente de nuevo.<br><small>${esc(e && e.message || e)}</small></div>`;
  }

  function barra(perfil) {
    const el = document.getElementById('usuario');
    if (!el) return;
    el.innerHTML = `<span class="quien"><b>${esc(perfil.nombre || perfil.correo)}</b><small>${perfil.rol === 'admin' ? 'Administrador' : 'Equipo'}${perfil.sinConexion ? ' · sin conexión' : ''}</small></span>
      <button class="btn chico" id="btnSalir" type="button">Salir</button>`;
    document.getElementById('btnSalir').addEventListener('click', salir);
  }

  async function salir() {
    // Borra lo guardado en este teléfono, salvo cambios de proyectos que aún no se suben
    try {
      for (const k of Object.keys(localStorage)) {
        if (/^vm_(perfil_|cat)/.test(k)) localStorage.removeItem(k);
        else if (/^vm_proy_/.test(k)) { const c = JSON.parse(localStorage.getItem(k) || '{}'); if (!c.pendiente) localStorage.removeItem(k); }
      }
    } catch (_) {}
    try { await sb.auth.signOut(); } catch (_) {}
    location.replace('/');
  }

  // Exige sesión iniciada y perfil activo. Con {admin:true}, además rol de administrador.
  async function requerir(opc = {}) {
    let session;
    try { ({ data: { session } } = await sb.auth.getSession()); } catch (e) { falla(e); return nunca(); }
    if (!session) {
      location.replace('/?volver=' + encodeURIComponent(location.pathname + location.search));
      return nunca();
    }
    let perfil;
    const llave = 'vm_perfil_' + session.user.id;
    try {
      perfil = await perfilDe(session.user.id);
      try { if (perfil) localStorage.setItem(llave, JSON.stringify(perfil)); else localStorage.removeItem(llave); } catch (_) {}
    } catch (e) {
      // Sin señal: se usa el último perfil conocido para poder seguir tomando medidas.
      // Es solo para mostrar la pantalla; la base de datos vuelve a revisar permisos al sincronizar.
      try { perfil = JSON.parse(localStorage.getItem(llave)); } catch (_) {}
      if (!perfil || opc.sinConexion !== true) { falla(e); return nunca(); }
      perfil.sinConexion = true;
    }
    if (!perfil || !perfil.activo) {
      await sb.auth.signOut();
      location.replace('/?inactivo=1');
      return nunca();
    }
    if (opc.admin && perfil.rol !== 'admin') { location.replace('/'); return nunca(); }
    barra(perfil);
    document.body.classList.remove('cargando');
    // Si la sesión se cierra en otra pestaña, esta también sale
    sb.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT') location.replace('/'); });
    return { sb, session, perfil, esAdmin: perfil.rol === 'admin' };
  }

  // Copia de páginas para trabajar sin señal (solo archivos del sitio; nunca datos de Supabase)
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('/sw.js').catch(() => {});

  window.VM = { sb, requerir, salir, esc, cop, perfilDe, tipoEnlace };
})();
