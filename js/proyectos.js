/* Vimocol · Lista de proyectos */
(async () => {
  'use strict';
  const { sb, perfil, esAdmin } = await window.VM.requerir({ sinConexion: true });
  const { esc, cop } = window.VM;
  const $ = id => document.getElementById(id);
  const ESTADOS = { medidas: 'Tomando medidas', cotizado: 'Cotizado', aprobado: 'Aprobado', en_obra: 'En obra', terminado: 'Terminado', perdido: 'No se hizo' };
  $('fEstado').innerHTML += Object.entries(ESTADOS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');

  let lista = [], nombres = new Map();
  const msg = (t, h) => { $('msg').innerHTML = h ? `<div class="aviso ${t}">${h}</div>` : ''; };
  const fecha = s => new Date(s).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' });
  const sinTildes = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

  // Proyectos con cambios guardados solo en este teléfono
  function pendientes() {
    const p = new Set();
    try { for (const k of Object.keys(localStorage)) if (k.startsWith('vm_proy_')) { const c = JSON.parse(localStorage.getItem(k)); if (c && c.pendiente) p.add(k.slice(8)); } } catch (_) {}
    return p;
  }

  async function cargar() {
    const [r, rp] = await Promise.all([
      sb.from('proyectos').select('id,nombre,cliente,direccion,estado,vanos,total,actualizado,creado_por').order('actualizado', { ascending: false }),
      sb.from('perfiles').select('id,nombre'),
    ]);
    nombres = new Map((rp.data || []).map(x => [x.id, x.nombre]));
    if (r.error) {
      // sin señal: muestra lo que haya en el teléfono
      lista = [];
      try { for (const k of Object.keys(localStorage)) if (k.startsWith('vm_proy_')) { const c = JSON.parse(localStorage.getItem(k)); if (c && c.p) lista.push({ ...c.p, local: true }); } } catch (_) {}
      msg('info', 'Sin conexión. Se muestran solo los proyectos abiertos antes en este teléfono.');
    } else lista = r.data;
    pintar();
  }

  function pintar() {
    const q = sinTildes($('busca').value).split(/\s+/).filter(Boolean), e = $('fEstado').value, pend = pendientes();
    const f = lista.filter(p => (!e || p.estado === e) && q.every(t => sinTildes(`${p.nombre} ${p.cliente} ${p.direccion}`).includes(t)));
    if (!lista.length) {
      $('lista').innerHTML = `<div class="vacio-proy"><h3>Todavía no hay proyectos</h3><p>Cree el primero con <b>+ Nuevo proyecto</b>, o abra uno de ejemplo para ver cómo funciona.</p><button class="btn" type="button" id="btnEjemplo">Crear proyecto de ejemplo</button></div>`;
      $('btnEjemplo').addEventListener('click', ejemplo);
    } else if (!f.length) $('lista').innerHTML = `<div class="vacio-proy">No hay proyectos con esa búsqueda.</div>`;
    else $('lista').innerHTML = f.map(p => `<a class="proy" href="/proyecto?id=${encodeURIComponent(p.id)}">
      <div class="proy-t"><b>${esc(p.nombre)}</b><span class="tag est-${esc(p.estado)}">${esc(ESTADOS[p.estado] || p.estado)}</span></div>
      <div class="proy-m">${esc(p.cliente || 'Sin cliente')}${p.direccion ? ' · ' + esc(p.direccion) : ''}</div>
      <div class="proy-d"><span>${p.vanos || 0} vano${p.vanos === 1 ? '' : 's'}</span><span>${p.total ? cop(p.total) : '—'}</span><span>${fecha(p.actualizado)}${nombres.get(p.creado_por) ? ' · ' + esc(nombres.get(p.creado_por)) : ''}</span>${pend.has(p.id) ? '<span class="tag amb">Sin subir</span>' : ''}</div>
    </a>`).join('');
    $('pie').textContent = lista.length ? `${f.length} de ${lista.length} proyectos.` : '';
  }

  // ---- nuevo ----
  const abrir = () => { $('fNuevo').reset(); $('msgNuevo').innerHTML = ''; $('mNuevo').classList.add('on'); setTimeout(() => $('nNombre').focus(), 50); };
  const cerrar = () => $('mNuevo').classList.remove('on');
  $('btnNuevo').addEventListener('click', abrir);
  $('mNuevo').addEventListener('click', e => { if (e.target.id === 'mNuevo' || e.target.matches('[data-cerrar]')) cerrar(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') cerrar(); });

  async function crear(fila) {
    const r = await sb.from('proyectos').insert(fila).select('id').single();
    if (r.error) throw r.error;
    location.href = '/proyecto?id=' + encodeURIComponent(r.data.id);
  }
  $('fNuevo').addEventListener('submit', async e => {
    e.preventDefault();
    const b = $('btnCrear'); b.disabled = true;
    const zona = { id: uid(), nombre: 'General' };
    try {
      await crear({ nombre: $('nNombre').value.trim(), cliente: $('nCliente').value.trim() || null, telefono: $('nTel').value.trim() || null, direccion: $('nDir').value.trim() || null, datos: { zonas: [zona], vanos: [], cot: {} } });
    } catch (err) {
      $('msgNuevo').innerHTML = `<div class="aviso err">No se pudo crear el proyecto${navigator.onLine ? '' : ' (no hay señal)'}: ${esc(err.message)}</div>`;
      b.disabled = false;
    }
  });

  const uid = () => Math.random().toString(36).slice(2, 9);
  async function ejemplo() {
    const z1 = uid(), z2 = uid();
    const V = (codigo, zona, ubic, tip, color, vidrio, A, H, N, cant, paneles) => ({ id: uid(), codigo, zona, ubic, tip, color, vidrio, A, H, anchos: [A], altos: [H], N, paneles, cant, inst: true, notas: '' });
    try {
      await crear({
        nombre: 'Casa Barzal (ejemplo)', cliente: 'Cliente de ejemplo', direccion: 'Barzal, Villavicencio', datos: {
          zonas: [{ id: z1, nombre: 'Piso 1' }, { id: z2, nombre: 'Piso 2' }],
          vanos: [V('V-01', z1, 'Sala, frente a la calle', 'VC-744', 'NE', 'VID-CRU-007-XX', 1500, 1200, 2, 2, ['C', 'C']),
            V('V-02', z1, 'Cocina', 'VP-PRY', 'BM', 'VID-CRU-007-XX', 600, 800, 1, 1),
            V('V-03', z1, 'Puerta patio', 'PC-MON', 'NE', 'VID-TEM-08-XX', 2400, 2200, 2, 1),
            V('V-04', z2, 'Baño principal', 'DB-TEM', 'XX', 'VID-TEM-08-XX', 1200, 1900, 2, 1),
            V('V-05', z2, 'Alcoba principal', 'VC-8025', 'MD', 'VID-CRU-007-XX', 2000, 1400, 3, 1),
            V('V-06', z2, 'Estudio', 'VF-FIJ', 'BM', 'VID-CRU-015-XX', 900, 1500, 1, 1)],
          cot: {},
        },
      });
    } catch (err) { msg('err', 'No se pudo crear el ejemplo: ' + esc(err.message)); }
  }

  $('busca').addEventListener('input', pintar);
  $('fEstado').addEventListener('change', pintar);
  await cargar();
})();
