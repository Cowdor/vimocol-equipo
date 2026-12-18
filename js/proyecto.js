/* Vimocol · Proyecto: zonas, vanos con medidas, despiece y cotización.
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
  const fatal = h => { $('vista').innerHTML = `<div class="aviso err">${h}</div><a class="btn" href="/proyectos">← Volver a proyectos</a>`; $('pasos').hidden = true; };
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
      'conf-nube': () => { P = nube; normalizar(P); base = nube.actualizado; pendiente = false; guardarLocal(); setSync('ok', 'Guardado en la nube'); cerrarModal(); ed = null; pintar(); },
      'conf-mia': () => { P = mio.p; base = nube.actualizado; cerrarModal(); cambio(true); pintar(); },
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
  function siguienteCodigo() {
    let n = 0; for (const v of D().vanos) { const m = /(\d+)\s*$/.exec(v.codigo || ''); if (m) n = Math.max(n, +m[1]); }
    return 'V-' + String(n + 1).padStart(2, '0');
  }

  // ---------- pasos ----------
  const PASOS = [['datos', 'Proyecto', 'Cliente y obra'], ['zonas', 'Zonas', 'Pisos o sectores'], ['vanos', 'Vanos', 'Medidas de cada hueco'], ['resumen', 'Despiece', 'Material total'], ['cotizacion', 'Cotización', 'Precio y PDF']];
  let paso = (location.hash.slice(1) && PASOS.some(p => p[0] === location.hash.slice(1))) ? location.hash.slice(1) : (D().vanos.length ? 'vanos' : 'datos');
  let ed = null; // vano en edición: { v, sub, nuevo }
  const VPASOS = [['Ubicación', 'Zona y nombre'], ['Estructura', 'Tipo y hojas'], ['Medidas', 'Ancho y alto'], ['Configuración', 'Color y vidrio'], ['Resultado', 'Plano y despiece']];

  function cabecera() {
    $('titulo').textContent = P.nombre || 'Proyecto sin nombre';
    document.title = (P.nombre || 'Proyecto') + ' · Vimocol';
    const n = D().vanos.reduce((s, v) => s + (+v.cant || 1), 0), t = totalProyecto();
    $('subtitulo').innerHTML = `${esc(P.cliente || 'Sin cliente')} · ${esc(ESTADOS[P.estado] || P.estado)} · ${n} vano${n === 1 ? '' : 's'}${t ? ' · ' + cop(t) : ''}`;
  }
  function pintarPasos() {
    const hecho = { datos: !!P.nombre, zonas: D().zonas.length > 0, vanos: D().vanos.length > 0, resumen: false, cotizacion: false };
    $('pasos').innerHTML = PASOS.map(([k, t, s], i) => `<button type="button" data-paso="${k}" ${paso === k && !ed ? 'aria-current="step"' : ''} class="${hecho[k] ? 'hecho' : ''}"><b>${i + 1}. ${t}</b><span>${s}</span></button>`).join('');
  }
  $('pasos').addEventListener('click', e => { const b = e.target.closest('[data-paso]'); if (!b) return; if (ed && !confirmarSalirEditor()) return; ed = null; ir(b.dataset.paso); });
  function confirmarSalirEditor() { return true; }
  function ir(p) { paso = p; history.replaceState(null, '', '#' + p); pintar(); window.scrollTo({ top: 0, behavior: 'smooth' }); }

  function pintar() {
    cabecera(); pintarPasos();
    const v = $('vista');
    if (ed) v.innerHTML = vEditor();
    else v.innerHTML = { datos: vDatos, zonas: vZonas, vanos: vVanos, resumen: vResumen, cotizacion: vCotizacion }[paso]();
    if (!ed && paso === 'cotizacion') cargarEmitidas();
  }
  const nav = (ant, sig, extra = '') => `<div class="navp">${ant ? `<button class="btn" type="button" data-paso-ir="${ant[0]}">← ${ant[1]}</button>` : '<span></span>'}<div class="der">${extra}${sig ? `<button class="btn pri" type="button" data-paso-ir="${sig[0]}">${sig[1]} →</button>` : ''}</div></div>`;

  // ---------- 1. datos ----------
  function vDatos() {
    const puedeBorrar = esAdmin || P.creado_por === perfil.id;
    return `<section class="panel"><h2>Datos del proyecto</h2><p class="ayuda">Así sale en la cotización. Se guarda solo mientras escribe.</p>
      <div class="campo"><label for="fNombre">Nombre de la obra</label><input id="fNombre" data-f="nombre" value="${esc(P.nombre)}" maxlength="120"></div>
      <div class="grid2">
       <div class="campo"><label for="fCliente">Cliente</label><input id="fCliente" data-f="cliente" value="${esc(P.cliente || '')}" maxlength="120"></div>
       <div class="campo"><label for="fTel">Teléfono</label><input id="fTel" data-f="telefono" value="${esc(P.telefono || '')}" maxlength="40" inputmode="tel"></div>
      </div>
      <div class="campo"><label for="fDir">Dirección</label><input id="fDir" data-f="direccion" value="${esc(P.direccion || '')}" maxlength="200"></div>
      <div class="campo"><label for="fEstado">Estado</label><select id="fEstado" data-f="estado">${Object.entries(ESTADOS).map(([k, t]) => `<option value="${k}" ${P.estado === k ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
      ${puedeBorrar ? `<details class="bloque"><summary>Borrar proyecto</summary><p class="ayuda">Se borran también sus cotizaciones emitidas. No se puede deshacer.</p><button class="btn peligro" type="button" data-acc="borrar-proy">Borrar este proyecto</button></details>` : ''}
    </section>${nav(null, ['zonas', 'Zonas'])}`;
  }

  // ---------- 2. zonas ----------
  function vZonas() {
    const cuenta = id => D().vanos.filter(v => v.zona === id).length;
    return `<section class="panel"><h2>Zonas</h2><p class="ayuda">Pisos, bloques o sectores de la obra (ej.: Piso 1, Fachada norte, Baños). Sirven para saber qué va en cada sitio.</p>
      ${D().zonas.map((z, i) => `<div class="zfila"><input aria-label="Nombre de la zona ${i + 1}" data-zona="${z.id}" value="${esc(z.nombre)}" maxlength="60"><small>${cuenta(z.id)} vanos</small>
        <button class="btn chico" type="button" data-acc="zona-sube" data-id="${z.id}" ${i ? '' : 'disabled'} aria-label="Subir">↑</button>
        <button class="btn chico peligro" type="button" data-acc="zona-borra" data-id="${z.id}" ${D().zonas.length > 1 ? '' : 'disabled'}>Quitar</button></div>`).join('')}
      <button class="btn" type="button" data-acc="zona-nueva">+ Agregar zona</button>
    </section>${nav(['datos', 'Proyecto'], ['vanos', 'Vanos'])}`;
  }

  // ---------- 3. vanos ----------
  function vVanos() {
    const vs = D().vanos;
    let h = `<section class="panel"><div class="zona-t" style="margin-top:0"><div><h2>Vanos</h2><p class="ayuda" style="margin:0">Cada hueco de la obra con sus medidas. Toque uno para editarlo.</p></div><button class="btn pri" type="button" data-acc="vano-nuevo">+ Agregar vano</button></div>`;
    if (!vs.length) h += `<div class="vacio-proy" style="margin-top:12px">Aún no hay vanos. Toque <b>+ Agregar vano</b> para tomar la primera medida.</div>`;
    for (const z of D().zonas) {
      const lista = vs.filter(v => v.zona === z.id || (!D().zonas.some(x => x.id === v.zona) && z === D().zonas[0]));
      if (!lista.length) continue;
      h += `<div class="zona-t"><h3>${esc(z.nombre)}</h3><button class="btn chico" type="button" data-acc="vano-nuevo" data-zona="${z.id}">+ Vano aquí</button></div>`;
      for (const v of lista) {
        const r = calc(v), t = r.t, mal = r.err || r.faltan.length;
        h += `<div class="vcard${mal ? ' mal' : ''}">${M.icono(t, v)}
          <div><div class="t"><span class="cod">${esc(v.codigo)}</span>${esc(v.ubic || t.nombre)}</div>
           <div class="m">${v.ubic ? esc(t.nombre) + ' · ' : ''}${M.esCorr(v) ? window.VMV.panTxt(v) + ' · ' : ''}${cm(v.A)} × ${cm(v.H)} cm${(+v.cant || 1) > 1 ? ' · <b>' + v.cant + ' iguales</b>' : ''}${v.color && v.color !== 'XX' ? ' · ' + esc(COLN[v.color]) : ''}</div>
           ${r.err ? `<div class="m" style="color:var(--red)">Error: ${esc(r.err)}</div>` : r.faltan.length ? `<div class="m" style="color:var(--amber)">Falta: ${esc([...new Set(r.faltan)].join(', '))}</div>` : ''}</div>
          <div class="acc"><span class="precio">${cop(r.venta)}</span><button class="btn chico" type="button" data-acc="vano-editar" data-id="${v.id}">Editar</button><button class="btn chico" type="button" data-acc="vano-duplicar" data-id="${v.id}">Duplicar</button><button class="btn chico peligro" type="button" data-acc="vano-borrar" data-id="${v.id}">Borrar</button></div></div>`;
      }
    }
    h += `</section>`;
    return h + nav(['zonas', 'Zonas'], vs.length ? ['resumen', 'Despiece'] : null);
  }

  // ---------- editor de vano ----------
  function nuevoVano(zona) {
    const t = M.tip[0];
    const ult = D().vanos[D().vanos.length - 1];
    const tt = ult ? M.tipById(ult.tip) : t;
    const v = { id: uid(), codigo: siguienteCodigo(), zona: zona || (ult && ult.zona) || D().zonas[0].id, ubic: '', tip: tt.id, N: tt.hojas_def || 1, color: ult ? ult.color : (M.coloresDe(tt)[0] || 'XX'), vidrio: ult ? ult.vidrio : tt.vidrio_def, A: 0, H: 0, anchos: [null, null, null], altos: [null, null, null], cant: 1, inst: true, notas: '' };
    v.paneles = (PAN_DEF[v.N] || []).slice();
    ajustarTipo(v);
    return v;
  }
  function ajustarTipo(v) {
    const t = M.tipById(v.tip);
    if (!t.hojas.includes(+v.N)) v.N = t.hojas_def || t.hojas[0] || 1;
    if (t.dibujo === 'corrediza') { if (!Array.isArray(v.paneles) || v.paneles.length !== +v.N) v.paneles = (PAN_DEF[v.N] || Array(+v.N).fill('C')).slice(); }
    else delete v.paneles;
    const cols = M.coloresDe(t); if (!cols.includes(v.color)) v.color = cols[0] || 'XX';
    const mv = M.byCode[v.vidrio];
    if (!mv || mv.categoria !== M.materialDe(t)) v.vidrio = t.vidrio_def;
  }
  function medidaFinal(v) {
    const a = (v.anchos || []).filter(x => x > 0), h = (v.altos || []).filter(x => x > 0);
    v.A = a.length ? Math.min(...a) : 0; v.H = h.length ? Math.min(...h) : 0;
    return { difA: a.length > 1 ? Math.max(...a) - Math.min(...a) : 0, difH: h.length > 1 ? Math.max(...h) - Math.min(...h) : 0 };
  }

  function vEditor() {
    const v = ed.v, t = M.tipById(v.tip), s = ed.sub;
    let h = `<section class="panel"><div class="zona-t" style="margin-top:0"><h2>${ed.nuevo ? 'Nuevo vano' : 'Editar vano'} <span class="cod" style="font-size:16px">${esc(v.codigo)}</span></h2><button class="btn chico" type="button" data-acc="ed-cancelar">Cancelar</button></div>
      <nav class="pasos sub" aria-label="Pasos del vano">${VPASOS.map(([a, b], i) => `<button type="button" data-sub="${i}" ${i === s ? 'aria-current="step"' : ''}><b>${i + 1}. ${a}</b><span>${b}</span></button>`).join('')}</nav>`;
    if (s === 0) {
      h += `<div class="grid2">
        <div class="campo"><label for="eZona">Zona</label><select id="eZona" data-e="zona">${D().zonas.map(z => `<option value="${z.id}" ${z.id === v.zona ? 'selected' : ''}>${esc(z.nombre)}</option>`).join('')}</select><p class="ayuda">Para crear otra zona, vaya al paso 2. Zonas.</p></div>
        <div class="campo"><label for="eCod">Código del vano</label><input id="eCod" data-e="codigo" value="${esc(v.codigo)}" maxlength="20"><p class="ayuda">El mismo que se marca en la obra (V-01, P-03…).</p></div>
       </div>
       <div class="campo"><label for="eUbic">¿Dónde queda?</label><input id="eUbic" data-e="ubic" value="${esc(v.ubic)}" maxlength="120" placeholder="Ej.: Sala, frente a la calle"></div>`;
    } else if (s === 1) {
      const cat = ed.cat || M.catDe(t), cats = CATEGORIAS.filter(c => M.tip.some(x => M.catDe(x) === c)).concat([...new Set(M.tip.map(M.catDe))].filter(c => !CATEGORIAS.includes(c)));
      const tips = M.tip.filter(x => M.catDe(x) === cat);
      h += `<div class="campo"><span class="lbl">Categoría</span><div class="cats">${cats.map(c => `<button type="button" data-acc="ed-cat" data-cat="${esc(c)}" aria-pressed="${c === cat}">${esc(c)}<small>${M.tip.filter(x => M.catDe(x) === c).length} tipos</small></button>`).join('')}</div></div>`;
      h += `<div class="campo"><span class="lbl">Tipo de producto</span><div class="tcards">${tips.map(x => `<button type="button" class="tcard" data-acc="ed-tip" data-id="${esc(x.id)}" aria-pressed="${x.id === v.tip}">${M.icono(x)}<span>${esc(x.nombre)}</span></button>`).join('')}</div>${tips.some(x => x.id === v.tip) ? '' : '<p class="ayuda">Escoja un tipo de esta categoría.</p>'}</div>`;
      if (tips.some(x => x.id === v.tip)) {
        if (t.hojas.length > 1) h += `<div class="campo"><span class="lbl">Número de hojas</span><div class="seg">${t.hojas.map(n => `<button type="button" data-acc="ed-hojas" data-n="${n}" aria-pressed="${+v.N === n}">${n} hojas</button>`).join('')}</div></div>`;
        if (t.dibujo === 'corrediza') h += `<div class="campo"><span class="lbl">Cada hoja, vista desde adentro</span><p class="ayuda" style="margin-top:0">Toque una hoja para cambiarla entre fija y corrediza. Debe quedar al menos una corrediza.</p><div class="paneles">${paneles(v).map((p, i) => `<button type="button" class="${p}" data-acc="ed-panel" data-i="${i}">Hoja ${i + 1}<br>${p === 'F' ? 'Fija' : 'Corrediza'}</button>`).join('')}</div></div>`;
        if (t.nota && M.catDe(t) === 'Vidrio - Películas') h += `<p class="ayuda">${esc(t.nota)}</p>`;
      }
    } else if (s === 2) {
      const lA = ['Arriba', 'Medio', 'Abajo'], lH = ['Izquierda', 'Centro', 'Derecha'];
      h += `<p class="ayuda" style="margin-top:0">Mida en tres puntos, en <b>centímetros</b> (se aceptan decimales: 150,5). Se usa la medida <b>menor</b> para que el marco entre. Si solo tiene una medida, llene solo la primera.</p>
       <span class="lbl">Ancho</span><div class="grid3">${lA.map((l, i) => `<div class="campo"><label for="eA${i}" style="font-weight:500;color:var(--ink-soft)">${l}</label><div class="unidad" data-u="cm"><input id="eA${i}" data-e="ancho" data-i="${i}" inputmode="decimal" value="${cmIn(v.anchos[i])}"></div></div>`).join('')}</div>
       <span class="lbl">Alto</span><div class="grid3">${lH.map((l, i) => `<div class="campo"><label for="eH${i}" style="font-weight:500;color:var(--ink-soft)">${l}</label><div class="unidad" data-u="cm"><input id="eH${i}" data-e="alto" data-i="${i}" inputmode="decimal" value="${cmIn(v.altos[i])}"></div></div>`).join('')}</div>
       <div id="medfinal">${medfinalHtml()}</div>`;
    } else if (s === 3) {
      const cols = M.coloresDe(t);
      const mat = M.materialDe(t), grupos = {};
      for (const it of M.materiales(t)) { const g = mat === 'Vidrio' ? tipoVid(it) : mat; (grupos[g] = grupos[g] || []).push(it); }
      h += `<div class="grid2">
        <div class="campo"><label for="eColor">Color del aluminio</label><select id="eColor" data-e="color" ${cols.length < 2 ? 'disabled' : ''}>${cols.map(c => `<option value="${c}" ${v.color === c ? 'selected' : ''}>${esc(COLN[c])}</option>`).join('')}</select>${cols[0] === 'XX' ? '<p class="ayuda">Este producto no lleva perfilería de aluminio.</p>' : '<p class="ayuda">Solo aparecen colores con todos los perfiles en inventario.</p>'}</div>
        <div class="campo"><label for="eVid">${esc(mat)}</label><select id="eVid" data-e="vidrio">${Object.entries(grupos).map(([g, its]) => `<optgroup label="${esc(g)}">${its.map(it => `<option value="${esc(it.codigo)}" ${v.vidrio === it.codigo ? 'selected' : ''}>${esc(it.descripcion)}${it.precio_venta == null ? ' (sin precio)' : ''}</option>`).join('')}</optgroup>`).join('')}</select>${M.byCode[v.vidrio] && M.byCode[v.vidrio].precio_venta == null ? '<p class="ayuda" style="color:var(--amber)">Este material aún no tiene precio en el inventario.</p>' : ''}</div>
       </div>
       <div class="grid2">
        <div class="campo"><label for="eCant">Cantidad de vanos iguales</label><input id="eCant" data-e="cant" type="number" min="1" max="999" inputmode="numeric" value="${+v.cant || 1}"><p class="ayuda">Si hay varios huecos idénticos, regístrelos una vez con su cantidad.</p></div>
        <div class="campo"><span class="lbl">Instalación</span><label class="chk"><input type="checkbox" data-e="inst" ${v.inst ? 'checked' : ''}> Incluye instalación</label></div>
       </div>
       <div class="campo"><label for="eNotas">Notas para el taller</label><textarea id="eNotas" data-e="notas" rows="2" maxlength="500" placeholder="Ej.: el muro está desplomado 1 cm, poner cierre a la derecha">${esc(v.notas || '')}</textarea></div>`;
    } else {
      h += resultadoHtml();
    }
    if (s < 4 && s > 0) h += `<div style="margin-top:6px" id="prev">${prevHtml()}</div>`;
    h += `</section><div class="navp">${s > 0 ? `<button class="btn" type="button" data-acc="ed-sub" data-n="${s - 1}">← ${VPASOS[s - 1][0]}</button>` : '<span></span>'}<div class="der">`;
    h += s < 4 ? `<button class="btn pri" type="button" data-acc="ed-sub" data-n="${s + 1}">${VPASOS[s + 1][0]} →</button>` : `${ed.nuevo ? '<button class="btn" type="button" data-acc="ed-guardar" data-otro="1">Guardar y otro vano</button>' : ''}<button class="btn pri" type="button" data-acc="ed-guardar">Guardar vano</button>`;
    return h + '</div></div>';
  }
  function medfinalHtml() {
    const v = ed.v, d = medidaFinal(v);
    if (!(v.A > 0 && v.H > 0)) return `<div class="medfinal">Escriba al menos un ancho y un alto.</div>`;
    return `<div class="medfinal">Medida para fabricar: <b>${cm(v.A)} × ${cm(v.H)} cm</b></div>` +
      (d.difA > 5 || d.difH > 5 ? `<div class="aviso info" style="margin-top:10px">Las medidas varían más de medio centímetro (${d.difA > 5 ? 'ancho ' + cm(d.difA) + ' cm' : ''}${d.difA > 5 && d.difH > 5 ? ', ' : ''}${d.difH > 5 ? 'alto ' + cm(d.difH) + ' cm' : ''}). El hueco está fuera de escuadra: déjelo anotado en las notas.</div>` : '');
  }
  function prevHtml() {
    const v = ed.v; medidaFinal(v);
    if (!(v.A > 0 && v.H > 0)) return '';
    const r = calc(v);
    return `<div class="plano">${M.plano(v, r)}</div><p class="ayuda" style="text-align:right">Precio de este vano: <b style="color:var(--ink)">${r.err ? '—' : cop(r.venta)}</b></p>`;
  }
  function resultadoHtml() {
    const v = ed.v; medidaFinal(v);
    if (!(v.A > 0 && v.H > 0)) return `<div class="aviso err">Faltan las medidas. Vuelva al paso 3.</div>`;
    const r = calc(v);
    if (r.err) return `<div class="aviso err">No se pudo calcular: ${esc(r.err)}. Revise las medidas o la tipología.</div>`;
    let h = `<div class="dos-col"><div class="plano">${M.plano(v, r)}</div><div>
      <div class="kpis"><div class="kpi"><b>${cop(r.venta)}</b><span>Precio${(+v.cant || 1) > 1 ? ' de los ' + v.cant : ''}</span></div><div class="kpi"><b>${num(r.m2vano)}</b><span>m² de vano</span></div>${r.ml ? `<div class="kpi"><b>${num(r.ml, 1)}</b><span>m de aluminio</span></div>` : ''}<div class="kpi"><b>${num(r.m2vid)}</b><span>m² de ${esc(M.materialDe(r.t).toLowerCase())}</span></div>
      ${esAdmin && r.costo != null ? `<div class="kpi admin"><b>${cop(r.costo)}</b><span>Costo de material</span></div>` : ''}</div>
      ${r.faltan.length ? `<div class="aviso info">Falta en el inventario: ${esc([...new Set(r.faltan)].join(', '))}. El precio sale incompleto.</div>` : ''}
      <p class="ayuda">Material ${cop(r.material)}${r.manoObra ? ' · mano de obra ' + cop(r.manoObra) : ''}${r.instalacion ? ' · instalación ' + cop(r.instalacion) : ''}.${!(+PR.mano_obra_m2) || (v.inst && !(+PR.instalacion_m2)) ? ' Mano de obra e instalación por m² aún no están definidas (van en $0).' : ''}</p>
      </div></div>`;
    h += despieceVano(r, v);
    return h;
  }
  function despieceVano(r, v) {
    const q = Math.max(1, +v.cant || 1);
    let h = '';
    if (r.perf.length) h += `<details class="bloque" open><summary>Perfilería (${num(r.ml, 2)} m)</summary><div class="scroll"><table class="t"><thead><tr><th>Pieza</th><th>Referencia</th><th class="n">Cant.</th><th class="n">Largo</th><th class="n">Corte</th></tr></thead><tbody>${r.perf.map(p => `<tr><td>${esc(p.pieza)}</td><td>${p.it ? `<span class="cod">${esc(p.it.codigo)}</span>` : '<span style="color:var(--red)">no está</span>'}</td><td class="n">${p.cant}</td><td class="n">${cm(p.largo)} cm</td><td class="n">${esc(p.corte)}°</td></tr>`).join('')}</tbody></table></div></details>`;
    if (r.vid.length) h += `<details class="bloque" open><summary>${esc(M.materialDe(r.t))} (${num(r.m2vid)} m²)</summary><div class="scroll"><table class="t"><thead><tr><th>Pieza</th><th class="n">Cant.</th><th class="n">Ancho</th><th class="n">Alto</th><th class="n">m²</th></tr></thead><tbody>${r.vid.map(g => `<tr><td>${esc(g.nombre)}</td><td class="n">${g.cant}</td><td class="n">${cm(g.w)} cm</td><td class="n">${cm(g.h)} cm</td><td class="n">${num(g.m2)}</td></tr>`).join('')}</tbody></table></div></details>`;
    if (r.acc.length) h += `<details class="bloque"><summary>Accesorios</summary><div class="scroll"><table class="t"><thead><tr><th>Accesorio</th><th>Referencia</th><th class="n">Cant.</th></tr></thead><tbody>${r.acc.map(a => `<tr><td>${esc(a.nombre)}</td><td>${a.it ? `<span class="cod">${esc(a.it.codigo)}</span>` : '<span style="color:var(--red)">no está</span>'}</td><td class="n">${num(a.cant, a.it && a.it.unidad === 'm' ? 2 : 0)} ${a.it ? esc(a.it.unidad === 'm' ? 'm' : '') : ''}</td></tr>`).join('')}</tbody></table></div></details>`;
    if (q > 1) h += `<p class="ayuda">Cantidades para los ${q} vanos iguales.</p>`;
    if (r.t.nota) h += `<p class="ayuda">${esc(r.t.nota)}</p>`;
    return h;
  }

  function guardarVano(otro) {
    const v = ed.v; medidaFinal(v);
    if (!(v.A > 0 && v.H > 0)) { ed.sub = 2; pintar(); msg('err', 'Faltan el ancho y el alto del vano.'); return; }
    const r = calc(v); if (r.err) { msg('err', 'No se pudo calcular el vano: ' + esc(r.err)); return; }
    if (!String(v.codigo || '').trim()) v.codigo = siguienteCodigo();
    if (D().vanos.some(x => x.id !== v.id && x.codigo.trim().toLowerCase() === v.codigo.trim().toLowerCase())) { ed.sub = 0; pintar(); msg('err', `Ya hay otro vano con el código ${esc(v.codigo)}. Cámbielo para no confundirlos en obra.`); return; }
    v.cant = Math.max(1, Math.min(999, parseInt(v.cant, 10) || 1));
    const i = D().vanos.findIndex(x => x.id === v.id);
    if (i >= 0) D().vanos[i] = v; else D().vanos.push(v);
    const zona = v.zona; msg('ok', `Vano ${esc(v.codigo)} guardado.`);
    ed = otro ? { v: nuevoVano(zona), sub: 0, nuevo: true } : null;
    cambio(); pintar(); window.scrollTo({ top: 0, behavior: 'smooth' });
    setTimeout(() => { if ($('msg').querySelector('.ok')) msg(); }, 4000);
  }

  // ---------- 4. despiece del proyecto ----------
  function agregados() {
    const perf = new Map(), vid = new Map(), acc = new Map(), probs = [];
    let venta = 0, costo = 0, m2vano = 0, ml = 0, m2vid = 0, n = 0;
    for (const v of D().vanos) {
      const r = calc(v); n += +v.cant || 1;
      if (r.err) { probs.push(`${v.codigo}: ${r.err}`); continue; }
      if (r.faltan.length) probs.push(`${v.codigo}: falta ${[...new Set(r.faltan)].join(', ')}`);
      venta += r.venta; costo += r.costo || 0; m2vano += r.m2vano; ml += r.ml; m2vid += r.m2vid;
      for (const p of r.perf) { if (!p.it) continue; const a = perf.get(p.it.codigo) || { it: p.it, ml: 0, piezas: 0 }; a.ml += p.ml; a.piezas += p.cant; perf.set(p.it.codigo, a); }
      for (const g of r.vid) { const it = M.byCode[v.vidrio]; if (!it) continue; const a = vid.get(it.codigo) || { it, m2: 0, piezas: [] }; a.m2 += g.m2; a.piezas.push({ v: v.codigo, n: g.nombre, cant: g.cant, w: g.w, h: g.h }); vid.set(it.codigo, a); }
      for (const x of r.acc) { if (!x.it) continue; const a = acc.get(x.it.codigo) || { it: x.it, cant: 0 }; a.cant += x.cant; acc.set(x.it.codigo, a); }
    }
    return { perf, vid, acc, probs, venta, costo, m2vano, ml, m2vid, n, tiras: M.optimizar(D().vanos) };
  }
  function vResumen() {
    if (!D().vanos.length) return `<section class="panel"><h2>Despiece</h2><div class="vacio-proy">Primero agregue vanos.</div></section>${nav(['vanos', 'Vanos'], null)}`;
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
    return h + nav(['vanos', 'Vanos'], ['cotizacion', 'Cotización']);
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
    for (const z of D().zonas) for (const v of D().vanos.filter(x => (x.zona === z.id || (!D().zonas.some(y => y.id === x.zona) && z === D().zonas[0])))) {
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
    if (!D().vanos.length && !cot().extras.length) return `<section class="panel"><h2>Cotización</h2><div class="vacio-proy">Primero agregue vanos.</div></section>${nav(['vanos', 'Vanos'], null)}`;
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
    return h + nav(['resumen', 'Despiece'], null);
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
    modal(`<h3>Emitir cotización</h3><p>Total <b>${cop(L.total)}</b>${L.c.iva ? ' con IVA' : ''} para <b>${esc(P.cliente || 'cliente sin nombre')}</b>.</p><p class="ayuda">Queda guardada con su número y ya no se puede modificar. Si luego cambia algo, se emite una nueva.</p>${!P.cliente ? '<div class="aviso info">El proyecto no tiene nombre de cliente. Puede ponerlo en el paso 1.</div>' : ''}<div class="modal-acc"><button class="btn" data-acc="cerrar">Cancelar</button><button class="btn pri" data-acc="si">Emitir y descargar PDF</button></div>`, {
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

  // ---------- eventos ----------
  $('vista').addEventListener('click', async e => {
    const ir2 = e.target.closest('[data-paso-ir]'); if (ir2) return ir(ir2.dataset.pasoIr);
    const sub = e.target.closest('[data-sub]'); if (sub && ed) { ed.sub = +sub.dataset.sub; msg(); pintar(); return; }
    const b = e.target.closest('[data-acc]'); if (!b) return;
    const a = b.dataset.acc, id = b.dataset.id;
    const vano = () => D().vanos.find(v => v.id === id);
    switch (a) {
      case 'zona-nueva': D().zonas.push({ id: uid(), nombre: 'Zona ' + (D().zonas.length + 1) }); cambio(); pintar(); { const ins = document.querySelectorAll('[data-zona]'); ins[ins.length - 1].select(); } break;
      case 'zona-sube': { const z = D().zonas, i = z.findIndex(x => x.id === id); if (i > 0) { [z[i - 1], z[i]] = [z[i], z[i - 1]]; cambio(); pintar(); } break; }
      case 'zona-borra': {
        const n = D().vanos.filter(v => v.zona === id).length;
        if (n) { msg('err', `Esa zona tiene ${n} vano${n === 1 ? '' : 's'}. Muévalos a otra zona (Editar → Ubicación) o bórrelos primero.`); break; }
        D().zonas = D().zonas.filter(z => z.id !== id); cambio(); pintar(); break;
      }
      case 'vano-nuevo': ed = { v: nuevoVano(b.dataset.zona), sub: 0, nuevo: true }; msg(); pintar(); window.scrollTo({ top: 0 }); break;
      case 'vano-editar': { const v = vano(); if (!v) break; const c = clon(v); c.anchos = c.anchos && c.anchos.length ? c.anchos.concat([null, null, null]).slice(0, 3) : [c.A || null, null, null]; c.altos = c.altos && c.altos.length ? c.altos.concat([null, null, null]).slice(0, 3) : [c.H || null, null, null]; ed = { v: c, sub: 4, nuevo: false }; msg(); pintar(); window.scrollTo({ top: 0 }); break; }
      case 'vano-duplicar': { const v = vano(); if (!v) break; const c = clon(v); c.id = uid(); c.codigo = siguienteCodigo(); const i = D().vanos.indexOf(v); D().vanos.splice(i + 1, 0, c); cambio(); pintar(); msg('ok', `Se creó ${esc(c.codigo)}, copia de ${esc(v.codigo)}. Edítelo si cambia alguna medida.`); break; }
      case 'vano-borrar': dosToques(b, () => { D().vanos = D().vanos.filter(v => v.id !== id); cambio(); pintar(); }); break;
      case 'ed-cancelar': ed = null; msg(); pintar(); break;
      case 'ed-sub': ed.sub = +b.dataset.n; msg(); pintar(); window.scrollTo({ top: 0 }); break;
      case 'ed-cat': {
        ed.cat = b.dataset.cat;
        if (M.catDe(M.tipById(ed.v.tip)) !== ed.cat) { const pri = M.tip.find(x => M.catDe(x) === ed.cat); if (pri) { ed.v.tip = pri.id; ed.v.N = pri.hojas_def; ed.v.paneles = null; ed.v.vidrio = pri.vidrio_def; ajustarTipo(ed.v); } }
        pintar(); break;
      }
      case 'ed-tip': ed.v.tip = id; ed.v.N = M.tipById(id).hojas_def; ed.v.paneles = null; if (ed.nuevo) ed.v.vidrio = M.tipById(id).vidrio_def; ed.cat = M.catDe(M.tipById(id)); ajustarTipo(ed.v); pintar(); break;
      case 'ed-hojas': ed.v.N = +b.dataset.n; ed.v.paneles = null; ajustarTipo(ed.v); pintar(); break;
      case 'ed-panel': {
        const p = paneles(ed.v).slice(), i = +b.dataset.i; p[i] = p[i] === 'F' ? 'C' : 'F';
        if (!p.includes('C')) { msg('err', 'Una ventana o puerta corrediza necesita al menos una hoja corrediza. Si todo es fijo, use "Ventana fija".'); break; }
        msg(); ed.v.paneles = p; pintar(); break;
      }
      case 'ed-guardar': guardarVano(!!b.dataset.otro); break;
      case 'csv': descargarCSV(); break;
      case 'ex-nuevo': D().cot.extras = cot().extras.concat([{ id: uid(), desc: '', cant: 1, valor: '' }]); cambio(); pintar(); { const ins = document.querySelectorAll('[data-c="ex-desc"]'); ins[ins.length - 1].focus(); } break;
      case 'ex-borrar': D().cot.extras = cot().extras.filter(x => x.id !== id); cambio(); pintar(); break;
      case 'emitir': emitir(); break;
      case 'pdf': { b.disabled = true; try { await descargarPDF(emitidas.find(c => c.id === id) && { id }); } finally { b.disabled = false; } break; }
      case 'borrar-proy': dosToques(b, async () => {
        const r = await sb.from('proyectos').delete().eq('id', pid).select('id');
        if (r.error || !r.data || !r.data.length) return msg('err', 'No se pudo borrar' + (r.error ? ': ' + esc(r.error.message) : '. Solo quien lo creó o un administrador puede borrarlo.'));
        try { localStorage.removeItem(LLAVE); } catch (_) {}
        pendiente = false; location.replace('/proyectos');
      }); break;
    }
  });
  function dosToques(b, fn) {
    if (b.dataset.seguro) { fn(); return; }
    const t = b.textContent; b.dataset.seguro = '1'; b.textContent = '¿Seguro? Toque otra vez';
    setTimeout(() => { if (b.isConnected) { delete b.dataset.seguro; b.textContent = t; } }, 3500);
  }

  $('vista').addEventListener('input', e => {
    const t = e.target;
    if (t.dataset.f) { P[t.dataset.f] = t.value; if (t.dataset.f === 'estado') pintarPasos(); cambio(); return; }
    if (t.dataset.zona) { const z = D().zonas.find(x => x.id === t.dataset.zona); if (z) { z.nombre = t.value; cambio(); } return; }
    if (t.dataset.e && ed) {
      const v = ed.v, k = t.dataset.e;
      if (k === 'ancho' || k === 'alto') { (k === 'ancho' ? v.anchos : v.altos)[+t.dataset.i] = aMm(t.value); t.classList.toggle('mal', t.value.trim() !== '' && !aMm(t.value)); $('medfinal').innerHTML = medfinalHtml(); $('prev').innerHTML = prevHtml(); return; }
      if (k === 'inst') v.inst = t.checked; else if (k === 'cant') v.cant = t.value; else v[k] = t.value;
      if ($('prev')) $('prev').innerHTML = prevHtml();
      return;
    }
    if (t.dataset.c) {
      const c = D().cot, k = t.dataset.c;
      if (k === 'incl') { const ex = new Set(cot().excluidos); t.checked ? ex.delete(t.dataset.id) : ex.add(t.dataset.id); c.excluidos = [...ex]; t.closest('tr').style.opacity = t.checked ? '' : '.45'; }
      else if (k === 'iva') c.iva = t.checked;
      else if (k.startsWith('ex-')) { const x = (c.extras || []).find(y => y.id === t.dataset.id); if (x) x[k.slice(3)] = k === 'ex-desc' ? t.value : String(t.value).replace(/[^\d.,]/g, '').replace(',', '.'); }
      else c[k] = k === 'desc' ? String(t.value).replace(',', '.') : t.value;
      cambio(); refrescarCot();
    }
  });
  $('vista').addEventListener('change', async e => {
    const t = e.target;
    if (t.dataset.e === 'color' || t.dataset.e === 'vidrio') { ed.v[t.dataset.e] = t.value; if ($('prev')) $('prev').innerHTML = prevHtml(); }
    if (t.dataset.cotest) {
      const id = t.dataset.cotest, est = t.value;
      const r = await sb.from('cotizaciones').update({ estado: est }).eq('id', id).select('id');
      if (r.error || !r.data.length) { msg('err', 'No se pudo cambiar el estado.'); return cargarEmitidas(); }
      const c = emitidas.find(x => x.id === id); if (c) c.estado = est;
      if (est === 'aprobada' && ['medidas', 'cotizado'].includes(P.estado)) { P.estado = 'aprobado'; cambio(); msg('ok', 'Cotización aprobada: el proyecto pasó a "Aprobado".'); }
    }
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
