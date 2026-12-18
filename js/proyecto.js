/* Vimocol · Proyecto. Tres momentos:
 *   Medir: todas las zonas en una pantalla; cada vano se anota en una hoja rápida (categoría, medidas con teclado propio,
 *          hojas F/C, iguales) o como forma irregular / silueta dibujada.
 *   Completar: sistema, color y vidrio, uno por uno o aplicando a varios vanos a la vez.
 *   Cotizar: cotización, PDF y despiece.
 * - Medidas en pantalla en centímetros; se guardan en milímetros (las fórmulas de descuento están en mm).
 * - Se guarda solo: primero en el teléfono, y luego en la nube. Sin señal, queda en el teléfono y sube al volver.
 * - Si otra persona guardó el mismo proyecto mientras tanto, se pregunta qué versión dejar (no se pisa en silencio).
 * - Los costos solo aparecen para administradores y nunca se guardan en el proyecto ni en la cotización.
 */
(async () => {
  'use strict';
  const { sb, perfil, esAdmin } = await window.VM.requerir({ sinConexion: true });
  const { esc, cop } = window.VM;
  const { cm, paneles, COLN, PAN_DEF, tipoVid, CATEGORIAS } = window.VMV;
  const $ = id => document.getElementById(id);
  const pid = new URLSearchParams(location.search).get('id');
  if (!pid) { location.replace('/proyectos'); return; }
  const LLAVE = 'vm_proy_' + pid;
  const uid = () => Math.random().toString(36).slice(2, 9);
  const clon = o => JSON.parse(JSON.stringify(o));
  const num = (n, d = 2) => (+n || 0).toLocaleString('es-CO', { minimumFractionDigits: d, maximumFractionDigits: d });
  const aMm = s => { const x = parseFloat(String(s ?? '').replace(',', '.')); return isFinite(x) && x > 0 ? Math.round(x * 10) : null; };
  const cmIn = mm => mm ? String(Math.round(mm) / 10).replace('.', ',') : '';
  const ESTADOS = { medidas: 'Tomando medidas', cotizado: 'Cotizado', aprobado: 'Aprobado', en_obra: 'En obra', terminado: 'Terminado', perdido: 'No se hizo' };
  const ESTCOT = { emitida: 'Emitida', enviada: 'Enviada al cliente', aprobada: 'Aprobada', rechazada: 'Rechazada', anulada: 'Anulada' };
  const fatal = h => { $('vista').innerHTML = `<div class="aviso err">${h}</div><a class="btn" href="/proyectos">← Volver a proyectos</a>`; $('tabs').hidden = true; $('btnDatos').hidden = true; };
  const msg = (t, h) => { $('msg').innerHTML = h ? `<div class="aviso ${t}">${h}</div>` : ''; };

  // ---------- catálogo y motor ----------
  let C;
  try { C = await window.VM.catalogo(sb, esAdmin); } catch (e) { fatal('No se pudo cargar el inventario. Revise la conexión e intente de nuevo.'); return; }
  if (!C.tipologias.length) { fatal('No hay tipologías activas. Un administrador debe crearlas en Configuración.'); return; }
  const M = window.VMV.crear({ items: C.items, tipologias: C.tipologias, params: C.params, conCostos: C.conCostos });
  const PR = C.params;

  // ---------- cargar proyecto ----------
  let P, base, ver = 0, pendiente = false, conflictoLocal = null;
  let local = null; try { local = JSON.parse(localStorage.getItem(LLAVE)); } catch (_) {}
  const r0 = await sb.from('proyectos').select('*').eq('id', pid).maybeSingle();
  if (r0.error) {
    if (local && local.p) { P = local.p; base = local.base; pendiente = !!local.pendiente; msg('info', 'Sin conexión: está trabajando con la copia de este teléfono. Se sube sola cuando vuelva la señal.'); }
    else { fatal('No se pudo abrir el proyecto y no hay copia en este teléfono. Revise la conexión.'); return; }
  } else if (!r0.data) {
    try { localStorage.removeItem(LLAVE); } catch (_) {}
    fatal('Este proyecto no existe o fue borrado.'); return;
  } else if (local && local.pendiente && local.base === r0.data.actualizado) {
    P = local.p; base = local.base; pendiente = true;            // cambios del teléfono sobre la última versión: se suben
  } else {
    P = r0.data; base = r0.data.actualizado;
    if (local && local.pendiente) conflictoLocal = local;         // el teléfono tenía cambios, pero la nube también cambió
  }
  normalizar(P);
  function normalizar(p) {
    p.datos = p.datos || {};
    if (!Array.isArray(p.datos.zonas) || !p.datos.zonas.length) p.datos.zonas = [{ id: uid(), nombre: 'General' }];
    if (!Array.isArray(p.datos.vanos)) p.datos.vanos = [];
    if (!p.datos.cot || typeof p.datos.cot !== 'object') p.datos.cot = {};
    p.estado = p.estado || 'medidas';
  }
  const D = () => P.datos;

  // ---------- guardado ----------
  let timer = null, subiendo = false;
  function setSync(c, t) { const s = $('sync'); s.className = 'estado-sync ' + c; s.textContent = t; }
  function guardarLocal() { try { localStorage.setItem(LLAVE, JSON.stringify({ p: P, base, pendiente, t: Date.now() })); } catch (_) {} }
  function cambio(rapido) {
    ver++; pendiente = true; guardarLocal();
    setSync('pend', navigator.onLine ? 'Guardando…' : 'Sin señal · guardado en el teléfono');
    clearTimeout(timer); timer = setTimeout(subir, rapido ? 50 : 1200);
    cabecera();
  }
  async function subir(forzar) {
    clearTimeout(timer);
    if (!pendiente || subiendo) return;
    if (!navigator.onLine) { setSync('pend', 'Sin señal · guardado en el teléfono'); return; }
    subiendo = true;
    const v0 = ver, t = totalProyecto();
    const fila = { nombre: P.nombre, cliente: P.cliente || null, telefono: P.telefono || null, direccion: P.direccion || null, estado: P.estado, datos: P.datos, vanos: D().vanos.reduce((s, v) => s + (Math.max(1, +v.cant || 1)), 0), total: t > 0 ? Math.round(t) : null };
    let q = sb.from('proyectos').update(fila).eq('id', pid);
    if (!forzar) q = q.eq('actualizado', base);
    let res;
    try { res = await q.select('actualizado'); } catch (e) { res = { error: e }; }
    subiendo = false;
    if (res.error) { setSync('pend', 'No se pudo subir · se reintenta'); timer = setTimeout(subir, 8000); return; }
    if (!res.data || !res.data.length) {
      const s = await sb.from('proyectos').select('*').eq('id', pid).maybeSingle();
      if (s.error) { setSync('pend', 'No se pudo subir · se reintenta'); timer = setTimeout(subir, 8000); return; }
      if (!s.data) { setSync('mal', 'El proyecto fue borrado'); msg('err', 'Otra persona borró este proyecto. Sus cambios quedan solo en este teléfono.'); return; }
      return mostrarConflicto(s.data, { p: P, base });
    }
    base = res.data[0].actualizado;
    if (ver === v0) { pendiente = false; setSync('ok', 'Guardado en la nube'); }
    guardarLocal();
    if (pendiente) timer = setTimeout(subir, 400);
  }
  window.addEventListener('online', () => { if (pendiente) subir(); });
  window.addEventListener('offline', () => { if (pendiente) setSync('pend', 'Sin señal · guardado en el teléfono'); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && pendiente) subir(); });

  function mostrarConflicto(nube, mio) {
    setSync('mal', 'Hay dos versiones');
    const hora = s => new Date(s).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
    modal(`<h3>Otra persona cambió este proyecto</h3>
      <p>Mientras usted trabajaba, alguien guardó cambios en <b>${esc(nube.nombre)}</b>. Escoja qué versión dejar:</p>
      <ul style="padding-left:18px;font-size:14px">
       <li><b>La de la nube</b>: ${(nube.datos && nube.datos.vanos || []).length} vanos, guardada ${hora(nube.actualizado)}.</li>
       <li><b>La de este teléfono</b>: ${(mio.p.datos.vanos || []).length} vanos.</li>
      </ul>
      <p class="ayuda">Si no está seguro, deje la de la nube y vuelva a hacer sus cambios.</p>
      <div class="modal-acc"><button class="btn" data-acc="conf-nube">Usar la de la nube</button><button class="btn pri" data-acc="conf-mia">Dejar la de este teléfono</button></div>`, {
      'conf-nube': () => { P = nube; normalizar(P); D().vanos.forEach(normVano); base = nube.actualizado; pendiente = false; guardarLocal(); setSync('ok', 'Guardado en la nube'); cerrarModal(); hoja = null; pintar(); },
      'conf-mia': () => { P = mio.p; normalizar(P); D().vanos.forEach(normVano); base = nube.actualizado; cerrarModal(); cambio(true); pintar(); },
    }, true);
  }

  // ---------- ventana emergente ----------
  let accionesModal = {};
  function modal(html, acciones, fija) { $('modalBox').innerHTML = html; accionesModal = acciones || {}; $('modal').classList.add('on'); $('modal').dataset.fija = fija ? '1' : ''; }
  function cerrarModal() { $('modal').classList.remove('on'); }
  $('modal').addEventListener('click', e => {
    const a = e.target.closest('[data-acc]');
    if (a && accionesModal[a.dataset.acc]) return accionesModal[a.dataset.acc](a);
    if (a && a.dataset.acc === 'cerrar') return cerrarModal();
    if (e.target.id === 'modal' && !$('modal').dataset.fija) cerrarModal();
  });

  // ---------- cálculos ----------
  const zonaDe = id => D().zonas.find(z => z.id === id) || D().zonas[0];
  const calc = v => M.calc(v);
  function totalProyecto() { return D().vanos.reduce((s, v) => s + (calc(v).venta || 0), 0); }

  // ================= categorías de la toma rápida =================
  const { FORMAS, esIrregular, geometria } = window.VMV;
  const ICO = {
    ventana: '<rect x="3" y="4" width="18" height="16" rx="1"/><path d="M12 4v16"/>',
    puerta: '<path d="M5 21V3h14v18M3 21h18M15 12v1"/>',
    fachada: '<path d="M3 21h18M4 21V3h16v18M12 3v18M4 12h16"/>',
    bano: '<path d="M5 21V4h7v17M12 8h7v13M3 21h18"/>',
    vidrio: '<rect x="4" y="4" width="16" height="16"/><path d="M8 15l6-6M11 17l5-5"/>',
    pelicula: '<circle cx="8" cy="12" r="5"/><path d="M8 7h12v10H8"/>',
    irregular: '<path d="M4 20h16M6 20V11a6 6 0 0 1 12 0v9"/>',
    espejo: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8.5 12l4-4.5M9 16.5l6.5-7"/>',
  };
  const QCATS = [
    { id: 'ventana', n: 'Ventana', pref: 'V', grupo: 'Ventanas', hojas: true, c: ['#E8F4FA', '#1F5F8B'] },
    { id: 'puerta', n: 'Puerta', pref: 'P', grupo: 'Puertas - fachadas', hojas: true, c: ['#FFF1E6', '#C7641B'] },
    { id: 'fachada', n: 'Fachada', pref: 'FA', grupo: 'Puertas - fachadas', hojas: true, c: ['#FFF1E6', '#C7641B'] },
    { id: 'bano', n: 'Baño', pref: 'DB', grupo: 'Divisiones de baño', hojas: true, c: ['#E8F4FA', '#1F5F8B'] },
    { id: 'vidrio', n: 'Vidrio', pref: 'VI', grupo: 'Vidrio - Películas', material: 'Vidrio', c: ['#E8F4FA', '#1F5F8B'] },
    { id: 'espejo', n: 'Espejo', pref: 'ES', grupo: 'Vidrio - Películas', material: 'Vidrio', espejo: true, c: ['#EEF1F3', '#4A6575'] },
    { id: 'pelicula', n: 'Película', pref: 'PE', grupo: 'Vidrio - Películas', material: 'Película', c: ['#EEF3F6', '#4A6575'] },
  ];
  const QC = id => QCATS.find(c => c.id === id) || QCATS[0];
  const SHAPE = {
    circulo: '<circle cx="37" cy="28" r="24"/>', medio_punto: '<path d="M9 50A28 28 0 0 1 65 50Z"/>', arco: '<path d="M10 52V22Q37 4 64 22V52Z"/>',
    triangulo: '<path d="M8 52L37 6L66 52Z"/>', inclinado: '<path d="M10 52V22L64 8V52Z"/>', punta: '<path d="M10 52V24L37 6L64 24V52Z"/>',
  };
  const PIDE = { circulo: 'Diámetro', medio_punto: 'Ancho', arco: 'Ancho, alto lado, alto centro', triangulo: 'Base, alto, dónde va la punta', inclinado: 'Ancho, alto izq., alto der.', punta: 'Ancho, alto lado, alto punta' };
  const icoSvg = (k, col, t = 22) => `<svg width="${t}" height="${t}" viewBox="0 0 24 24" fill="none" stroke="${col}" stroke-width="1.8" aria-hidden="true">${ICO[k]}</svg>`;

  // categoría de un vano (los antiguos se deducen de su tipología)
  function catDeVano(v) {
    if (v.cat && QCATS.some(c => c.id === v.cat)) return v.cat;
    const t = M.tipDe(v.tip); if (!t) return 'ventana';
    const g = M.catDe(t);
    return g === 'Puertas - fachadas' ? 'puerta' : g === 'Divisiones de baño' ? 'bano' : g === 'Vidrio - Películas' ? (M.materialDe(t) === 'Película' ? 'pelicula' : t.espejo ? 'espejo' : 'vidrio') : 'ventana';
  }
  function normVano(v) {
    v.cat = catDeVano(v);
    if (!v.forma) v.forma = 'rect';
    if (!Array.isArray(v.anchos)) v.anchos = [v.A || null, null, null];
    if (!Array.isArray(v.altos)) v.altos = [v.H || null, null, null];
    if (v.cant == null) v.cant = 1;
    return v;
  }
  D().vanos.forEach(v => autoTip(normVano(v)));

  // sistemas que sirven para un vano: por su categoría; los irregulares solo se cotizan como vidrio o película
  function tiposPara(v) {
    const qc = QC(v.cat);
    if (esIrregular(v) || qc.material) { const mat = qc.id === 'pelicula' ? 'Película' : 'Vidrio'; return M.tip.filter(t => M.catDe(t) === 'Vidrio - Películas' && M.materialDe(t) === mat && (mat !== 'Vidrio' || !!t.espejo === (qc.id === 'espejo'))); }
    return M.tip.filter(t => M.catDe(t) === qc.grupo);
  }
  // si la categoría tiene un solo sistema posible (vidrio, espejo, película), se pone solo
  function autoTip(v) {
    const ts = tiposPara(v);
    if (ts.length === 1 && !ts.some(t => t.id === v.tip)) v.tip = ts[0].id;
    const t = M.tipDe(v.tip); if (t && !t.perfiles.length) v.color = 'XX';
    return v;
  }
  // materiales que se pueden escoger: los espejos solo para la categoría Espejo
  function materialesPara(v, t) {
    const mat = M.materialDe(t), its = M.items.filter(i => i.categoria === mat && i.activo !== false);
    if (mat !== 'Vidrio') return its;
    const esp = v ? v.cat === 'espejo' : !!t.espejo;
    return its.filter(i => (tipoVid(i) === 'Espejo') === esp);
  }
  // qué le falta a un vano para poder cotizarlo
  function faltas(v) {
    const f = [];
    if (esIrregular(v)) { const g = geometria(v); if (g.err) f.push('medidas'); }
    else if (!(v.A > 0 && v.H > 0)) f.push('medidas');
    const t = M.tipDe(v.tip);
    if (!t || !tiposPara(v).includes(t)) { f.push('sistema'); return f; }
    if (t.perfiles.length && (!v.color || v.color === 'XX' || !M.coloresDe(t).includes(v.color))) f.push('color');
    if (!materialesPara(v, t).some(i => i.codigo === v.vidrio)) f.push(v.cat === 'espejo' ? 'espejo' : M.materialDe(t).toLowerCase());
    return f;
  }
  const pendientes = () => D().vanos.filter(v => faltas(v).length);
  function siguienteCodigo(cat) {
    const pref = QC(cat).pref + '-'; let n = 0;
    for (const v of D().vanos) if ((v.codigo || '').toUpperCase().startsWith(pref)) { const m = /(\d+)\s*$/.exec(v.codigo); if (m) n = Math.max(n, +m[1]); }
    return pref + String(n + 1).padStart(2, '0');
  }
  const vanosDeZona = z => D().vanos.filter(v => v.zona === z.id || (!D().zonas.some(y => y.id === v.zona) && z === D().zonas[0]));
  function medTxt(v) {
    if (esIrregular(v)) { const g = geometria(v); return g.err ? '—' : v.forma === 'circulo' ? 'Ø ' + cm(g.w) : cm(g.w) + ' × ' + cm(g.h); }
    return v.A > 0 && v.H > 0 ? cm(v.A) + ' × ' + cm(v.H) : '—';
  }
  function catTxt(v) { return esIrregular(v) ? (FORMAS[v.forma] || {}).nombre + ' · ' + QC(v.cat).n.toLowerCase() : QC(v.cat).n; }
  function icoVano(v) {
    const qc = QC(v.cat), irr = esIrregular(v);
    const [bg, col] = irr ? ['#F3EEFA', '#6B4FA0'] : qc.c;
    return `<span class="vico" style="background:${bg}">${icoSvg(irr ? 'irregular' : qc.id, col)}</span>`;
  }

  // ================= estado de la pantalla =================
  const TABS = [['medir', 'Medir'], ['completar', 'Completar'], ['cotizar', 'Cotizar']];
  let tab = TABS.some(t => t[0] === location.hash.slice(1)) ? location.hash.slice(1) : (D().vanos.length && !pendientes().length ? 'cotizar' : 'medir');
  let hoja = null;                  // ventana que se abre encima
  const ultimo = D().vanos[D().vanos.length - 1];
  let zonaActiva = (ultimo && ultimo.zona) || D().zonas[0].id;
  const abiertas = new Set([zonaActiva]);
  const sel = new Set();            // vanos marcados en Completar
  let filtro = 'pend';
  let reciente = null;              // último vano guardado (se resalta)

  function cabecera() {
    $('titulo').textContent = P.nombre || 'Proyecto sin nombre';
    document.title = (P.nombre || 'Proyecto') + ' · Vimocol';
    const n = D().vanos.reduce((s, v) => s + (+v.cant || 1), 0), t = totalProyecto();
    $('subtitulo').innerHTML = `${esc(P.cliente || 'Sin cliente')} · ${esc(ESTADOS[P.estado] || P.estado)} · ${n} und${t ? ' · ' + cop(t) : ''}`;
    const np = pendientes().length;
    $('tabs').innerHTML = TABS.map(([k, t]) => `<button type="button" role="tab" data-tab="${k}" aria-selected="${tab === k}">${t}${k === 'completar' && np ? ` <b class="cuenta">${np}</b>` : ''}</button>`).join('');
  }
  $('tabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) irTab(b.dataset.tab); });
  function irTab(t) { tab = t; history.replaceState(null, '', '#' + t); hoja = null; pintar(); window.scrollTo({ top: 0 }); }
  $('btnDatos').addEventListener('click', () => { hoja = { tipo: 'datos' }; pintarHoja(); });

  function pintar() {
    cabecera();
    $('vista').innerHTML = tab === 'medir' ? vMedir() : tab === 'completar' ? vCompletar() : vCotizar();
    if (tab === 'cotizar') cargarEmitidas();
    pintarHoja();
  }

  // ================= MEDIR =================
  function filaVano(v, extra = '') {
    const q = +v.cant || 1;
    return `<button type="button" class="vfila${reciente === v.id ? ' nuevo' : ''}" data-acc="medir-editar" data-id="${v.id}">
      ${icoVano(v)}
      <span class="vtx"><span><b class="cod">${esc(v.codigo)}</b> ${esc(catTxt(v))}</span><small>${[v.ubic, !esIrregular(v) && QC(v.cat).hojas ? paneles(v).join(' ') : ''].filter(Boolean).map(esc).join(' · ') || '&nbsp;'}</small></span>
      <span class="vmed"><b>${esc(medTxt(v))}</b><small>× ${q}</small>${extra}</span>
    </button>`;
  }
  function vMedir() {
    let h = '<div class="zonas">';
    for (const z of D().zonas) {
      const vs = vanosDeZona(z), und = vs.reduce((s, v) => s + (+v.cant || 1), 0), ab = abiertas.has(z.id);
      h += `<section class="zona${ab ? ' abierta' : ''}${vs.length ? '' : ' vacia'}">
        <div class="zcab"><button type="button" class="ztog" data-acc="zona-tog" data-id="${z.id}" aria-expanded="${ab}">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="${ab ? 'M3 6l5 5 5-5' : 'M6 3l5 5-5 5'}"/></svg>
          <b>${esc(z.nombre)}</b><small>${vs.length ? `${vs.length} vano${vs.length === 1 ? '' : 's'} · ${und} und` : 'sin vanos'}</small></button>
          <button type="button" class="zmas" data-acc="zona-menu" data-id="${z.id}" aria-label="Opciones de ${esc(z.nombre)}">⋯</button></div>`;
      if (ab) h += `<div class="vlista">${vs.map(v => filaVano(v)).join('')}</div><button type="button" class="agregar" data-acc="vano-nuevo" data-zona="${z.id}">+ Vano en ${esc(z.nombre)}</button>`;
      h += '</section>';
    }
    h += '</div>';
    const za = zonaDe(zonaActiva);
    h += `<div class="barra-baja"><button type="button" class="btn" data-acc="zona-nueva">+ Zona</button><button type="button" class="btn pri" data-acc="vano-nuevo" data-zona="${za.id}">+ Vano en ${esc(za.nombre)}</button></div>`;
    return h;
  }

  // ================= hoja rápida: nuevo vano / editar medidas =================
  function vanoNuevo(zona, base) {
    const b = base || D().vanos.filter(v => v.zona === zona).slice(-1)[0] || D().vanos.slice(-1)[0];
    const cat = b ? b.cat : 'ventana';
    const v = { id: uid(), codigo: siguienteCodigo(cat), zona, cat, forma: 'rect', fm: {}, ubic: '', A: 0, H: 0, anchos: [null, null, null], altos: [null, null, null], cant: 1, inst: true, notas: '' };
    if (b && QC(cat).hojas) { v.N = b.N || 2; v.paneles = paneles(b).slice(); } else if (QC(cat).hojas) { v.N = 2; v.paneles = ['F', 'C']; } else v.N = 1;
    return { v, igual: !!b };
  }
  function abrirRapido(zona, id) {
    if (id) {
      const v = clon(D().vanos.find(x => x.id === id)); normVano(v);
      const buf = {}; ['a0', 'a1', 'a2'].forEach((k, i) => { buf[k] = cmIn(v.anchos[i]); }); ['h0', 'h1', 'h2'].forEach((k, i) => { buf[k] = cmIn(v.altos[i]); });
      for (const [k, val] of Object.entries(v.fm || {})) if (typeof val === 'number') buf['f_' + k] = cmIn(val);
      if (v.forma === 'libre') { (v.fm.lados || []).forEach((l, i) => { buf['L' + i] = cmIn(l); }); for (const [i, f] of Object.entries(v.fm.curvas || {})) buf['F' + i] = cmIn(f); buf.diag = cmIn(v.fm.diag); }
      hoja = { tipo: 'rapido', v, buf, nuevo: false, tres: !!(v.anchos[1] || v.anchos[2] || v.altos[1] || v.altos[2]), sub: esIrregular(v) ? (v.forma === 'libre' ? 'dibujar' : 'forma') : 'medidas', campo: null, ubicTxt: false, notaTxt: !!v.notas };
    } else {
      const { v, igual } = vanoNuevo(zona);
      hoja = { tipo: 'rapido', v, buf: {}, nuevo: true, igual, tres: false, sub: 'medidas', campo: null, ubicTxt: false, notaTxt: false };
    }
    hoja.campo = camposHoja()[0] || null;
    hoja.reemplazar = !!(hoja.campo && hoja.buf[hoja.campo]);
    pintarHoja();
  }
  // campos que llena el teclado, en orden
  function camposHoja() {
    const h = hoja, v = h.v;
    if (h.sub === 'medidas') return h.tres ? ['a0', 'a1', 'a2', 'h0', 'h1', 'h2'] : ['a0', 'h0'];
    if (h.sub === 'forma') return (FORMAS[v.forma] || { campos: [] }).campos.map(c => 'f_' + c[0]);
    if (h.sub === 'dibujar') { const f = v.fm || {}, n = (f.pts || []).length; if (!f.cerrada) return []; const c = []; for (let i = 0; i < n; i++) { c.push('L' + i); if ((f.curvas || {})[i] != null) c.push('F' + i); } if (n >= 4) c.push('diag'); return c; }
    return [];
  }
  const nombreCampo = k => ({ a0: 'Ancho', a1: 'Ancho medio', a2: 'Ancho abajo', h0: 'Alto', h1: 'Alto centro', h2: 'Alto derecha', diag: 'Diagonal' }[k]
    || (k.startsWith('f_') ? ((FORMAS[hoja.v.forma].campos.find(c => c[0] === k.slice(2)) || [])[1] || k) : k[0] === 'L' ? 'Lado ' + String.fromCharCode(97 + +k.slice(1)) : k[0] === 'F' ? 'Flecha del lado ' + String.fromCharCode(97 + +k.slice(1)) : k));
  // pasa lo escrito en el teclado al vano (mm)
  function aplicarBuf() {
    const h = hoja, v = h.v, b = h.buf;
    v.anchos = h.tres ? [aMm(b.a0), aMm(b.a1), aMm(b.a2)] : [aMm(b.a0), null, null];
    v.altos = h.tres ? [aMm(b.h0), aMm(b.h1), aMm(b.h2)] : [aMm(b.h0), null, null];
    if (!esIrregular(v)) { const a = v.anchos.filter(x => x > 0), hh = v.altos.filter(x => x > 0); v.A = a.length ? Math.min(...a) : 0; v.H = hh.length ? Math.min(...hh) : 0; }
    else if (v.forma === 'libre') {
      const f = v.fm; const n = (f.pts || []).length;
      f.lados = Array.from({ length: n }, (_, i) => aMm(b['L' + i]));
      const cv = {}; for (const i of Object.keys(f.curvas || {})) cv[i] = aMm(b['F' + i]) || 0; f.curvas = cv;
      f.diag = aMm(b.diag);
    } else {
      const fm = {}; for (const [k] of FORMAS[v.forma].campos) { const x = aMm(b['f_' + k]); if (x != null) fm[k] = x; } v.fm = fm;
    }
    if (esIrregular(v)) { const g = geometria(v); v.A = g.err ? 0 : g.w; v.H = g.err ? 0 : g.h; }
  }
  function teclado(k) {
    const h = hoja; if (!h || !h.campo) return;
    let s = h.buf[h.campo] || '';
    // al entrar a un campo que ya tiene medida, la primera tecla la reemplaza (como texto seleccionado)
    if (h.reemplazar && k !== 'borrar') s = '';
    h.reemplazar = false;
    if (k === 'borrar') s = s.slice(0, -1);
    else if (k === ',') { if (!s.includes(',')) s = (s || '0') + ','; }
    else if (/^\d$/.test(k)) { if (s.includes(',') && s.split(',')[1].length >= 1) return; if (s.replace(',', '').length >= 5) return; s = (s === '0' ? '' : s) + k; }
    h.buf[h.campo] = s; aplicarBuf(); pintarHoja();
  }
  function siguienteCampo() {
    const cs = camposHoja(), i = cs.indexOf(hoja.campo);
    if (i >= 0 && i < cs.length - 1) { hoja.campo = cs[i + 1]; hoja.reemplazar = !!hoja.buf[hoja.campo]; pintarHoja(); return; }
    guardarRapido(hoja.nuevo);
  }
  function guardarRapido(otro) {
    const h = hoja, v = h.v; aplicarBuf();
    if (esIrregular(v)) { const g = geometria(v); if (g.err) return avisoHoja(g.err); }
    else if (!(v.A > 0 && v.H > 0)) return avisoHoja('Escriba el ancho y el alto.');
    v.codigo = String(v.codigo || '').trim() || siguienteCodigo(v.cat);
    if (D().vanos.some(x => x.id !== v.id && x.codigo.trim().toLowerCase() === v.codigo.toLowerCase())) return avisoHoja(`Ya hay otro vano ${esc(v.codigo)}. Cambie el código.`);
    v.cant = Math.max(1, Math.min(999, parseInt(v.cant, 10) || 1));
    autoTip(v);
    if (!QC(v.cat).hojas || esIrregular(v)) { /* sin hojas */ } else v.N = paneles(v).length;
    const i = D().vanos.findIndex(x => x.id === v.id);
    if (i >= 0) D().vanos[i] = v; else D().vanos.push(v);
    reciente = v.id; zonaActiva = v.zona; abiertas.add(v.zona);
    cambio();
    if (otro) {
      const sigue = vanoNuevo(v.zona, v); const forma = v.forma;
      sigue.v.forma = forma === 'libre' ? 'rect' : forma; sigue.v.fm = {};
      hoja = { tipo: 'rapido', v: sigue.v, buf: {}, nuevo: true, igual: true, tres: h.tres, sub: sigue.v.forma === 'rect' ? 'medidas' : 'forma', campo: null, ubicTxt: false, notaTxt: false, guardado: v.codigo };
      hoja.campo = camposHoja()[0];
    } else hoja = null;
    pintar();
  }
  function avisoHoja(t) { hoja.aviso = t; pintarHoja(); }

  function hRapido() {
    const h = hoja, v = h.v, qc = QC(v.cat), z = zonaDe(v.zona);
    let s = `<div class="hcab"><div class="htit"><label class="hzona"><span class="sr">Zona</span><select data-r="zona">${D().zonas.map(x => `<option value="${x.id}" ${x.id === z.id ? 'selected' : ''}>${esc(x.nombre)}</option>`).join('')}</select></label>
      <b>${h.nuevo ? 'Nuevo vano' : 'Editar vano'} <input class="hcod" data-r="codigo" value="${esc(v.codigo)}" maxlength="12" aria-label="Código del vano"></b></div>
      ${h.guardado ? `<span class="hok">${esc(h.guardado)} guardado ✓</span>` : h.nuevo && h.igual ? '<span class="higual">Igual al anterior</span>' : ''}
      <button type="button" class="hcerrar" data-acc="hoja-cerrar" aria-label="Cerrar">×</button></div>`;
    if (h.aviso) s += `<div class="aviso err" style="margin:0">${h.aviso}</div>`;
    s += `<div class="qcats">${QCATS.map(c => `<button type="button" data-acc="r-cat" data-cat="${c.id}" aria-pressed="${v.cat === c.id}">${icoSvg(c.id, 'currentColor', 20)}${c.n}</button>`).join('')}</div>`;
    s += `<div class="seg2"><button type="button" data-acc="r-forma" data-f="rect" aria-pressed="${!esIrregular(v) && h.sub === 'medidas'}">▭ Rectangular</button><button type="button" data-acc="r-forma" data-f="irr" aria-pressed="${esIrregular(v) || h.sub === 'formas'}">◠ Irregular${esIrregular(v) ? ': ' + esc(FORMAS[v.forma].nombre.toLowerCase()) : '…'}</button></div>`;
    if (h.sub === 'formas') return s + hFormas();
    if (h.sub === 'medidas') s += hMedRect();
    else if (h.sub === 'forma') s += hMedForma();
    else if (h.sub === 'dibujar') s += hDibujar();
    // hojas, iguales, dónde
    s += `<div class="hfila">${qc.hojas && !esIrregular(v) ? `<div class="hojasq"><span class="lbl2">Hojas (toque para cambiar F/C)</span><div>${paneles(v).map((p, i) => `<button type="button" class="hq ${p}" data-acc="r-hoja" data-i="${i}" aria-label="Hoja ${i + 1}: ${p === 'F' ? 'fija' : 'corrediza'}">${p}</button>`).join('')}<button type="button" class="hq mas" data-acc="r-hmas" aria-label="Agregar hoja">+</button><button type="button" class="hq mas" data-acc="r-hmenos" aria-label="Quitar hoja" ${paneles(v).length < 2 ? 'disabled' : ''}>−</button></div></div>` : '<div></div>'}
      <div class="iguales"><span class="lbl2">Iguales</span><div class="stepper"><button type="button" data-acc="r-cant" data-d="-1" aria-label="Uno menos">−</button><b>${+v.cant || 1}</b><button type="button" data-acc="r-cant" data-d="1" aria-label="Uno más">+</button></div></div></div>`;
    const usadas = [...new Set(D().vanos.filter(x => x.ubic).sort((a, b) => (a.zona === v.zona ? -1 : 0) - (b.zona === v.zona ? -1 : 0)).map(x => x.ubic))].slice(0, 5);
    s += `<div class="ubic"><span class="lbl2">Dónde queda (opcional)</span><div class="chips">${usadas.map(u => `<button type="button" data-acc="r-ubic" data-u="${esc(u)}" aria-pressed="${v.ubic === u}">${esc(u)}</button>`).join('')}<button type="button" data-acc="r-ubictxt" class="chipx">${h.ubicTxt ? 'Listo' : '+ Escribir'}</button></div>
      ${h.ubicTxt ? `<input data-r="ubic" value="${esc(v.ubic)}" maxlength="120" placeholder="Ej.: Sala, frente a la calle" aria-label="Dónde queda">` : ''}
      ${h.notaTxt ? `<textarea data-r="notas" rows="2" maxlength="500" placeholder="Nota para el taller" aria-label="Nota">${esc(v.notas || '')}</textarea>` : ''}</div>`;
    if (!h.nuevo) s += `<div class="hacc"><button type="button" class="btn chico" data-acc="r-duplicar">Duplicar</button><button type="button" class="btn chico peligro" data-acc="r-borrar">Borrar vano</button></div>`;
    s += hTeclado();
    return s;
  }
  const campoBox = (k, grande) => { const act = hoja.campo === k, val = hoja.buf[k], selv = act && hoja.reemplazar && val; return `<button type="button" class="campo-n${grande ? ' grande' : ''}${act ? ' act' : ''}" data-acc="r-campo" data-k="${k}"><span>${esc(nombreCampo(k))}</span><b>${val ? (selv ? `<mark>${esc(val)}</mark>` : esc(val)) : '<i>—</i>'}${act && !selv ? '<em class="cursor"></em>' : ''} <small>cm</small></b></button>`; };
  function hMedRect() {
    const h = hoja, v = h.v;
    let s = h.tres ? `<div class="med3"><span class="lbl2">Ancho: arriba, medio, abajo</span><div>${['a0', 'a1', 'a2'].map(k => campoBox(k)).join('')}</div><span class="lbl2">Alto: izquierda, centro, derecha</span><div>${['h0', 'h1', 'h2'].map(k => campoBox(k)).join('')}</div></div>`
      : `<div class="med2">${campoBox('a0', true)}${campoBox('h0', true)}</div>`;
    const a = v.anchos.filter(x => x > 0), hh = v.altos.filter(x => x > 0), dif = Math.max(a.length > 1 ? Math.max(...a) - Math.min(...a) : 0, hh.length > 1 ? Math.max(...hh) - Math.min(...hh) : 0);
    s += `<div class="medpie"><button type="button" class="lnk" data-acc="r-tres">${h.tres ? '− Una sola medida' : '+ Medir en 3 puntos (fuera de escuadra)'}</button>${h.tres && v.A && v.H ? `<span>Se usa <b>${cm(v.A)} × ${cm(v.H)}</b>${dif > 5 ? ' · <em class="amb">varía ' + cm(dif) + ' cm</em>' : ''}</span>` : ''}</div>`;
    return s;
  }
  function hFormas() {
    return `<p class="ayuda" style="margin:0">Escoja la forma y luego ponga solo las medidas que pide. El plano se dibuja solo.</p>
      <div class="formas">${Object.keys(SHAPE).map(f => `<button type="button" data-acc="r-shape" data-f="${f}" aria-pressed="${hoja.v.forma === f}"><svg width="70" height="52" viewBox="0 0 74 56" fill="#D3ECF7" stroke="#1F5F8B" stroke-width="2" aria-hidden="true">${SHAPE[f]}</svg><b>${FORMAS[f].nombre}</b><small>${PIDE[f]}</small></button>`).join('')}</div>
      <button type="button" class="dibujar-btn" data-acc="r-shape" data-f="libre"><svg width="44" height="44" viewBox="0 0 44 44" fill="none" stroke="#1F5F8B" stroke-width="2" aria-hidden="true"><path d="M6 38L10 12L24 6L38 16L34 38Z" fill="#D3ECF7"/></svg><span><b>Otra forma: dibujar silueta</b><small>Toque las esquinas y mida cada lado</small></span></button>`;
  }
  function hMedForma() {
    const v = hoja.v, r = calc(v), g = r.geo || geometria(v);
    const prev = g && !g.err ? M.plano(v, { geo: g }, { sinTitulo: true }) : `<svg viewBox="0 0 74 56" width="100%" height="150" fill="#E8F2F7" stroke="#9fb3bf" stroke-width="1.5" aria-hidden="true">${SHAPE[v.forma] || ''}</svg>`;
    return `<div class="fprev">${prev}</div>
      <div class="fcampos">${FORMAS[v.forma].campos.map(([k]) => campoBox('f_' + k)).join('')}</div>
      <p class="ayuda" style="margin:0">${g && !g.err ? `Área ${num(g.area / 1e6)} m² · se corta de un rectángulo de ${cm(g.w)} × ${cm(g.h)} cm.` : g && g.err && Object.keys(v.fm || {}).length ? esc(g.err) + '.' : v.forma === 'triangulo' ? 'Si deja vacía la punta, queda en la mitad.' : ''}</p>`;
  }
  // dibujo sobre cuadrícula de 16 × 12
  const GW = 16, GH = 12, GS = 20;
  function hDibujar() {
    const v = hoja.v, f = v.fm || (v.fm = {}), pts = f.pts || (f.pts = []), n = pts.length, cer = !!f.cerrada, act = hoja.campo || '';
    const g = cer ? geometria(v) : null;
    const X = p => 10 + p[0] * GS, Y = p => 10 + p[1] * GS;
    let svg = `<svg id="lienzo" viewBox="0 0 ${GW * GS + 20} ${GH * GS + 20}" width="100%" role="img" aria-label="Cuadrícula para dibujar la silueta">`;
    for (let x = 0; x <= GW; x++) for (let y = 0; y <= GH; y++) svg += `<circle cx="${10 + x * GS}" cy="${10 + y * GS}" r="1.3" fill="#BCCFDB"/>`;
    if (n) {
      let d = `M${X(pts[0])} ${Y(pts[0])}`;
      const lados = cer ? n : n - 1;
      for (let i = 0; i < lados; i++) {
        const a = pts[i], b = pts[(i + 1) % n], fl = (f.curvas || {})[i];
        if (fl != null) {
          const mx = (X(a) + X(b)) / 2, my = (Y(a) + Y(b)) / 2, L = Math.hypot(X(b) - X(a), Y(b) - Y(a)) || 1; let nx = (Y(b) - Y(a)) / L, ny = -(X(b) - X(a)) / L;
          let cx = 0, cy = 0; pts.forEach(p => { cx += X(p) / n; cy += Y(p) / n; });
          if ((mx + nx - cx) ** 2 + (my + ny - cy) ** 2 < (mx - cx) ** 2 + (my - cy) ** 2) { nx = -nx; ny = -ny; }
          d += `Q${mx + nx * L * .4} ${my + ny * L * .4} ${X(b)} ${Y(b)}`;
        } else d += `L${X(b)} ${Y(b)}`;
      }
      if (cer) d += 'Z';
      svg += `<path d="${d}" fill="${cer ? '#D3ECF7' : 'none'}" stroke="#0F2A3A" stroke-width="3" stroke-linejoin="round"/>`;
      if (cer && n >= 4) svg += `<path d="M${X(pts[0])} ${Y(pts[0])}L${X(pts[2])} ${Y(pts[2])}" stroke="#C7641B" stroke-width="2" stroke-dasharray="6 5"/>`;
      pts.forEach((p, i) => { svg += `<circle cx="${X(p)}" cy="${Y(p)}" r="${i === 0 && !cer ? 7 : 5}" fill="${i === 0 && !cer ? '#1A9BCC' : '#0F2A3A'}"/>`; });
      if (cer) for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n], on = act === 'L' + i || act === 'F' + i; svg += `<circle cx="${(X(a) + X(b)) / 2}" cy="${(Y(a) + Y(b)) / 2}" r="11" fill="${on ? '#1A9BCC' : '#fff'}" stroke="#1F5F8B" stroke-width="2"/><text x="${(X(a) + X(b)) / 2}" y="${(Y(a) + Y(b)) / 2 + 4.5}" text-anchor="middle" font-size="13" font-weight="700" fill="${on ? '#fff' : '#1F5F8B'}">${String.fromCharCode(97 + i)}</text>`; }
    }
    svg += '</svg>';
    const lado = /^[LF](\d+)$/.exec(act);
    let s = `<p class="ayuda" style="margin:0">${cer ? 'Toque cada lado de la lista y escriba su medida real. El dibujo es la guía; mandan las medidas.' : 'Toque las esquinas en orden sobre la cuadrícula. Para cerrar, toque el primer punto (azul) o "Cerrar".'}</p>
      <div class="lienzo" data-acc="lienzo">${svg}</div>
      <div class="herr"><button type="button" data-acc="d-deshacer" ${n ? '' : 'disabled'}>↶ Deshacer</button><button type="button" data-acc="d-curva" ${cer && lado ? '' : 'disabled'} aria-pressed="${!!(lado && (f.curvas || {})[lado[1]] != null)}">◠ Curva</button><button type="button" data-acc="d-cerrar" ${!cer && n >= 3 ? '' : 'disabled'}>Cerrar</button><button type="button" data-acc="d-limpiar" ${n ? '' : 'disabled'}>Borrar</button></div>`;
    if (cer) {
      s += `<div class="lados">${camposHoja().map(k => campoBox(k)).join('')}</div>`;
      if (g && !g.err) s += `<p class="ayuda" style="margin:0">Área ${num(g.area / 1e6)} m² · rectángulo de ${cm(g.w)} × ${cm(g.h)} cm</p>`;
      for (const a of (g && g.avisos) || []) s += `<p class="aviso-amb">${esc(a)}</p>`;
    }
    return s;
  }
  function hTeclado() {
    const cs = camposHoja(), ult = cs.indexOf(hoja.campo) === cs.length - 1;
    const k = t => `<button type="button" class="tk" data-acc="tecla" data-k="${t}">${t}</button>`;
    const sig = !hoja.campo ? '' : ult ? (hoja.nuevo ? 'Listo ✓' : 'Listo ✓') : (hoja.campo === 'a0' && !hoja.tres ? 'Alto →' : 'Siguiente');
    return `<div class="teclado">${k(1)}${k(2)}${k(3)}<button type="button" class="tk gris" data-acc="tecla" data-k="borrar" aria-label="Borrar">⌫</button>
      ${k(4)}${k(5)}${k(6)}<button type="button" class="tk osc" data-acc="r-sig" ${hoja.campo ? '' : 'disabled'}>${sig || '—'}</button>
      ${k(7)}${k(8)}${k(9)}<button type="button" class="tk pri" data-acc="r-guardar" data-otro="${hoja.nuevo ? 1 : ''}">${hoja.nuevo ? 'Guardar<br>y otro' : 'Guardar'}</button>
      ${k(',')}${k(0)}<button type="button" class="tk gris chico" data-acc="r-nota">${hoja.notaTxt ? 'Sin nota' : 'Nota'}</button></div>`;
  }

  // ================= COMPLETAR =================
  function vCompletar() {
    const pend = pendientes(), todos = D().vanos;
    if (!todos.length) return `<div class="vacio-proy">Primero tome medidas en <b>Medir</b>.</div>`;
    let h = `<div class="chips filtros"><button type="button" data-acc="filtro" data-f="pend" aria-pressed="${filtro === 'pend'}">Con datos pendientes · ${pend.length}</button><button type="button" data-acc="filtro" data-f="todos" aria-pressed="${filtro === 'todos'}">Todos · ${todos.length}</button></div>`;
    if (pend.length) h += `<p class="ayuda" style="margin:-4px 0 12px">Marque los vanos (o "Marcar todos") y toque <b>Aplicar datos</b> para escoger, de una vez, el sistema, el color y el vidrio, espejo o película. O toque un vano para completarlo solo. Cuando un vano tiene todo, sale de esta lista y entra a la cotización.</p>`;
    if (!pend.length) h += `<div class="aviso ok">Todos los vanos tienen sus datos. <button type="button" class="lnk" data-acc="ir-cotizar">Ir a Cotizar →</button></div>`;
    for (const z of D().zonas) {
      const vs = vanosDeZona(z).filter(v => filtro === 'todos' || faltas(v).length);
      if (!vs.length) continue;
      const todosSel = vs.every(v => sel.has(v.id));
      h += `<section class="zona abierta"><div class="zcab"><b class="zn">${esc(z.nombre)}</b><button type="button" class="lnk" data-acc="marcar-zona" data-id="${z.id}">${todosSel ? 'Quitar marcas' : 'Marcar todos'}</button></div><div class="vlista">`;
      for (const v of vs) {
        const fl = faltas(v), r = fl.length ? null : calc(v);
        h += `<div class="cfila${sel.has(v.id) ? ' sel' : ''}"><button type="button" class="mchk" data-acc="sel" data-id="${v.id}" aria-pressed="${sel.has(v.id)}" aria-label="Marcar ${esc(v.codigo)}"><svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="#fff" stroke-width="2.4" aria-hidden="true"><path d="M2.5 7.5l3 3 6-7"/></svg></button>
          <button type="button" class="cdet" data-acc="detalle" data-id="${v.id}"><span class="vtx"><span><b class="cod">${esc(v.codigo)}</b> ${esc(catTxt(v))}${!esIrregular(v) && QC(v.cat).hojas ? ' <small>' + paneles(v).join(' ') + '</small>' : ''}</span>
          <span class="tags">${fl.length ? fl.map(x => `<i>${esc(x)}</i>`).join('') : `<i class="ok">listo ✓</i><small>${r && !r.err ? cop(r.venta) : ''}</small>`}</span></span>
          <span class="vmed"><b>${esc(medTxt(v))}</b><small>× ${+v.cant || 1}</small></span></button></div>`;
      }
      h += '</div></section>';
    }
    if (sel.size) {
      const vs = D().vanos.filter(v => sel.has(v.id)), cats = [...new Set(vs.map(catTxt))];
      h += `<div class="barra-baja osc"><span><b>${sel.size} seleccionado${sel.size === 1 ? '' : 's'}</b><small>${esc(cats.slice(0, 3).join(', '))}${cats.length > 3 ? '…' : ''}</small></span><button type="button" class="btn pri" data-acc="aplicar">Aplicar datos →</button></div>`;
    }
    return h;
  }
  // grupo de sistemas común a varios vanos (para aplicar en bloque)
  function tiposComunes(vs) {
    let comun = null;
    for (const v of vs) { const ts = tiposPara(v); comun = comun ? comun.filter(t => ts.includes(t)) : ts; }
    return comun || [];
  }
  const swatch = { BM: '#F4F6F7', NE: '#2A2D30', MD: '#8A5A33', NA: '#B9BEC2' };
  function hAplicar() {
    const h = hoja, vs = D().vanos.filter(v => sel.has(v.id)), ts = tiposComunes(vs), und = vs.reduce((s, v) => s + (+v.cant || 1), 0);
    const t = M.tipDe(h.tip) || (vs.length && vs.every(v => v.tip === vs[0].tip) ? M.tipDe(vs[0].tip) : null);
    const colores = t ? M.coloresDe(t).filter(c => c !== 'XX') : ['BM', 'NE', 'MD', 'NA'];
    const mat = t ? M.materialDe(t) : (vs.every(v => v.cat === 'pelicula') ? 'Película' : 'Vidrio');
    const todosEsp = vs.length && vs.every(v => v.cat === 'espejo'), ningunoEsp = vs.every(v => v.cat !== 'espejo');
    const mats = M.items.filter(i => i.categoria === mat && i.activo !== false && (mat !== 'Vidrio' || (todosEsp ? tipoVid(i) === 'Espejo' : ningunoEsp ? tipoVid(i) !== 'Espejo' : true)));
    let s = `<div class="hcab"><div class="htit"><small>${esc(vs.map(v => v.codigo).join(', '))}</small><b>Aplicar a ${vs.length} vano${vs.length === 1 ? '' : 's'} (${und} und)</b></div><button type="button" class="hcerrar" data-acc="hoja-cerrar" aria-label="Cerrar">×</button></div>`;
    s += `<span class="lbl2">Sistema</span>`;
    s += ts.length ? `<div class="sist">${ts.map(x => `<button type="button" data-acc="ap-tip" data-id="${esc(x.id)}" aria-pressed="${h.tip === x.id}">${M.icono(x)}<span>${esc(x.nombre)}</span></button>`).join('')}</div>`
      : `<p class="aviso-amb">Los vanos marcados son de categorías distintas. Para escoger el sistema, marque solo vanos de una misma categoría. Color, ${esc(mat.toLowerCase())} e instalación sí se pueden aplicar.</p>`;
    if (t ? t.perfiles.length : vs.some(v => !QC(v.cat).material && !esIrregular(v))) s += `<span class="lbl2">Color del aluminio</span><div class="colores">${['BM', 'NE', 'MD', 'NA'].map(c => `<button type="button" data-acc="ap-color" data-c="${c}" aria-pressed="${h.color === c}" ${colores.includes(c) ? '' : 'disabled'}><span style="background:${swatch[c]}"></span>${esc(COLN[c].split(' /')[0])}</button>`).join('')}</div>`;
    s += `<label class="lbl2" for="apVid">${todosEsp ? 'Espejo' : esc(mat)}</label><select id="apVid" data-ap="vidrio" class="sel-g"><option value="">Sin cambiar</option>${mats.map(i => `<option value="${esc(i.codigo)}" ${h.vidrio === i.codigo ? 'selected' : ''}>${esc(i.descripcion)}${i.precio_venta == null ? ' (sin precio)' : ''}</option>`).join('')}</select>`;
    s += `<span class="lbl2">Instalación</span><div class="seg2 tres">${[['', 'Sin cambiar'], ['si', 'Con instalación'], ['no', 'Sin instalación']].map(([k, n]) => `<button type="button" data-acc="ap-inst" data-v="${k}" aria-pressed="${(h.inst || '') === k}">${n}</button>`).join('')}</div>`;
    s += `<p class="nota-suave">Solo cambia lo que toque aquí. Las medidas y las hojas de cada vano se quedan como se tomaron en la obra.</p>`;
    // vista previa: cuántos quedan listos
    const listos = vs.filter(v => !faltas(simularAplicar(v)).length).length;
    const quedan = [...new Set(vs.flatMap(v => faltas(simularAplicar(v))))];
    const algo = h.tip || h.color || h.vidrio || h.inst;
    s += `<div class="hpie"><span class="${listos === vs.length ? 'verde' : ''}">Después de aplicar: ${listos} de ${vs.length} listos para cotizar${quedan.length ? ' · aún falta: ' + esc(quedan.join(', ')) : ''}</span><button type="button" class="btn pri ancho" data-acc="ap-ok" ${algo ? '' : 'disabled'}>${algo ? `Aplicar a ${vs.length} vano${vs.length === 1 ? '' : 's'}` : 'Escoja arriba qué aplicar'}</button></div>`;
    return s;
  }
  function simularAplicar(v0) {
    const h = hoja, v = clon(v0);
    if (h.tip && tiposPara(v).some(t => t.id === h.tip)) v.tip = h.tip;
    const t = M.tipDe(v.tip);
    if (h.color && t && M.coloresDe(t).includes(h.color)) v.color = h.color;
    if (t && !t.perfiles.length) v.color = 'XX';
    if (h.vidrio && t && materialesPara(v, t).some(i => i.codigo === h.vidrio)) v.vidrio = h.vidrio;
    if (t && !materialesPara(v, t).some(i => i.codigo === v.vidrio) && materialesPara(v, t).some(i => i.codigo === t.vidrio_def)) v.vidrio = t.vidrio_def;
    if (h.inst === 'si') v.inst = true; else if (h.inst === 'no') v.inst = false;
    return v;
  }
  function aplicar() {
    const vs = D().vanos.filter(v => sel.has(v.id));
    for (const v of vs) Object.assign(v, simularAplicar(v));
    const listos = vs.filter(v => !faltas(v).length).length;
    sel.clear(); hoja = null; cambio(); pintar();
    const quedan = [...new Set(vs.flatMap(v => faltas(v)))];
    msg(listos === vs.length ? 'ok' : 'info', `Se aplicó a ${vs.length} vano${vs.length === 1 ? '' : 's'}. ${listos === vs.length ? 'Todos quedaron listos y ya entran a la cotización.' : `${vs.length - listos} aún tiene${vs.length - listos === 1 ? '' : 'n'} pendiente: ${esc(quedan.join(', '))}.`}`);
    setTimeout(() => { if ($('msg').querySelector('.ok')) msg(); }, 5000);
  }

  // ---- detalle de un vano (completar uno por uno) ----
  function hDetalle() {
    const v = D().vanos.find(x => x.id === hoja.id); if (!v) return '';
    const ts = tiposPara(v), t = M.tipDe(v.tip), fl = faltas(v), r = calc(v);
    let s = `<div class="hcab"><div class="htit"><small>${esc(zonaDe(v.zona).nombre)}${v.ubic ? ' · ' + esc(v.ubic) : ''}</small><b><span class="cod">${esc(v.codigo)}</span> ${esc(catTxt(v))} · ${esc(medTxt(v))} cm${(+v.cant || 1) > 1 ? ' × ' + v.cant : ''}</b></div><button type="button" class="hcerrar" data-acc="hoja-cerrar" aria-label="Cerrar">×</button></div>`;
    s += `<div class="plano">${M.plano(v, r.err ? { t: null, geo: r.geo } : r, { nombre: QC(v.cat).n })}</div>`;
    s += `<span class="lbl2">Sistema</span><div class="sist">${ts.map(x => `<button type="button" data-acc="d-tip" data-id="${esc(x.id)}" aria-pressed="${v.tip === x.id}">${M.icono(x)}<span>${esc(x.nombre)}</span></button>`).join('')}</div>`;
    if (esIrregular(v) && !QC(v.cat).material) s += `<p class="aviso-amb">Forma irregular: se cotiza el ${v.cat === 'pelicula' ? 'la película' : 'vidrio'}. Marco o aluminio curvo/inclinado, como línea adicional en la cotización.</p>`;
    if (t) {
      if (t.perfiles.length) s += `<span class="lbl2">Color del aluminio</span><div class="colores">${['BM', 'NE', 'MD', 'NA'].map(c => `<button type="button" data-acc="d-color" data-c="${c}" aria-pressed="${v.color === c}" ${M.coloresDe(t).includes(c) ? '' : 'disabled'}><span style="background:${swatch[c]}"></span>${esc(COLN[c].split(' /')[0])}</button>`).join('')}</div>`;
      const mat = M.materialDe(t);
      s += `<label class="lbl2" for="dVid">${v.cat === 'espejo' ? 'Espejo' : esc(mat)}</label><select id="dVid" data-d="vidrio" class="sel-g"><option value="">Escoger…</option>${materialesPara(v, t).map(i => `<option value="${esc(i.codigo)}" ${v.vidrio === i.codigo ? 'selected' : ''}>${esc(i.descripcion)}${i.precio_venta == null ? ' (sin precio)' : ''}</option>`).join('')}</select>`;
      s += `<label class="chk"><input type="checkbox" data-d="inst" ${v.inst ? 'checked' : ''}> Con instalación</label>`;
    }
    s += `<label class="lbl2" for="dNotas">Notas para el taller</label><textarea id="dNotas" data-d="notas" rows="2" maxlength="500" class="sel-g">${esc(v.notas || '')}</textarea>`;
    if (fl.length) s += `<p class="aviso-amb">Falta: ${esc(fl.join(', '))}</p>`;
    else if (!r.err) {
      s += `<div class="kpis"><div class="kpi"><b>${cop(r.venta)}</b><span>Precio${(+v.cant || 1) > 1 ? ' de los ' + v.cant : ''}</span></div><div class="kpi"><b>${num(r.m2vano)}</b><span>m² de vano</span></div>${esAdmin && r.costo != null ? `<div class="kpi admin"><b>${cop(r.costo)}</b><span>Costo material</span></div>` : ''}</div>`;
      if (r.faltan.length) s += `<p class="aviso-amb">Falta en el inventario: ${esc([...new Set(r.faltan)].join(', '))}</p>`;
      s += despieceVano(r, v);
    } else s += `<p class="aviso-amb">${esc(r.err)}</p>`;
    s += `<div class="hpie fila"><button type="button" class="btn" data-acc="d-medidas">Editar medidas</button><button type="button" class="btn" data-acc="d-duplicar">Duplicar</button><button type="button" class="btn peligro" data-acc="d-borrar">Borrar</button></div>`;
    return s;
  }

  // ---- datos de la obra ----
  function hDatos() {
    const puedeBorrar = esAdmin || P.creado_por === perfil.id;
    return `<div class="hcab"><div class="htit"><b>Datos de la obra</b><small>Así sale en la cotización</small></div><button type="button" class="hcerrar" data-acc="hoja-cerrar" aria-label="Cerrar">×</button></div>
      <div class="campo"><label for="fNombre">Nombre de la obra</label><input id="fNombre" data-f="nombre" value="${esc(P.nombre)}" maxlength="120"></div>
      <div class="grid2"><div class="campo"><label for="fCliente">Cliente</label><input id="fCliente" data-f="cliente" value="${esc(P.cliente || '')}" maxlength="120"></div>
       <div class="campo"><label for="fTel">Teléfono</label><input id="fTel" data-f="telefono" value="${esc(P.telefono || '')}" maxlength="40" inputmode="tel"></div></div>
      <div class="campo"><label for="fDir">Dirección</label><input id="fDir" data-f="direccion" value="${esc(P.direccion || '')}" maxlength="200"></div>
      <div class="campo"><label for="fEstado">Estado</label><select id="fEstado" data-f="estado">${Object.entries(ESTADOS).map(([k, t]) => `<option value="${k}" ${P.estado === k ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
      ${puedeBorrar ? `<details class="bloque"><summary>Borrar proyecto</summary><p class="ayuda">Se borran también sus cotizaciones emitidas. No se puede deshacer.</p><button class="btn peligro" type="button" data-acc="borrar-proy">Borrar este proyecto</button></details>` : ''}`;
  }
  // ---- zona: renombrar, mover, quitar ----
  function hZona() {
    const z = D().zonas.find(x => x.id === hoja.id); if (!z) return '';
    const i = D().zonas.indexOf(z), n = vanosDeZona(z).length;
    return `<div class="hcab"><div class="htit"><b>Zona</b><small>${n} vano${n === 1 ? '' : 's'}</small></div><button type="button" class="hcerrar" data-acc="hoja-cerrar" aria-label="Cerrar">×</button></div>
      <div class="campo"><label for="zNom">Nombre</label><input id="zNom" data-z="nombre" value="${esc(z.nombre)}" maxlength="60" placeholder="Ej.: Piso 2, Fachada norte, Baños"></div>
      <div class="hpie fila"><button type="button" class="btn" data-acc="z-sube" ${i ? '' : 'disabled'}>↑ Subir</button><button type="button" class="btn" data-acc="z-baja" ${i < D().zonas.length - 1 ? '' : 'disabled'}>↓ Bajar</button><button type="button" class="btn peligro" data-acc="z-quitar" ${n || D().zonas.length < 2 ? 'disabled' : ''}>Quitar zona</button></div>
      ${n ? '<p class="ayuda">Para quitarla, primero mueva o borre sus vanos.</p>' : ''}<button type="button" class="btn pri ancho" data-acc="hoja-cerrar">Listo</button>`;
  }

  // ---- pinta la ventana de encima ----
  function pintarHoja() {
    const cont = $('hoja');
    if (!hoja) { cont.classList.remove('on'); cont.innerHTML = ''; document.body.classList.remove('con-hoja'); return; }
    const html = hoja.tipo === 'rapido' ? hRapido() : hoja.tipo === 'aplicar' ? hAplicar() : hoja.tipo === 'detalle' ? hDetalle() : hoja.tipo === 'zona' ? hZona() : hDatos();
    const caja = cont.querySelector('.hoja-caja'), scroll = caja ? caja.scrollTop : 0;
    const enfocado = document.activeElement && cont.contains(document.activeElement) && document.activeElement.matches('input,textarea') ? document.activeElement.getAttribute('data-r') || document.activeElement.id : null;
    cont.innerHTML = `<div class="hoja-fondo" data-acc="hoja-cerrar"></div><div class="hoja-caja ${hoja.tipo}" role="dialog" aria-modal="true" aria-label="${hoja.tipo === 'rapido' ? 'Vano' : 'Opciones'}"><span class="asa" aria-hidden="true"></span>${html}</div>`;
    cont.classList.add('on'); document.body.classList.add('con-hoja');
    const nc = cont.querySelector('.hoja-caja'); nc.scrollTop = scroll;
    if (enfocado) { const el = cont.querySelector(`[data-r="${enfocado}"]`) || document.getElementById(enfocado); if (el) { el.focus(); const l = el.value.length; try { el.setSelectionRange(l, l); } catch (_) {} } }
  }

  // ================= COTIZAR =================
  function vCotizar() {
    const pend = pendientes();
    let h = '';
    if (pend.length) h += `<div class="aviso info">${pend.length} vano${pend.length === 1 ? '' : 's'} con datos pendientes no entra${pend.length === 1 ? '' : 'n'} en la cotización hasta completarlo${pend.length === 1 ? '' : 's'}. <button type="button" class="lnk" data-acc="ir-completar">Completar →</button></div>`;
    h += vCotizacion();
    if (D().vanos.length) h += `<details class="bloque" style="margin-bottom:16px"><summary>Material y cortes (despiece)</summary>${vResumen()}</details>`;
    return h;
  }

  function despieceVano(r, v) {
    const q = Math.max(1, +v.cant || 1);
    let h = '';
    if (r.perf.length) h += `<details class="bloque" open><summary>Perfilería (${num(r.ml, 2)} m)</summary><div class="scroll"><table class="t"><thead><tr><th>Pieza</th><th>Referencia</th><th class="n">Cant.</th><th class="n">Largo</th><th class="n">Corte</th></tr></thead><tbody>${r.perf.map(p => `<tr><td>${esc(p.pieza)}</td><td>${p.it ? `<span class="cod">${esc(p.it.codigo)}</span>` : '<span style="color:var(--red)">no está</span>'}</td><td class="n">${p.cant}</td><td class="n">${cm(p.largo)} cm</td><td class="n">${esc(p.corte)}°</td></tr>`).join('')}</tbody></table></div></details>`;
    if (r.vid.length) h += `<details class="bloque" open><summary>${esc(M.materialDe(r.t))} (${num(r.m2vid)} m²)</summary><div class="scroll"><table class="t"><thead><tr><th>Pieza</th><th class="n">Cant.</th><th class="n">Ancho</th><th class="n">Alto</th><th class="n">m²</th></tr></thead><tbody>${r.vid.map(g => `<tr><td>${esc(g.nombre)}</td><td class="n">${g.cant}</td><td class="n">${cm(g.w)} cm</td><td class="n">${cm(g.h)} cm</td><td class="n">${num(g.m2)}</td></tr>`).join('')}</tbody></table></div></details>`;
    if (r.acc.length) h += `<details class="bloque"><summary>Accesorios</summary><div class="scroll"><table class="t"><thead><tr><th>Accesorio</th><th>Referencia</th><th class="n">Cant.</th></tr></thead><tbody>${r.acc.map(a => `<tr><td>${esc(a.nombre)}</td><td>${a.it ? `<span class="cod">${esc(a.it.codigo)}</span>` : '<span style="color:var(--red)">no está</span>'}</td><td class="n">${num(a.cant, a.it && a.it.unidad === 'm' ? 2 : 0)} ${a.it ? esc(a.it.unidad === 'm' ? 'm' : '') : ''}</td></tr>`).join('')}</tbody></table></div></details>`;
    if (q > 1) h += `<p class="ayuda">Cantidades para los ${q} vanos iguales.</p>`;
    if (r.t && r.t.nota) h += `<p class="ayuda">${esc(r.t.nota)}</p>`;
    return h;
  }
  function agregados() {
    const perf = new Map(), vid = new Map(), acc = new Map(), probs = [];
    let venta = 0, costo = 0, m2vano = 0, ml = 0, m2vid = 0, n = 0;
    for (const v of D().vanos) {
      if (faltas(v).length) continue;
      const r = calc(v); n += +v.cant || 1;
      if (r.err) { probs.push(`${v.codigo}: ${r.err}`); continue; }
      if (r.faltan.length) probs.push(`${v.codigo}: falta ${[...new Set(r.faltan)].join(', ')}`);
      venta += r.venta; costo += r.costo || 0; m2vano += r.m2vano; ml += r.ml; m2vid += r.m2vid;
      for (const p of r.perf) { if (!p.it) continue; const a = perf.get(p.it.codigo) || { it: p.it, ml: 0, piezas: 0 }; a.ml += p.ml; a.piezas += p.cant; perf.set(p.it.codigo, a); }
      for (const g of r.vid) { const it = M.byCode[v.vidrio]; if (!it) continue; const a = vid.get(it.codigo) || { it, m2: 0, piezas: [] }; a.m2 += g.m2; a.piezas.push({ v: v.codigo, n: g.nombre, cant: g.cant, w: g.w, h: g.h }); vid.set(it.codigo, a); }
      for (const x of r.acc) { if (!x.it) continue; const a = acc.get(x.it.codigo) || { it: x.it, cant: 0 }; a.cant += x.cant; acc.set(x.it.codigo, a); }
    }
    return { perf, vid, acc, probs, venta, costo, m2vano, ml, m2vid, n, tiras: M.optimizar(D().vanos.filter(v => !faltas(v).length)) };
  }
  function vResumen() {
    if (!D().vanos.length) return `<section class="panel"><h2>Despiece</h2><div class="vacio-proy">Primero agregue vanos.</div></section>`;
    const A = agregados(), L = +PR.largo_tira_mm;
    const tiraCosto = A.tiras.reduce((s, t) => s + (t.costo || 0), 0);
    let h = `<section class="panel"><h2>Despiece del proyecto</h2><p class="ayuda">Todo el material de los ${A.n} vanos, para comprar y cortar.</p>
      <div class="kpis"><div class="kpi"><b>${A.n}</b><span>vanos</span></div><div class="kpi"><b>${num(A.m2vano)}</b><span>m² de vano</span></div><div class="kpi"><b>${num(A.ml, 1)}</b><span>m de aluminio</span></div><div class="kpi"><b>${A.tiras.reduce((s, t) => s + t.n, 0)}</b><span>tiras de ${cm(L) / 100} m</span></div><div class="kpi"><b>${num(A.m2vid)}</b><span>m² de vidrio</span></div><div class="kpi"><b>${cop(A.venta)}</b><span>precio total</span></div>
      ${esAdmin && C.conCostos ? `<div class="kpi admin"><b>${cop(A.costo)}</b><span>costo de material</span></div><div class="kpi admin"><b>${A.costo > 0 ? Math.round((A.venta - A.costo) / A.costo * 100) + ' %' : '—'}</b><span>margen sobre costo</span></div>` : ''}</div>
      ${A.probs.length ? `<div class="aviso err"><b>Revise:</b><br>${A.probs.map(esc).join('<br>')}</div>` : ''}`;
    if (A.tiras.length) {
      h += `<details class="bloque" open><summary>Aluminio: tiras a comprar y cortes</summary><p class="ayuda">Tiras de ${cm(L)} cm, ${cm(PR.corte_sierra_mm)} cm de pérdida por corte de sierra. Las rayas son el retazo que sobra.</p><div class="scroll"><table class="t"><thead><tr><th>Referencia</th><th class="n">m usados</th><th class="n">Tiras</th><th class="n">Desperdicio</th>${esAdmin && C.conCostos ? '<th class="n">Costo tiras</th>' : ''}<th style="min-width:200px">Cortes</th></tr></thead><tbody>`;
      for (const t of A.tiras) {
        h += `<tr><td><span class="cod">${esc(t.codigo)}</span><br><small>${esc(t.it.descripcion)}</small></td><td class="n">${num(t.usado / 1000, 2)}</td><td class="n"><b>${t.n}</b></td><td class="n">${Math.round(t.desp * 100)} %</td>${esAdmin && C.conCostos ? `<td class="n">${cop(t.costo)}</td>` : ''}<td>${t.bars.map(b => `<div class="tira" title="${b.cuts.map(c => cm(c.l) + ' cm (' + c.v + ')').join(' · ')}">${b.cuts.map(c => `<i style="width:${c.l / L * 100}%"></i>`).join('')}</div>`).join('')}${t.largas.length ? `<small style="color:var(--red)">${t.largas.length} pieza(s) más largas que la tira</small>` : ''}</td></tr>`;
      }
      h += `</tbody>${esAdmin && C.conCostos ? `<tfoot><tr><td colspan="4">Costo comprando tiras completas</td><td class="n">${cop(tiraCosto)}</td><td></td></tr></tfoot>` : ''}</table></div></details>`;
    }
    if (A.vid.size) {
      h += `<details class="bloque" open><summary>Vidrio y película por tipo</summary><div class="scroll"><table class="t"><thead><tr><th>Material</th><th class="n">m²</th><th>Piezas (ancho × alto)</th></tr></thead><tbody>`;
      for (const a of A.vid.values()) h += `<tr><td><span class="cod">${esc(a.it.codigo)}</span><br><small>${esc(a.it.descripcion)}</small></td><td class="n"><b>${num(a.m2)}</b></td><td style="font-size:13px">${a.piezas.map(p => `${p.cant} × ${cm(p.w)} × ${cm(p.h)} cm <small style="color:var(--muted)">(${esc(p.v)})</small>`).join('<br>')}</td></tr>`;
      h += `</tbody></table></div><p class="ayuda">Para acomodar estas piezas en láminas, use el <a href="/cortes">Optimizador de cortes</a>.</p></details>`;
    }
    if (A.acc.size) {
      h += `<details class="bloque"><summary>Accesorios</summary><div class="scroll"><table class="t"><thead><tr><th>Accesorio</th><th class="n">Cant.</th></tr></thead><tbody>`;
      for (const a of A.acc.values()) h += `<tr><td><span class="cod">${esc(a.it.codigo)}</span> ${esc(a.it.descripcion)}</td><td class="n">${num(a.cant, a.it.unidad === 'm' ? 2 : 0)} ${a.it.unidad === 'm' ? 'm' : 'und'}</td></tr>`;
      h += `</tbody></table></div></details>`;
    }
    h += `<p style="margin-top:14px"><button class="btn" type="button" data-acc="csv">Descargar lista de material (CSV)</button></p></section>`;
    return h;
  }
  function descargarCSV() {
    const A = agregados(), f = [['Tipo', 'Código', 'Descripción', 'Cantidad', 'Unidad', 'Detalle']];
    for (const t of A.tiras) f.push(['Aluminio', t.codigo, t.it.descripcion, t.n, 'tiras', num(t.usado / 1000, 2) + ' m usados']);
    for (const a of A.vid.values()) f.push(['Vidrio', a.it.codigo, a.it.descripcion, num(a.m2), 'm²', a.piezas.map(p => `${p.cant}x ${cm(p.w)}x${cm(p.h)} cm (${p.v})`).join('; ')]);
    for (const a of A.acc.values()) f.push(['Accesorio', a.it.codigo, a.it.descripcion, num(a.cant, a.it.unidad === 'm' ? 2 : 0), a.it.unidad, '']);
    const csv = '﻿' + f.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\r\n');
    bajar(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `Material ${nombreArchivo(P.nombre)}.csv`);
  }
  const nombreArchivo = s => String(s || 'proyecto').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w .-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  function bajar(blob, nombre) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000); }

  // ---------- 5. cotización ----------
  const ivaPct = () => +PR.iva || 0.19;
  function cot() {
    const c = D().cot;
    return {
      iva: !!c.iva, desc: Math.max(0, Math.min(100, +c.desc || 0)),
      validez: c.validez ?? PR.validez_dias ?? 15, entrega: c.entrega ?? PR.tiempo_entrega ?? '', pago: c.pago ?? PR.forma_pago ?? '', cond: c.cond ?? PR.condiciones ?? '', obs: c.obs ?? '',
      excluidos: Array.isArray(c.excluidos) ? c.excluidos : [], extras: Array.isArray(c.extras) ? c.extras : [],
    };
  }
  function lineasCot() {
    const c = cot(), lin = [], probs = [];
    let costo = 0;
    for (const z of D().zonas) for (const v of vanosDeZona(z)) {
      if (faltas(v).length) continue;
      const r = calc(v), incl = !c.excluidos.includes(v.id), q = Math.max(1, +v.cant || 1);
      const unit = r.err ? 0 : Math.round(r.venta / q);
      if (incl && r.err) probs.push(`${v.codigo}: ${r.err}`);
      if (incl && !r.err && r.faltan.length) probs.push(`${v.codigo}: falta ${[...new Set(r.faltan)].join(', ')}`);
      if (incl && r.costo != null) costo += r.costo;
      lin.push({ v, r, incl, cant: q, unit, total: unit * q, zona: z.nombre });
    }
    const extras = c.extras.map(x => ({ x, cant: Math.max(0, +x.cant || 0), unit: Math.round(+x.valor || 0) })).map(e => ({ ...e, total: e.cant * e.unit }));
    const subtotal = lin.filter(l => l.incl).reduce((s, l) => s + l.total, 0) + extras.reduce((s, e) => s + e.total, 0);
    const descuento = Math.round(subtotal * c.desc / 100), baseImp = subtotal - descuento, iva = c.iva ? Math.round(baseImp * ivaPct()) : 0;
    return { c, lin, extras, subtotal, descuento, baseImp, iva, total: baseImp + iva, probs, costo };
  }
  function vCotizacion() {
    if (!D().vanos.length && !cot().extras.length) return `<section class="panel"><h2>Cotización</h2><div class="vacio-proy">Primero agregue vanos.</div></section>`;
    const L = lineasCot(), c = L.c;
    const sinDefinir = C.parametros.filter(p => p.por_definir && ['mano_obra_m2', 'instalacion_m2', 'empresa_nit', 'forma_pago', 'tiempo_entrega', 'condiciones'].includes(p.clave));
    let h = `<section class="panel"><h2>Cotización</h2><p class="ayuda">Precios del inventario actual. Al emitirla queda guardada con número y en PDF; si después cambia algo, se emite una nueva.</p>
      ${sinDefinir.length ? `<div class="aviso info">Aún sin definir por Vimocol: ${sinDefinir.map(p => esc(p.etiqueta)).join(', ')}.${esAdmin ? ' Puede definirlos en <a href="/configuracion">Configuración</a>.' : ' El administrador los define en Configuración.'} Mientras tanto, agregue mano de obra o instalación como líneas adicionales si hace falta.</div>` : ''}
      <div class="scroll"><table class="t cot-lin"><thead><tr><th></th><th>Vano</th><th class="n">Cant.</th><th class="n">Valor unit.</th><th class="n">Total</th></tr></thead><tbody>`;
    for (const l of L.lin) h += `<tr style="${l.incl ? '' : 'opacity:.45'}"><td class="chk-c"><input type="checkbox" aria-label="Incluir ${esc(l.v.codigo)}" data-c="incl" data-id="${l.v.id}" ${l.incl ? 'checked' : ''}></td><td><b>${esc(l.v.codigo)}</b> · ${esc(l.zona)}${l.v.ubic ? ' · ' + esc(l.v.ubic) : ''}<br><small style="color:var(--ink-soft)">${esc(M.descripcion(l.v))}</small></td><td class="n">${l.cant}</td><td class="n">${l.r.err ? '—' : cop(l.unit)}</td><td class="n"><b>${l.r.err ? '—' : cop(l.total)}</b></td></tr>`;
    h += `</tbody></table></div>
      <details class="bloque" ${L.extras.length ? 'open' : ''}><summary>Líneas adicionales (${L.extras.length})</summary><p class="ayuda" style="margin-top:0">Transporte, desmonte, mano de obra, andamios… con su valor sin IVA.</p>
       <div class="scroll"><table class="t cot-lin"><thead><tr><th>Descripción</th><th class="n" style="width:90px">Cant.</th><th class="n" style="width:150px">Valor unit.</th><th class="n">Total</th><th></th></tr></thead><tbody>
       ${L.extras.map(e => `<tr><td><input data-c="ex-desc" data-id="${e.x.id}" value="${esc(e.x.desc || '')}" maxlength="160" aria-label="Descripción"></td><td><input data-c="ex-cant" data-id="${e.x.id}" value="${esc(e.x.cant ?? 1)}" inputmode="decimal" aria-label="Cantidad"></td><td><input data-c="ex-valor" data-id="${e.x.id}" value="${esc(e.x.valor ?? '')}" inputmode="numeric" aria-label="Valor unitario"></td><td class="n" data-extot="${e.x.id}">${cop(e.total)}</td><td><button class="btn chico peligro" type="button" data-acc="ex-borrar" data-id="${e.x.id}" aria-label="Quitar línea">×</button></td></tr>`).join('')}
       </tbody></table></div><button class="btn chico" type="button" data-acc="ex-nuevo">+ Agregar línea</button></details>
      <div class="grid2" style="margin-top:14px">
       <div>
        <label class="chk"><input type="checkbox" data-c="iva" ${c.iva ? 'checked' : ''}> Incluir IVA (${Math.round(ivaPct() * 100)} %)</label>
        <div class="campo"><label for="cDesc">Descuento</label><div class="unidad" data-u="%"><input id="cDesc" data-c="desc" inputmode="decimal" value="${c.desc || ''}" placeholder="0"></div></div>
        <div class="campo"><label for="cVal">Validez (días)</label><input id="cVal" data-c="validez" inputmode="numeric" value="${esc(c.validez)}"></div>
       </div>
       <div id="totales">${totalesHtml(L)}</div>
      </div>
      <div class="grid2">
       <div class="campo"><label for="cEnt">Tiempo de entrega</label><input id="cEnt" data-c="entrega" value="${esc(c.entrega)}" maxlength="160" placeholder="Ej.: 15 días hábiles después del anticipo"></div>
       <div class="campo"><label for="cPago">Forma de pago</label><input id="cPago" data-c="pago" value="${esc(c.pago)}" maxlength="160" placeholder="Ej.: 50 % anticipo, 50 % contra entrega"></div>
      </div>
      <div class="campo"><label for="cCond">Condiciones</label><textarea id="cCond" data-c="cond" rows="3" maxlength="1500">${esc(c.cond)}</textarea></div>
      <div class="campo"><label for="cObs">Observaciones para este cliente</label><textarea id="cObs" data-c="obs" rows="2" maxlength="800">${esc(c.obs)}</textarea></div>
      ${L.probs.length ? `<div class="aviso err"><b>Antes de emitir, revise:</b><br>${L.probs.map(esc).join('<br>')}</div>` : ''}
      <div id="adminCot">${adminCotHtml(L)}</div>
      <p style="margin:16px 0 0"><button class="btn pri" type="button" data-acc="emitir" ${L.probs.length ? 'disabled' : ''}>Emitir cotización y descargar PDF</button></p>
    </section>
    <section class="panel"><h2 style="font-size:20px">Cotizaciones emitidas</h2><div id="emitidas"><p class="ayuda">Cargando…</p></div></section>`;
    return h;
  }
  function totalesHtml(L) {
    return `<div class="totales"><div><span>Subtotal</span><b>${cop(L.subtotal)}</b></div>${L.descuento ? `<div><span>Descuento ${L.c.desc} %</span><b>−${cop(L.descuento)}</b></div>` : ''}${L.c.iva ? `<div><span>IVA ${Math.round(ivaPct() * 100)} %</span><b>${cop(L.iva)}</b></div>` : ''}<div class="gran"><span>Total</span><span>${cop(L.total)}</span></div></div>`;
  }
  function adminCotHtml(L) {
    if (!esAdmin || !C.conCostos) return '';
    const m = L.costo > 0 ? (L.baseImp - L.costo) / L.costo : null;
    return `<div class="adminbox"><b>Solo administradores</b> · Costo de material de los vanos incluidos: <b>${cop(L.costo)}</b> · Margen sobre costo (sin IVA): <b>${m == null ? '—' : Math.round(m * 100) + ' %'}</b>. No incluye mano de obra ni líneas adicionales. Esto no sale en el PDF.</div>`;
  }
  function refrescarCot() { const L = lineasCot(); if ($('totales')) $('totales').innerHTML = totalesHtml(L); if ($('adminCot')) $('adminCot').innerHTML = adminCotHtml(L); for (const e of L.extras) { const td = document.querySelector(`[data-extot="${e.x.id}"]`); if (td) td.textContent = cop(e.total); } cabecera(); }

  let emitidas = [], nombresEq = new Map();
  async function cargarEmitidas() {
    const [r, rp] = await Promise.all([
      sb.from('cotizaciones').select('id,numero,estado,total,creado,creado_por').eq('proyecto_id', pid).order('creado', { ascending: false }),
      sb.from('perfiles').select('id,nombre'),
    ]);
    if (!$('emitidas')) return;
    if (r.error) { $('emitidas').innerHTML = `<p class="ayuda">${navigator.onLine ? 'No se pudieron cargar.' : 'Sin conexión.'}</p>`; return; }
    emitidas = r.data; nombresEq = new Map((rp.data || []).map(x => [x.id, x.nombre]));
    pintarEmitidas();
  }
  function pintarEmitidas() {
    if (!$('emitidas')) return;
    if (!emitidas.length) { $('emitidas').innerHTML = '<p class="ayuda">Todavía no se ha emitido ninguna cotización de este proyecto.</p>'; return; }
    $('emitidas').innerHTML = `<ul class="emitidas">${emitidas.map(c => `<li><div><b>${esc(c.numero)}</b> · ${cop(c.total)}<br><small style="color:var(--muted)">${new Date(c.creado).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' })}${nombresEq.get(c.creado_por) ? ' · ' + esc(nombresEq.get(c.creado_por)) : ''}</small></div>
      <select aria-label="Estado de ${esc(c.numero)}" data-cotest="${c.id}">${Object.entries(ESTCOT).map(([k, t]) => `<option value="${k}" ${c.estado === k ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <button class="btn chico" type="button" data-acc="pdf" data-id="${c.id}">PDF</button></li>`).join('')}</ul>`;
  }

  async function emitir() {
    const L = lineasCot();
    if (L.probs.length) return;
    if (!L.lin.some(l => l.incl) && !L.extras.length) return msg('err', 'La cotización no tiene ninguna línea.');
    if (L.total <= 0) return msg('err', 'El total de la cotización es $0. Revise precios y líneas.');
    if (!navigator.onLine) return msg('err', 'Para emitir la cotización se necesita señal (el número lo da el sistema). Las medidas sí quedan guardadas.');
    modal(`<h3>Emitir cotización</h3><p>Total <b>${cop(L.total)}</b>${L.c.iva ? ' con IVA' : ''} para <b>${esc(P.cliente || 'cliente sin nombre')}</b>.</p><p class="ayuda">Queda guardada con su número y ya no se puede modificar. Si luego cambia algo, se emite una nueva.</p>${!P.cliente ? '<div class="aviso info">El proyecto no tiene nombre de cliente. Puede ponerlo en "Datos de la obra".</div>' : ''}<div class="modal-acc"><button class="btn" data-acc="cerrar">Cancelar</button><button class="btn pri" data-acc="si">Emitir y descargar PDF</button></div>`, {
      si: async b => {
        b.disabled = true; b.textContent = 'Emitiendo…';
        try {
          const datos = await armarCotizacion(L);
          const r = await sb.from('cotizaciones').insert({ proyecto_id: pid, datos, total: L.total }).select('id,numero,estado,total,creado,creado_por').single();
          if (r.error) throw r.error;
          cerrarModal();
          emitidas.unshift(r.data); pintarEmitidas();
          if (P.estado === 'medidas') { P.estado = 'cotizado'; cambio(); }
          await descargarPDF({ ...r.data, datos });
          msg('ok', `Cotización <b>${esc(r.data.numero)}</b> emitida. El PDF se descargó.`);
        } catch (e) { b.disabled = false; b.textContent = 'Emitir y descargar PDF'; msg('err', 'No se pudo emitir: ' + esc(e.message || e)); cerrarModal(); }
      },
    });
  }
  // Copia fija de la cotización: SIN costos. Lleva los planos ya dibujados para que el PDF salga igual siempre.
  async function armarCotizacion(L) {
    const lineas = [];
    let i = 0;
    for (const l of L.lin) if (l.incl) lineas.push({ item: ++i, codigo: l.v.codigo, zona: l.zona, ubic: l.v.ubic || '', descripcion: M.descripcion(l.v), notas: '', cant: l.cant, unit: l.unit, total: l.total, plano: M.plano(l.v, l.r, { sinTitulo: true }) });
    for (const e of L.extras) lineas.push({ item: ++i, codigo: '', zona: '', ubic: '', descripcion: e.x.desc || 'Línea adicional', cant: e.cant, unit: e.unit, total: e.total });
    const emp = k => PR['empresa_' + k] || '';
    return {
      version: 1,
      empresa: { nombre: emp('nombre') || 'Comercializadora Vimocol', nit: emp('nit'), direccion: emp('direccion'), telefonos: emp('telefonos'), correo: emp('correo') },
      proyecto: { nombre: P.nombre || '', cliente: P.cliente || '', telefono: P.telefono || '', direccion: P.direccion || '' },
      lineas, subtotal: L.subtotal, descuento_pct: L.c.desc, descuento: L.descuento, base: L.baseImp, iva_incluido: L.c.iva, iva_pct: ivaPct(), iva: L.iva, total: L.total,
      validez_dias: +L.c.validez || null, tiempo_entrega: L.c.entrega, forma_pago: L.c.pago, condiciones: L.c.cond, observaciones: L.c.obs,
      elaboro: perfil.nombre || perfil.correo,
    };
  }
  async function descargarPDF(fila) {
    let f = fila;
    if (!f.datos) { const r = await sb.from('cotizaciones').select('*').eq('id', fila.id).single(); if (r.error) return msg('err', 'No se pudo abrir la cotización: ' + esc(r.error.message)); f = r.data; }
    const doc = await window.VM.cotizacionPDF(f);
    bajar(doc.output('blob'), `Cotizacion ${f.numero} ${nombreArchivo(f.datos.proyecto.cliente || f.datos.proyecto.nombre)}.pdf`);
  }

  function dosToques(b, fn) {
    if (b.dataset.seguro) { fn(); return; }
    const t = b.textContent; b.dataset.seguro = '1'; b.textContent = '¿Seguro? Toque otra vez';
    setTimeout(() => { if (b.isConnected) { delete b.dataset.seguro; b.textContent = t; } }, 3500);
  }


  // ---- borrar un vano, con opción de deshacer ----
  let borrado = null;
  function borrarVano(id) {
    const i = D().vanos.findIndex(x => x.id === id); if (i < 0) return;
    borrado = { v: D().vanos[i], i };
    D().vanos.splice(i, 1); sel.delete(id); if (reciente === id) reciente = null;
    hoja = null; cambio(); pintar();
    msg('ok', `Vano <b>${esc(borrado.v.codigo)}</b> borrado. <button type="button" class="lnk" data-acc="deshacer-borrar">Deshacer</button>`);
    const este = borrado; setTimeout(() => { if (borrado === este) { borrado = null; if ($('msg').querySelector('[data-acc="deshacer-borrar"]')) msg(); } }, 8000);
  }
  function duplicarVano(id) {
    const x = D().vanos.find(y => y.id === id); if (!x) return null;
    const c = clon(x); c.id = uid(); c.codigo = siguienteCodigo(c.cat);
    D().vanos.splice(D().vanos.indexOf(x) + 1, 0, c); reciente = c.id; cambio();
    return c;
  }

  // ================= eventos =================
  function cerrarHoja() {
    if (hoja && hoja.tipo === 'rapido' && hoja.nuevo && Object.values(hoja.buf).some(x => x) && !hoja.descartar) {
      hoja.descartar = true; hoja.aviso = 'Hay medidas sin guardar. Toque × otra vez para descartarlas.'; pintarHoja(); return;
    }
    hoja = null; pintar();
  }
  function puntoLienzo(e) {
    const svg = document.getElementById('lienzo'); if (!svg) return null;
    const r = svg.getBoundingClientRect(), vbw = GW * GS + 20, vbh = GH * GS + 20, k = r.width / vbw;
    const x = (e.clientX - r.left) / k, y = (e.clientY - r.top) / k;
    if (x < 0 || y < 0 || x > vbw || y > vbh * (r.height / k > vbh ? 1 : 1)) return null;
    return [Math.max(0, Math.min(GW, Math.round((x - 10) / GS))), Math.max(0, Math.min(GH, Math.round((y - 10) / GS)))];
  }
  document.addEventListener('click', async e => {
    if (!e.target.closest('#vista, #hoja, #msg')) return;
    const b = e.target.closest('[data-acc]'); if (!b || b.disabled) return;
    const a = b.dataset.acc, id = b.dataset.id, h = hoja, v = h && h.v;
    const vano = () => D().vanos.find(x => x.id === (id || (h && h.id)));
    switch (a) {
      // ---- medir ----
      case 'zona-tog': abiertas.has(id) ? abiertas.delete(id) : abiertas.add(id); zonaActiva = id; pintar(); break;
      case 'zona-menu': hoja = { tipo: 'zona', id }; pintarHoja(); break;
      case 'zona-nueva': { const z = { id: uid(), nombre: 'Zona ' + (D().zonas.length + 1) }; D().zonas.push(z); abiertas.add(z.id); zonaActiva = z.id; cambio(); hoja = { tipo: 'zona', id: z.id }; pintar(); const el = $('zNom'); if (el) { el.focus(); el.select(); } break; }
      case 'vano-nuevo': zonaActiva = b.dataset.zona || zonaActiva; abiertas.add(zonaActiva); msg(); abrirRapido(zonaActiva); break;
      case 'medir-editar': msg(); abrirRapido(null, id); break;
      case 'hoja-cerrar': cerrarHoja(); break;
      // ---- hoja rápida ----
      case 'r-cat': { const c = b.dataset.cat; if (v.cat === c) break; const auto = h.nuevo && v.codigo === siguienteCodigo(v.cat); v.cat = c; if (auto) v.codigo = siguienteCodigo(c); if (QC(c).hojas && !Array.isArray(v.paneles)) { v.N = 2; v.paneles = ['F', 'C']; } h.aviso = null; pintarHoja(); break; }
      case 'r-forma': if (b.dataset.f === 'rect') { v.forma = 'rect'; h.sub = 'medidas'; } else h.sub = 'formas'; h.campo = camposHoja()[0] || null; aplicarBuf(); pintarHoja(); break;
      case 'r-shape': { const f = b.dataset.f; if (v.forma !== f) { v.forma = f; v.fm = {}; for (const k of Object.keys(h.buf)) if (/^(f_|L|F|diag)/.test(k)) delete h.buf[k]; } h.sub = f === 'libre' ? 'dibujar' : 'forma'; h.campo = camposHoja()[0] || null; aplicarBuf(); pintarHoja(); break; }
      case 'r-campo': h.campo = b.dataset.k; h.reemplazar = !!h.buf[h.campo]; pintarHoja(); break;
      case 'r-tres': h.tres = !h.tres; if (!h.tres) { ['a1', 'a2', 'h1', 'h2'].forEach(k => delete h.buf[k]); } h.campo = 'a0'; aplicarBuf(); pintarHoja(); break;
      case 'r-hoja': { const p = paneles(v).slice(), i = +b.dataset.i; p[i] = p[i] === 'F' ? 'C' : 'F'; v.paneles = p; v.N = p.length; pintarHoja(); break; }
      case 'r-hmas': { const p = paneles(v).slice(); if (p.length >= 6) break; p.push(p[p.length - 1] === 'C' ? 'F' : 'C'); v.paneles = p; v.N = p.length; pintarHoja(); break; }
      case 'r-hmenos': { const p = paneles(v).slice(); if (p.length < 2) break; p.pop(); v.paneles = p; v.N = p.length; pintarHoja(); break; }
      case 'r-cant': v.cant = Math.max(1, Math.min(999, (+v.cant || 1) + +b.dataset.d)); pintarHoja(); break;
      case 'r-ubic': v.ubic = v.ubic === b.dataset.u ? '' : b.dataset.u; pintarHoja(); break;
      case 'r-ubictxt': h.ubicTxt = !h.ubicTxt; pintarHoja(); if (h.ubicTxt) { const el = document.querySelector('[data-r="ubic"]'); if (el) el.focus(); } break;
      case 'r-nota': h.notaTxt = !h.notaTxt; pintarHoja(); if (h.notaTxt) { const el = document.querySelector('[data-r="notas"]'); if (el) el.focus(); } break;
      case 'tecla': h.aviso = null; h.descartar = false; teclado(b.dataset.k); break;
      case 'r-sig': siguienteCampo(); break;
      case 'r-guardar': guardarRapido(!!b.dataset.otro); break;
      case 'r-borrar': dosToques(b, () => borrarVano(v.id)); break;
      case 'r-duplicar': { const c = duplicarVano(v.id); if (!c) break; hoja = null; pintar(); msg('ok', `Se creó ${esc(c.codigo)}, copia de ${esc(v.codigo)}.`); break; }
      case 'deshacer-borrar': if (borrado) { D().vanos.splice(Math.min(borrado.i, D().vanos.length), 0, borrado.v); reciente = borrado.v.id; borrado = null; cambio(); pintar(); msg('ok', 'Listo, el vano volvió.'); setTimeout(() => { if ($('msg').querySelector('.ok')) msg(); }, 3000); } break;
      case 'lienzo': {
        const f = v.fm; if (f.cerrada) break;
        const p = puntoLienzo(e); if (!p) break;
        const pts = f.pts || (f.pts = []);
        if (pts.length >= 3 && p[0] === pts[0][0] && p[1] === pts[0][1]) { f.cerrada = true; h.campo = camposHoja()[0]; }
        else if (!pts.some(q => q[0] === p[0] && q[1] === p[1])) pts.push(p);
        aplicarBuf(); pintarHoja(); break;
      }
      case 'd-deshacer': { const f = v.fm; if (f.cerrada) f.cerrada = false; else (f.pts || []).pop(); const n = (f.pts || []).length; for (const i of Object.keys(f.curvas || {})) if (+i >= n - 1) delete f.curvas[i]; h.campo = camposHoja()[0] || null; aplicarBuf(); pintarHoja(); break; }
      case 'd-cerrar': v.fm.cerrada = true; h.campo = camposHoja()[0]; aplicarBuf(); pintarHoja(); break;
      case 'd-limpiar': v.fm = { pts: [], curvas: {} }; for (const k of Object.keys(h.buf)) if (/^(L|F|diag)/.test(k)) delete h.buf[k]; h.campo = null; pintarHoja(); break;
      case 'd-curva': { const m = /^[LF](\d+)$/.exec(h.campo || ''); if (!m) break; const f = v.fm; f.curvas = f.curvas || {}; if (f.curvas[m[1]] != null) { delete f.curvas[m[1]]; delete h.buf['F' + m[1]]; h.campo = 'L' + m[1]; } else { f.curvas[m[1]] = 0; h.campo = 'F' + m[1]; } aplicarBuf(); pintarHoja(); break; }
      // ---- completar ----
      case 'filtro': filtro = b.dataset.f; pintar(); break;
      case 'sel': sel.has(id) ? sel.delete(id) : sel.add(id); pintar(); break;
      case 'marcar-zona': { const z = D().zonas.find(x => x.id === id); const vs = vanosDeZona(z).filter(x => filtro === 'todos' || faltas(x).length); const todos = vs.every(x => sel.has(x.id)); vs.forEach(x => todos ? sel.delete(x.id) : sel.add(x.id)); pintar(); break; }
      case 'aplicar': { const ts = tiposComunes(D().vanos.filter(x => sel.has(x.id))); hoja = { tipo: 'aplicar', tip: ts.length === 1 ? ts[0].id : null, color: null, vidrio: '', inst: '' }; pintarHoja(); break; }
      case 'ap-tip': h.tip = h.tip === id ? null : id; { const t = M.tipDe(h.tip); if (t && h.color && !M.coloresDe(t).includes(h.color)) h.color = null; if (t && h.vidrio && (M.byCode[h.vidrio] || {}).categoria !== M.materialDe(t)) h.vidrio = ''; } pintarHoja(); break;
      case 'ap-color': h.color = h.color === b.dataset.c ? null : b.dataset.c; pintarHoja(); break;
      case 'ap-inst': h.inst = b.dataset.v; pintarHoja(); break;
      case 'ap-ok': aplicar(); break;
      case 'detalle': hoja = { tipo: 'detalle', id }; pintarHoja(); break;
      case 'ir-cotizar': irTab('cotizar'); break;
      case 'ir-completar': irTab('completar'); break;
      case 'd-tip': { const x = D().vanos.find(y => y.id === h.id); const t = M.tipDe(id); x.tip = id; if (!t.perfiles.length) x.color = 'XX'; else if (x.color === 'XX') x.color = null; if (!materialesPara(x, t).some(i => i.codigo === x.vidrio)) x.vidrio = materialesPara(x, t).some(i => i.codigo === t.vidrio_def) ? t.vidrio_def : ''; cambio(); pintar(); break; }
      case 'd-color': { const x = vano(); x.color = b.dataset.c; cambio(); pintar(); break; }
      case 'd-medidas': { const x = vano(); abrirRapido(null, x.id); break; }
      case 'd-duplicar': { const x = vano(); const c = duplicarVano(x.id); hoja = { tipo: 'detalle', id: c.id }; pintar(); msg('ok', `Se creó ${esc(c.codigo)}, copia de ${esc(x.codigo)}.`); break; }
      case 'd-borrar': dosToques(b, () => borrarVano(vano().id)); break;
      // ---- zona ----
      case 'z-sube': case 'z-baja': { const zs = D().zonas, i = zs.findIndex(z => z.id === h.id), j = a === 'z-sube' ? i - 1 : i + 1; if (j < 0 || j >= zs.length) break; [zs[i], zs[j]] = [zs[j], zs[i]]; cambio(); pintar(); break; }
      case 'z-quitar': { const z = D().zonas.find(x => x.id === h.id); if (vanosDeZona(z).length || D().zonas.length < 2) break; D().zonas = D().zonas.filter(x => x !== z); abiertas.delete(z.id); if (zonaActiva === z.id) zonaActiva = D().zonas[0].id; hoja = null; cambio(); pintar(); break; }
      // ---- cotizar ----
      case 'csv': descargarCSV(); break;
      case 'ex-nuevo': D().cot.extras = cot().extras.concat([{ id: uid(), desc: '', cant: 1, valor: '' }]); cambio(); pintar(); { const ins = document.querySelectorAll('[data-c="ex-desc"]'); ins[ins.length - 1].focus(); } break;
      case 'ex-borrar': D().cot.extras = cot().extras.filter(x => x.id !== id); cambio(); pintar(); break;
      case 'emitir': emitir(); break;
      case 'pdf': { b.disabled = true; try { await descargarPDF({ id }); } finally { b.disabled = false; } break; }
      case 'borrar-proy': dosToques(b, async () => {
        const r = await sb.from('proyectos').delete().eq('id', pid).select('id');
        if (r.error || !r.data || !r.data.length) return msg('err', 'No se pudo borrar' + (r.error ? ': ' + esc(r.error.message) : '. Solo quien lo creó o un administrador puede borrarlo.'));
        try { localStorage.removeItem(LLAVE); } catch (_) {}
        pendiente = false; location.replace('/proyectos');
      }); break;
    }
  });

  document.addEventListener('input', e => {
    const t = e.target; if (!t.closest('#vista, #hoja')) return;
    if (t.dataset.f) { P[t.dataset.f] = t.value; cambio(); return; }
    if (t.dataset.z) { const z = D().zonas.find(x => x.id === hoja.id); if (z) { z.nombre = t.value; cambio(); } return; }
    if (t.dataset.r && hoja && hoja.v) { const k = t.dataset.r; hoja.v[k] = t.value; if (k === 'zona') pintarHoja(); return; }
    if (t.dataset.d && hoja && hoja.tipo === 'detalle') {
      const x = D().vanos.find(y => y.id === hoja.id); if (!x) return;
      if (t.dataset.d === 'inst') x.inst = t.checked; else x[t.dataset.d] = t.value;
      cambio(); if (t.dataset.d !== 'notas') pintar(); return;
    }
    if (t.dataset.ap && hoja) { hoja[t.dataset.ap] = t.value; pintarHoja(); return; }
    if (t.dataset.c) {
      const c = D().cot, k = t.dataset.c;
      if (k === 'incl') { const ex = new Set(cot().excluidos); t.checked ? ex.delete(t.dataset.id) : ex.add(t.dataset.id); c.excluidos = [...ex]; t.closest('tr').style.opacity = t.checked ? '' : '.45'; }
      else if (k === 'iva') c.iva = t.checked;
      else if (k.startsWith('ex-')) { const x = (c.extras || []).find(y => y.id === t.dataset.id); if (x) x[k.slice(3)] = k === 'ex-desc' ? t.value : String(t.value).replace(/[^\d.,]/g, '').replace(',', '.'); }
      else c[k] = k === 'desc' ? String(t.value).replace(',', '.') : t.value;
      cambio(); refrescarCot();
    }
  });
  document.addEventListener('change', async e => {
    const t = e.target;
    if (t.dataset.cotest) {
      const id = t.dataset.cotest, est = t.value;
      const r = await sb.from('cotizaciones').update({ estado: est }).eq('id', id).select('id');
      if (r.error || !r.data.length) { msg('err', 'No se pudo cambiar el estado.'); return cargarEmitidas(); }
      const c = emitidas.find(x => x.id === id); if (c) c.estado = est;
      if (est === 'aprobada' && ['medidas', 'cotizado'].includes(P.estado)) { P.estado = 'aprobado'; cambio(); msg('ok', 'Cotización aprobada: el proyecto pasó a "Aprobado".'); }
    }
  });
  // teclado físico (computador o teclado bluetooth) para la hoja rápida
  document.addEventListener('keydown', e => {
    if (!hoja || hoja.tipo !== 'rapido' || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') { e.preventDefault(); cerrarHoja(); return; }
    if (e.target.matches('input, textarea, select')) return;
    if (/^\d$/.test(e.key)) { e.preventDefault(); teclado(e.key); }
    else if (e.key === ',' || e.key === '.') { e.preventDefault(); teclado(','); }
    else if (e.key === 'Backspace') { e.preventDefault(); teclado('borrar'); }
    else if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); siguienteCampo(); }
  });

  // ---------- arranque ----------
  pintar();
  if (pendiente) { setSync('pend', 'Subiendo cambios del teléfono…'); subir(); }
  else setSync('ok', r0.error ? 'Copia del teléfono' : 'Guardado en la nube');
  if (C.sinConexion) msg('info', 'Sin conexión: precios y tipologías de la última vez que hubo señal.');
  if (conflictoLocal) {
    const nube = P;
    mostrarConflicto(nube, conflictoLocal);
  }
  window.addEventListener('pagehide', () => { if (pendiente) guardarLocal(); });
})();
