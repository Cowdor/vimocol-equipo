/* Vimocol · Panel de la página web (solo administradores).
 * - Borrador en sitio_borrador (se guarda solo). Publicar copia el borrador a sitio_publicado, que vimocol.com lee.
 * - Al publicar se arma la lista de precios del cotizador público: SOLO precios de venta (nunca costos).
 * - Fotos del portafolio: se achican en el navegador y se suben a la carpeta pública "sitio" de Supabase.
 * - La base de datos solo deja escribir a administradores (RLS), aunque alguien abra esta página.
 */
(async () => {
  'use strict';
  const { sb, perfil, esAdmin } = await window.VM.requerir({ admin: true });
  if (!esAdmin) return;
  const { esc, cop } = window.VM;
  const { COLN, tipoVid } = window.VMV;
  const $ = id => document.getElementById(id);
  const uid = () => Math.random().toString(36).slice(2, 9);
  const clon = o => JSON.parse(JSON.stringify(o));
  const msg = (t, h) => { $('msg').innerHTML = h ? `<div class="aviso ${t}">${h}</div>` : ''; };
  const SITIO = ['https://vimocol.com', 'https://www.vimocol.com'];

  // ---------- cargar ----------
  let C;
  try { C = await window.VM.catalogo(sb, false); } catch (e) { msg('err', 'No se pudo cargar el inventario: ' + esc(e.message)); return; }
  const M = window.VMV.crear({ items: C.items, tipologias: C.tipologias, params: C.params });
  const [rb, rp] = await Promise.all([sb.from('sitio_borrador').select('contenido,actualizado').eq('id', 1).maybeSingle(), sb.from('sitio_publicado').select('contenido,publicado_en').eq('id', 1).maybeSingle()]);
  if (rb.error || rp.error) { msg('err', 'No se pudo leer el contenido de la página: ' + esc((rb.error || rp.error).message)); return; }
  let B = rb.data && rb.data.contenido && rb.data.contenido.textos ? rb.data.contenido : clon(window.VM_SITIO_DEFECTO);
  let PUB = rp.data ? rp.data.contenido : null, pubEn = rp.data ? rp.data.publicado_en : null;
  // completar claves que falten (si el borrador es de una versión anterior)
  const DEF = window.VM_SITIO_DEFECTO;
  B.textos = Object.assign({}, DEF.textos, B.textos || {});
  for (const k of ['stats', 'servicios', 'porque', 'proyectos']) if (!Array.isArray(B[k])) B[k] = clon(DEF[k]);
  B.contacto = Object.assign(clon(DEF.contacto), B.contacto || {});
  B.cotizador = Object.assign(clon(DEF.cotizador), B.cotizador || {});

  // ---------- guardar borrador ----------
  let timer = null, guardando = false, otraVez = false;
  const sinPublicar = () => !PUB || JSON.stringify(limpio(B)) !== JSON.stringify(limpio(PUB));
  const limpio = c => { const x = clon(c); if (x.cotizador) delete x.cotizador.datos; delete x.publicado; return x; };
  function estado(t, c) { $('sync').className = 'estado-sync ' + (c || ''); $('sync').textContent = t; }
  function pintarEstado() {
    if (guardando || timer) return;
    if (sinPublicar()) estado(PUB ? 'Hay cambios sin publicar' : 'Todavía no se ha publicado', 'pend');
    else estado('Publicado ' + (pubEn ? new Date(pubEn).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : ''), 'ok');
  }
  function cambio() { estado('Guardando…', 'pend'); clearTimeout(timer); timer = setTimeout(guardar, 900); }
  async function guardar() {
    timer = null;
    if (guardando) { otraVez = true; return; }
    guardando = true;
    const r = await sb.from('sitio_borrador').upsert({ id: 1, contenido: B }).select('id');
    guardando = false;
    if (r.error) { estado('No se pudo guardar', 'mal'); msg('err', 'No se pudo guardar el borrador: ' + esc(r.error.message)); return; }
    if (otraVez) { otraVez = false; return guardar(); }
    pintarEstado();
  }
  if (!rb.data) guardar(); else pintarEstado();
  window.addEventListener('beforeunload', e => { if (timer || guardando) { e.preventDefault(); e.returnValue = ''; } });

  // ---------- pestañas ----------
  const TABS = [['textos', 'Textos'], ['servicios', 'Servicios'], ['portafolio', 'Portafolio'], ['contacto', 'Contacto'], ['cotizador', 'Cotizador']];
  let tab = TABS.some(t => t[0] === location.hash.slice(1)) ? location.hash.slice(1) : 'textos';
  function pintar() {
    $('tabs').innerHTML = TABS.map(([k, t]) => `<button type="button" role="tab" data-tab="${k}" aria-selected="${tab === k}">${t}${k === 'portafolio' ? ` <b class="cuenta">${B.proyectos.length || ''}</b>` : ''}</button>`).join('');
    $('vista').innerHTML = { textos: vTextos, servicios: vServicios, portafolio: vPortafolio, contacto: vContacto, cotizador: vCotizador }[tab]();
  }
  $('tabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (!b) return; tab = b.dataset.tab; history.replaceState(null, '', '#' + tab); msg(); pintar(); });

  // ---------- campos ----------
  const campo = (ruta, etq, opc = {}) => {
    const v = leer(ruta) ?? '';
    const id = 'c_' + ruta.replace(/\W/g, '_');
    const input = opc.largo ? `<textarea id="${id}" data-ruta="${esc(ruta)}" rows="${opc.filas || 3}" maxlength="${opc.max || 600}">${esc(v)}</textarea>`
      : `<input id="${id}" data-ruta="${esc(ruta)}" value="${esc(v)}" maxlength="${opc.max || 160}" ${opc.tipo ? `inputmode="${opc.tipo}"` : ''} ${opc.ph ? `placeholder="${esc(opc.ph)}"` : ''}>`;
    return `<div class="campo"><label for="${id}">${esc(etq)}</label>${input}${opc.ayuda ? `<p class="ayuda">${opc.ayuda}</p>` : ''}</div>`;
  };
  function leer(ruta) { return ruta.split('.').reduce((o, k) => (o == null ? o : o[k]), B); }
  function escribir(ruta, val) { const ks = ruta.split('.'), u = ks.pop(); const o = ks.reduce((o, k) => o[k], B); o[u] = val; }

  function vTextos() {
    const t = (k, e, o) => campo('textos.' + k, e, o);
    return `<section class="panel"><h2>Portada</h2>
      ${t('hero_eyebrow', 'Línea pequeña de arriba')}
      ${t('hero_titulo', 'Título grande', { largo: true, filas: 2, max: 80, ayuda: 'Un salto de línea parte el título. Entre asteriscos sale destacada: Arte &amp; *Diseño*' })}
      ${t('hero_lead', 'Texto de presentación', { largo: true, max: 300 })}
    </section>
    <section class="panel"><h2>Encabezados de las secciones</h2>
      <div class="grid2">${t('serv_titulo', 'Servicios: título')}${t('serv_intro', 'Servicios: frase')}</div>
      <div class="grid2">${t('proy_titulo', 'Portafolio: título')}${t('proy_intro', 'Portafolio: frase')}</div>
      <div class="grid2">${t('cot_titulo', 'Calculador: título')}${t('cot_intro', 'Calculador: frase', { largo: true, filas: 2 })}</div>
      ${t('cot_nota', 'Calculador: nota de lo que incluye el precio', { largo: true, filas: 2, ayuda: 'Revísela si cambian la mano de obra o la instalación en Configuración: esos valores también suman en el calculador.' })}
      <div class="grid2">${t('porque_titulo', '"Por qué Vimocol": título')}${t('contacto_titulo', 'Contacto: título')}</div>
      ${t('contacto_intro', 'Contacto: frase', { largo: true, filas: 2 })}
    </section>
    <section class="panel"><h2>Quiénes somos</h2>
      ${t('nos_titulo', 'Título', { largo: true, filas: 2, max: 80 })}
      ${t('nos_p1', 'Párrafo 1', { largo: true })}${t('nos_p2', 'Párrafo 2', { largo: true })}
      ${t('nos_cita', 'Frase destacada (vacía = no se muestra)', { largo: true, filas: 2 })}
    </section>
    <section class="panel"><h2>Trayectoria (cifras)</h2><p class="ayuda">Solo se muestran las cifras que tengan valor. Ej.: 25 · Años en el oficio.</p>
      ${t('stats_titulo', 'Título de la franja')}
      ${B.stats.map((s, i) => `<div class="grid2">${campo(`stats.${i}.valor`, 'Cifra ' + (i + 1), { max: 12, ph: 'Ej.: 25' })}${campo(`stats.${i}.texto`, 'Qué es', { max: 40 })}</div>`).join('')}
    </section>`;
  }

  const ICONOS = { ventana: 'Ventana', puerta: 'Puerta', bano: 'Baño', fachada: 'Fachada', templado: 'Vidrio templado', acero: 'Acero inoxidable', espejo: 'Espejo', pelicula: 'Película', aluminio: 'Aluminio' };
  const acciones = (lista, i, n) => `<div class="filacc"><button type="button" class="btn chico" data-acc="subir" data-l="${lista}" data-i="${i}" ${i ? '' : 'disabled'} aria-label="Subir">↑</button><button type="button" class="btn chico" data-acc="bajar" data-l="${lista}" data-i="${i}" ${i < n - 1 ? '' : 'disabled'} aria-label="Bajar">↓</button><button type="button" class="btn chico peligro" data-acc="quitar" data-l="${lista}" data-i="${i}">Quitar</button></div>`;
  function vServicios() {
    return `<section class="panel"><h2>Servicios</h2><p class="ayuda">Las tarjetas de "Qué hacemos". Las ocultas no salen en la página.</p>
      ${B.servicios.map((s, i) => `<div class="item-ed${s.visible === false ? ' oculto' : ''}"><div class="grid2">
        <div class="campo"><label for="ic${i}">Ícono</label><select id="ic${i}" data-ruta="servicios.${i}.icono">${Object.entries(ICONOS).map(([k, n]) => `<option value="${k}" ${s.icono === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
        ${campo(`servicios.${i}.titulo`, 'Título', { max: 50 })}</div>
        ${campo(`servicios.${i}.texto`, 'Texto', { largo: true, filas: 2, max: 240 })}
        <div class="filpie"><label class="chk"><input type="checkbox" data-chk="servicios.${i}.visible" ${s.visible !== false ? 'checked' : ''}> Se muestra</label>${acciones('servicios', i, B.servicios.length)}</div></div>`).join('')}
      <button type="button" class="btn" data-acc="agregar" data-l="servicios">+ Agregar servicio</button>
    </section>
    <section class="panel"><h2>Por qué Vimocol</h2>
      ${B.porque.map((p, i) => `<div class="item-ed">${campo(`porque.${i}.titulo`, 'Título ' + (i + 1), { max: 50 })}${campo(`porque.${i}.texto`, 'Texto', { largo: true, filas: 2, max: 240 })}${acciones('porque', i, B.porque.length)}</div>`).join('')}
      ${B.porque.length < 6 ? '<button type="button" class="btn" data-acc="agregar" data-l="porque">+ Agregar razón</button>' : ''}
    </section>`;
  }

  const TIPOS_P = ['Ventanas', 'Puertas', 'Fachadas', 'Divisiones de baño', 'Vidrio templado', 'Espejos', 'Acero inoxidable', 'Otro'];
  function vPortafolio() {
    return `<section class="panel"><h2>Portafolio</h2>
      <p class="ayuda">Fotos de trabajos terminados. Se achican solas antes de subir (máx. 1600 px). Mientras no haya fotos, la sección "Proyectos" no sale en la página.</p>
      <label class="btn pri subir-foto"><input type="file" id="fotos" accept="image/jpeg,image/png,image/webp,image/heic" multiple hidden> + Subir fotos</label>
      <div id="subiendo"></div>
      <div class="port">${B.proyectos.map((p, i) => `<div class="item-ed${p.visible === false ? ' oculto' : ''}">
        <img src="${esc(p.foto)}" alt="" loading="lazy">
        ${campo(`proyectos.${i}.titulo`, 'Título', { max: 60, ph: 'Ej.: Fachada en vidrio templado' })}
        <div class="grid2">${campo(`proyectos.${i}.lugar`, 'Lugar', { max: 50, ph: 'Ej.: Barzal, Villavicencio' })}
        <div class="campo"><label for="pt${i}">Tipo</label><select id="pt${i}" data-ruta="proyectos.${i}.tipo"><option value="">—</option>${TIPOS_P.map(t => `<option ${p.tipo === t ? 'selected' : ''}>${t}</option>`).join('')}</select></div></div>
        ${campo(`proyectos.${i}.texto`, 'Detalle (opcional)', { max: 120, ph: 'Ej.: Sistema 8025 negro + vidrio laminado' })}
        <div class="filpie"><label class="chk"><input type="checkbox" data-chk="proyectos.${i}.visible" ${p.visible !== false ? 'checked' : ''}> Se muestra</label>${acciones('proyectos', i, B.proyectos.length)}</div>
      </div>`).join('')}</div>
      ${B.proyectos.length ? '' : '<div class="vacio-proy">Todavía no hay fotos.</div>'}
    </section>`;
  }

  function vContacto() {
    const k = B.contacto;
    return `<section class="panel"><h2>Contacto</h2><p class="ayuda">Sale en Contacto, en el pie de página, en los botones de WhatsApp y en los datos que lee Google.</p>
      <span class="lbl2">Teléfonos</span>
      ${k.telefonos.map((t, i) => `<div class="tel-fila">${campo(`contacto.telefonos.${i}.numero`, 'Número ' + (i + 1), { max: 20, tipo: 'tel', ph: '310 000 0000' })}
        <label class="chk"><input type="radio" name="wa" data-wa="${i}" ${t.whatsapp ? 'checked' : ''}> WhatsApp</label>
        <button type="button" class="btn chico peligro" data-acc="quitar" data-l="contacto.telefonos" data-i="${i}" ${k.telefonos.length < 2 ? 'disabled' : ''}>Quitar</button></div>`).join('')}
      ${k.telefonos.length < 4 ? '<button type="button" class="btn chico" data-acc="agregar" data-l="contacto.telefonos">+ Teléfono</button>' : ''}
      <p class="ayuda">El que tenga "WhatsApp" es el que abren los botones de la página.</p>
      ${campo('contacto.correo', 'Correo', { max: 80, tipo: 'email' })}
      <div class="grid2">${campo('contacto.direccion', 'Dirección del taller', { max: 100 })}${campo('contacto.ciudad', 'Ciudad', { max: 60 })}</div>
      <div class="grid2">${campo('contacto.horario', 'Horario (opcional)', { max: 80, ph: 'Ej.: Lunes a sábado, 7 a. m. a 5 p. m.' })}${campo('contacto.persona', 'Nombre de contacto (pie de página)', { max: 60 })}</div>
    </section>`;
  }

  // ---------- cotizador público ----------
  const TV = ['Crudo', 'Templado', 'Espejo', 'Acrílico'];
  function pruebaProducto(p) {
    const t = M.tipDe(p.tip); if (!t) return { err: 'Sistema no existe' };
    const color = t.perfiles.length ? (p.colores || []).find(c => M.coloresDe(t).includes(c)) : 'XX';
    if (t.perfiles.length && !color) return { err: 'Escoja al menos un color' };
    const vid = M.vidrios.find(v => v.codigo === t.vidrio_def && (p.vidrios || []).includes(tipoVid(v))) || M.vidrios.find(v => (p.vidrios || []).includes(tipoVid(v)) && (+v.precio_instalado || +v.precio_venta));
    if (!vid) return { err: 'Ningún vidrio con precio para los tipos escogidos' };
    const r = M.calc({ codigo: 'web', tip: t.id, A: 1500, H: 1200, N: t.hojas_def, color, vidrio: vid.codigo, cant: 1, inst: true, forma: 'rect' });
    return r.err ? { err: r.err } : { venta: r.venta, faltan: [...new Set(r.faltan)], vid };
  }
  function vCotizador() {
    const q = B.cotizador;
    return `<section class="panel"><h2>Calculador de precios</h2>
      <p class="ayuda">Al publicar se copian los <b>precios de venta</b> actuales del inventario y las fórmulas de cada sistema. Los costos nunca salen de aquí. Si cambia precios en Inventario, vuelva a publicar para que la página los tome.</p>
      <label class="chk"><input type="checkbox" data-chk="cotizador.visible" ${q.visible !== false ? 'checked' : ''}> Mostrar el calculador en la página</label>
      ${q.productos.map((p, i) => {
        const t = M.tipDe(p.tip), cols = t && t.perfiles.length ? M.coloresDe(t).filter(c => c !== 'XX') : [], pr = pruebaProducto(p);
        return `<div class="item-ed${p.visible === false ? ' oculto' : ''}"><div class="grid2">${campo(`cotizador.productos.${i}.nombre`, 'Nombre en la página', { max: 40 })}
          <div class="campo"><label for="pp${i}">Sistema</label><select id="pp${i}" data-ruta="cotizador.productos.${i}.tip">${C.tipologias.map(x => `<option value="${esc(x.id)}" ${p.tip === x.id ? 'selected' : ''}>${esc(x.nombre)}</option>`).join('')}</select></div></div>
          ${cols.length ? `<span class="lbl2">Colores que se ofrecen</span><div class="chips-chk">${cols.map(c => `<label class="chk"><input type="checkbox" data-col="${i}" value="${c}" ${(p.colores || []).includes(c) ? 'checked' : ''}> ${esc(COLN[c])}</label>`).join('')}</div>` : ''}
          <span class="lbl2">Vidrios que se ofrecen</span><div class="chips-chk">${TV.map(v => `<label class="chk"><input type="checkbox" data-vid="${i}" value="${v}" ${(p.vidrios || []).includes(v) ? 'checked' : ''}> ${v}</label>`).join('')}</div>
          <p class="ayuda prueba">${pr.err ? `<span class="rojo">${esc(pr.err)}</span>` : `Prueba 150 × 120 cm con ${esc(pr.vid.descripcion.replace(/\s*\(lámina[^)]*\)/i, ''))}: <b>${cop(pr.venta)}</b>${pr.faltan.length ? ` · <span class="rojo">sin precio: ${esc(pr.faltan.join(', '))}</span>` : ''}`}</p>
          <div class="filpie"><label class="chk"><input type="checkbox" data-chk="cotizador.productos.${i}.visible" ${p.visible !== false ? 'checked' : ''}> Se muestra</label>${acciones('cotizador.productos', i, q.productos.length)}</div></div>`;
      }).join('')}
      <button type="button" class="btn" data-acc="agregar" data-l="cotizador.productos">+ Agregar producto</button>
    </section>`;
  }

  // ---------- publicar ----------
  function armarPublicado() {
    const c = clon(B);
    const tips = [...new Set(c.cotizador.productos.filter(p => p.visible !== false).map(p => p.tip))].map(id => M.tipDe(id)).filter(Boolean);
    // solo campos públicos; nada de costos
    const items = C.items.filter(i => i.activo !== false && (i.precio_venta != null || i.precio_instalado != null) && i.categoria !== 'Película')
      .map(i => ({ codigo: i.codigo, categoria: i.categoria, sistema: i.sistema, funcion: i.funcion, color: i.color, descripcion: i.descripcion, unidad: i.unidad, precio_venta: i.precio_venta, precio_instalado: i.precio_instalado }));
    const P = C.params, params = {}; for (const k of ['mano_obra_m2', 'instalacion_m2', 'recargo_aluminio', 'largo_tira_mm', 'corte_sierra_mm']) if (P[k] != null) params[k] = P[k];
    c.cotizador.datos = { items, tipologias: tips, params };
    c.publicado = new Date().toISOString();
    return c;
  }
  function revisar() {
    const e = [];
    if (!B.contacto.telefonos.some(t => /\d{7,}/.test(String(t.numero).replace(/\D/g, '')))) e.push('Ponga al menos un teléfono.');
    if (B.contacto.correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(B.contacto.correo)) e.push('El correo no está bien escrito.');
    if (!String(B.textos.hero_titulo || '').trim()) e.push('Falta el título de la portada.');
    if (B.cotizador.visible !== false) for (const p of B.cotizador.productos.filter(p => p.visible !== false)) { const r = pruebaProducto(p); if (r.err) e.push(`Calculador, ${p.nombre}: ${r.err}.`); }
    return e;
  }
  $('btnPublicar').addEventListener('click', () => {
    const e = revisar();
    if (e.length) return msg('err', '<b>Antes de publicar:</b><br>' + e.map(esc).join('<br>'));
    abrirModal(`<h3>Publicar en vimocol.com</h3><p>Los cambios salen en la página en cuanto toque Publicar. El calculador toma los precios de venta de hoy.</p><p class="ayuda">Si quiere, primero mire la vista previa.</p><div class="modal-acc"><button class="btn" data-acc="cerrar">Cancelar</button><button class="btn pri" data-acc="si">Publicar</button></div>`, async b => {
      b.disabled = true; b.textContent = 'Publicando…';
      if (timer) { clearTimeout(timer); await guardar(); }
      const nuevo = armarPublicado();
      const r = await sb.from('sitio_publicado').upsert({ id: 1, contenido: nuevo, publicado_en: new Date().toISOString(), publicado_por: perfil.id }).select('publicado_en').single();
      cerrarModal();
      if (r.error) return msg('err', 'No se pudo publicar: ' + esc(r.error.message));
      const viejo = PUB; PUB = nuevo; pubEn = r.data.publicado_en;
      await limpiarFotos(viejo);
      pintarEstado(); msg('ok', 'Listo: la página ya muestra los cambios. <a href="https://vimocol.com" target="_blank" rel="noopener">Abrir vimocol.com</a>');
    });
  });
  // borra del almacenamiento las fotos que ya no usa ni lo publicado ni el borrador
  async function limpiarFotos(viejo) {
    const usadas = new Set([...(B.proyectos || []), ...((PUB && PUB.proyectos) || [])].map(p => p.ruta).filter(Boolean));
    const sobran = [...new Set([...((viejo && viejo.proyectos) || []), ...quitadas].map(p => p.ruta).filter(r => r && !usadas.has(r)))];
    quitadas.length = 0;
    if (sobran.length) await sb.storage.from('sitio').remove(sobran);
  }
  const quitadas = []; // fotos quitadas del borrador que aún pueden estar publicadas

  // ---------- vista previa ----------
  let ventana = null;
  $('btnVista').addEventListener('click', () => { ventana = window.open('https://vimocol.com/?vista=1', 'vimocol-vista'); if (!ventana) msg('err', 'El navegador bloqueó la ventana. Permita ventanas emergentes para este sitio.'); });
  window.addEventListener('message', e => {
    if (!SITIO.includes(e.origin) || !e.data || e.data.tipo !== 'vimocol-vista-lista' || !ventana) return;
    ventana.postMessage({ tipo: 'vimocol-vista', contenido: armarPublicado() }, e.origin);
  });

  // ---------- fotos ----------
  function achicar(file, max = 1600) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        c.toBlob(b => b ? res(b) : rej(new Error('No se pudo convertir la foto')), 'image/jpeg', 0.82);
      };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('El navegador no pudo abrir la foto (si es HEIC, envíela como JPG)')); };
      img.src = url;
    });
  }
  async function subirFotos(files) {
    const lista = [...files].slice(0, 20);
    let ok = 0; const errores = [];
    for (const [n, f] of lista.entries()) {
      $('subiendo').innerHTML = `<p class="ayuda">Subiendo ${n + 1} de ${lista.length}…</p>`;
      try {
        const blob = await achicar(f);
        const ruta = `proyectos/${Date.now().toString(36)}-${uid()}.jpg`;
        const r = await sb.storage.from('sitio').upload(ruta, blob, { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false });
        if (r.error) throw r.error;
        const url = sb.storage.from('sitio').getPublicUrl(ruta).data.publicUrl;
        B.proyectos.unshift({ id: uid(), foto: url, ruta, titulo: '', lugar: '', tipo: '', texto: '', visible: true });
        ok++;
      } catch (e) { errores.push(`${f.name}: ${e.message}`); }
    }
    $('subiendo').innerHTML = '';
    if (ok) cambio();
    pintar();
    if (errores.length) msg('err', errores.map(esc).join('<br>')); else msg('ok', `${ok} foto${ok === 1 ? '' : 's'} subida${ok === 1 ? '' : 's'}. Póngales título y publique.`);
  }

  // ---------- eventos ----------
  $('vista').addEventListener('input', e => {
    const t = e.target;
    if (t.dataset.ruta) { escribir(t.dataset.ruta, t.value); cambio(); if (t.tagName === 'SELECT' && tab === 'cotizador') pintar(); return; }
    if (t.dataset.chk) { escribir(t.dataset.chk, t.checked); t.closest('.item-ed') && t.closest('.item-ed').classList.toggle('oculto', !t.checked); cambio(); return; }
    if (t.dataset.wa != null) { B.contacto.telefonos.forEach((x, i) => { x.whatsapp = i === +t.dataset.wa; }); cambio(); return; }
    if (t.dataset.col != null || t.dataset.vid != null) {
      const i = +(t.dataset.col ?? t.dataset.vid), k = t.dataset.col != null ? 'colores' : 'vidrios', p = B.cotizador.productos[i];
      const s = new Set(p[k] || []); t.checked ? s.add(t.value) : s.delete(t.value); p[k] = [...s]; cambio(); pintar(); return;
    }
  });
  $('vista').addEventListener('change', e => { if (e.target.id === 'fotos' && e.target.files.length) subirFotos(e.target.files); });
  $('vista').addEventListener('click', e => {
    const b = e.target.closest('[data-acc]'); if (!b || b.disabled) return;
    const l = b.dataset.l, i = +b.dataset.i, arr = l ? leer(l) : null;
    switch (b.dataset.acc) {
      case 'subir': case 'bajar': { const j = b.dataset.acc === 'subir' ? i - 1 : i + 1; [arr[i], arr[j]] = [arr[j], arr[i]]; cambio(); pintar(); break; }
      case 'quitar': dosToques(b, () => { const [x] = arr.splice(i, 1); if (l === 'proyectos' && x && x.ruta) quitadas.push(x); cambio(); pintar(); }); break;
      case 'agregar':
        if (l === 'servicios') arr.push({ id: uid(), icono: 'ventana', titulo: 'Nuevo servicio', texto: '', visible: true });
        else if (l === 'porque') arr.push({ titulo: '', texto: '' });
        else if (l === 'contacto.telefonos') arr.push({ numero: '', whatsapp: false });
        else if (l === 'cotizador.productos') arr.push({ id: uid(), nombre: 'Nuevo producto', tip: C.tipologias[0].id, colores: ['BM'], vidrios: ['Crudo', 'Templado'], visible: true });
        cambio(); pintar(); break;
    }
  });
  function dosToques(b, fn) {
    if (b.dataset.seguro) { fn(); return; }
    const t = b.textContent; b.dataset.seguro = '1'; b.textContent = '¿Seguro?';
    setTimeout(() => { if (b.isConnected) { delete b.dataset.seguro; b.textContent = t; } }, 3000);
  }
  let alSi = null;
  function abrirModal(html, fn) { $('modalBox').innerHTML = html; alSi = fn; $('modal').classList.add('on'); }
  function cerrarModal() { $('modal').classList.remove('on'); }
  $('modal').addEventListener('click', e => { const a = e.target.closest('[data-acc]'); if (a && a.dataset.acc === 'si' && alSi) return alSi(a); if ((a && a.dataset.acc === 'cerrar') || e.target.id === 'modal') cerrarModal(); });

  pintar();
})();
