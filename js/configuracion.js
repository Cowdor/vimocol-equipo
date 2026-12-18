/* Vimocol · Configuración (solo administradores): parámetros y tipologías.
 * La base de datos solo deja guardar aquí a administradores (RLS), aunque alguien abra esta página.
 */
(async () => {
  'use strict';
  const { sb, esAdmin } = await window.VM.requerir({ admin: true });
  if (!esAdmin) return;
  const { esc, cop } = window.VM;
  const { cm, evaluar, COLN } = window.VMV;
  const $ = id => document.getElementById(id);
  const msg = (t, h) => { $('msg').innerHTML = h ? `<div class="aviso ${t}">${h}</div>` : ''; if (h) window.scrollTo({ top: 0, behavior: 'smooth' }); };
  const clon = o => JSON.parse(JSON.stringify(o));

  let C, tab = 'par', tipSel = null, receta = null, prueba = { A: 1500, H: 1200, N: null, color: '' };
  async function cargar() { C = await window.VM.catalogo(sb, true); }
  try { await cargar(); } catch (e) { msg('err', 'No se pudo cargar: ' + esc(e.message)); return; }

  document.querySelector('.pasos').addEventListener('click', e => {
    const b = e.target.closest('[data-tab]'); if (!b) return;
    tab = b.dataset.tab; document.querySelectorAll('[data-tab]').forEach(x => x === b ? x.setAttribute('aria-current', 'step') : x.removeAttribute('aria-current'));
    tipSel = null; msg(); pintar();
  });
  const pintar = () => { $('vista').innerHTML = tab === 'par' ? vPar() : tipSel ? vReceta() : vTipLista(); };

  // ================= parámetros =================
  const PCT = new Set(['iva', 'recargo_aluminio', 'desperdicio_vidrio', 'recargo_irregular']);
  const NUM = new Set(['largo_tira_mm', 'corte_sierra_mm', 'mano_obra_m2', 'instalacion_m2', 'validez_dias']);
  const LARGO = new Set(['condiciones']);
  const mostrar = p => PCT.has(p.clave) ? String(Math.round((+p.valor || 0) * 10000) / 100).replace('.', ',') : NUM.has(p.clave) ? String(p.valor ?? '') : String(p.valor ?? '');
  function vPar() {
    const grupos = {}; for (const p of C.parametros) (grupos[p.grupo] = grupos[p.grupo] || []).push(p);
    let h = '<form id="fPar">';
    for (const [g, ps] of Object.entries(grupos)) {
      h += `<section class="panel"><h2>${esc(g)}</h2>`;
      for (const p of ps) {
        const id = 'p_' + p.clave, u = PCT.has(p.clave) ? '%' : /_m2$/.test(p.clave) ? '$/m²' : /_mm$/.test(p.clave) ? 'mm' : '';
        const campo = LARGO.has(p.clave) ? `<textarea id="${id}" data-p="${esc(p.clave)}" maxlength="1500">${esc(mostrar(p))}</textarea>`
          : `<div class="unidad" ${u ? `data-u="${u}"` : ''}><input id="${id}" data-p="${esc(p.clave)}" value="${esc(mostrar(p))}" ${PCT.has(p.clave) || NUM.has(p.clave) ? 'inputmode="decimal"' : ''} maxlength="200"></div>`;
        h += `<div class="par"><div><label class="lbl" for="${id}">${esc(p.etiqueta)}</label>${p.ayuda ? `<p class="ayuda" style="margin:2px 0 0">${esc(p.ayuda)}</p>` : ''}</div><div class="campo" style="margin:0">${campo}</div>
          <label class="chk" style="margin:8px 0 0;font-weight:500;font-size:13px"><input type="checkbox" data-pd="${esc(p.clave)}" ${p.por_definir ? 'checked' : ''}> Por definir</label></div>`;
      }
      h += '</section>';
    }
    return h + `<div class="navp"><span class="ayuda" style="align-self:center">"Por definir" muestra un aviso en las cotizaciones hasta que Vimocol confirme el valor.</span><button class="btn pri" type="submit" id="btnPar">Guardar cambios</button></div></form>`;
  }
  function leerValor(clave, s) {
    s = String(s).trim();
    if (PCT.has(clave) || NUM.has(clave)) {
      if (s === '') return { v: 0 };
      // 45.000 o 45.000,5 (puntos de miles) · 3,5 o 3.5 (decimal)
      const x = /,/.test(s) ? parseFloat(s.replace(/\./g, '').replace(',', '.')) : /^\d{1,3}(\.\d{3})+$/.test(s) ? parseFloat(s.replace(/\./g, '')) : parseFloat(s);
      if (!/^[\d.,]+$/.test(s)) return { err: 'debe ser un número' };
      if (!isFinite(x) || x < 0) return { err: 'debe ser un número' };
      if (PCT.has(clave)) { if (x > 100) return { err: 'no puede pasar de 100 %' }; return { v: Math.round(x * 100) / 10000 }; }
      return { v: x };
    }
    return { v: s };
  }
  $('vista').addEventListener('input', e => { const k = e.target.dataset.p; if (k) { const c = document.querySelector(`[data-pd="${k}"]`); if (c) c.checked = false; } });
  $('vista').addEventListener('submit', async e => {
    if (e.target.id !== 'fPar') return;
    e.preventDefault();
    const cambios = [], errores = [];
    for (const p of C.parametros) {
      const el = document.querySelector(`[data-p="${p.clave}"]`), pd = document.querySelector(`[data-pd="${p.clave}"]`).checked;
      const r = leerValor(p.clave, el.value);
      el.classList.toggle('mal', !!r.err);
      if (r.err) { errores.push(`${p.etiqueta}: ${r.err}`); continue; }
      if (JSON.stringify(r.v) !== JSON.stringify(p.valor) || pd !== p.por_definir) cambios.push({ clave: p.clave, valor: r.v, por_definir: pd });
    }
    if (errores.length) return msg('err', errores.map(esc).join('<br>'));
    if (!cambios.length) return msg('info', 'No hay cambios para guardar.');
    const b = $('btnPar'); b.disabled = true;
    for (const c of cambios) {
      const r = await sb.from('parametros').update({ valor: c.valor, por_definir: c.por_definir }).eq('clave', c.clave).select('clave');
      if (r.error || !r.data.length) { b.disabled = false; return msg('err', `No se pudo guardar ${esc(c.clave)}${r.error ? ': ' + esc(r.error.message) : ''}.`); }
    }
    await cargar(); pintar(); msg('ok', `Se guardaron ${cambios.length} cambio${cambios.length === 1 ? '' : 's'}. Las cotizaciones nuevas ya los usan.`);
  });

  // ================= tipologías =================
  const DIBUJOS = { corrediza: 'Corrediza (hojas que se deslizan)', proyectante: 'Proyectante', batiente: 'Puerta batiente', fija: 'Fija', fijo_batiente: 'Fijo + puerta batiente (templado)', solo_vidrio: 'Solo vidrio en marco existente', pelicula: 'Película sobre vidrio' };
  const { CATEGORIAS, catDe, materialDe } = window.VMV;
  function vTipLista() {
    const M = window.VMV.crear({ items: C.items, tipologias: C.tipologiasTodas.map(t => ({ ...t.receta, id: t.id, nombre: t.nombre })), params: C.params });
    return `<section class="panel"><h2>Tipologías</h2><p class="ayuda">Cada tipo de producto con sus fórmulas de descuento: qué perfiles lleva, cuánto mide cada corte y el tamaño del vidrio, a partir del ancho y alto del vano. <b>Las que vienen son de ejemplo</b>: reemplace los descuentos por los reales del taller.</p>
      ${CATEGORIAS.concat([...new Set(C.tipologiasTodas.map(t => catDe({ ...t.receta, id: t.id })))].filter(c => !CATEGORIAS.includes(c))).map(cat => { const ts = C.tipologiasTodas.filter(t => catDe({ ...t.receta, id: t.id }) === cat); return ts.length ? `<div class="zona-t"><h3>${esc(cat)}</h3></div>` + ts.map(t => `<div class="vcard">${M.icono(M.tipById(t.id))}<div><div class="t"><span class="cod">${esc(t.id)}</span>${esc(t.nombre)}</div><div class="m">${(t.receta.perfiles || []).length} perfiles · ${(t.receta.vidrios || []).length} vidrios · ${(t.receta.accesorios || []).length} accesorios${t.activo ? '' : ' · <b>inactiva</b>'}</div></div><div class="acc"><button class="btn chico" type="button" data-acc="tip-abrir" data-id="${esc(t.id)}">Editar</button><button class="btn chico" type="button" data-acc="tip-copiar" data-id="${esc(t.id)}">Copiar como nueva</button></div></div>`).join('') : ''; }).join('')}
    </section>`;
  }
  function abrirTip(id, copia) {
    const t = C.tipologiasTodas.find(x => x.id === id);
    receta = clon(t.receta); receta.vars = receta.vars || {}; receta.perfiles = receta.perfiles || []; receta.vidrios = receta.vidrios || []; receta.accesorios = receta.accesorios || [];
    tipSel = { id: copia ? '' : t.id, nombre: copia ? t.nombre + ' (copia)' : t.nombre, activo: copia ? true : t.activo, orden: copia ? Math.max(...C.tipologiasTodas.map(x => x.orden)) + 1 : t.orden, nueva: !!copia };
    prueba = { A: 1500, H: 1200, N: receta.hojas_def, color: '' };
    msg(); pintar(); window.scrollTo({ top: 0 });
  }
  const fila = (lista, i, campos, anchos) => `<tr>${campos.map((c, j) => `<td style="width:${anchos[j]}"><input data-r="${lista}" data-i="${i}" data-k="${c}" value="${esc(c === 'codigos' ? (receta[lista][i][c] || []).join(', ') : receta[lista][i][c] ?? '')}" aria-label="${c}"></td>`).join('')}<td style="width:34px"><button class="btn chico peligro" type="button" data-acc="r-quitar" data-l="${lista}" data-i="${i}" aria-label="Quitar">×</button></td></tr>`;
  function vReceta() {
    const r = receta;
    const vids = C.items.filter(i => i.categoria === materialDe(r));
    let h = `<section class="panel"><div class="zona-t" style="margin-top:0"><h2>${tipSel.nueva ? 'Nueva tipología' : 'Editar ' + esc(tipSel.id)}</h2><button class="btn chico" type="button" data-acc="tip-volver">← Volver</button></div>
     <div class="grid2">
      <div class="campo"><label for="tId">Código</label><input id="tId" data-t="id" value="${esc(tipSel.id)}" ${tipSel.nueva ? '' : 'disabled'} maxlength="20" placeholder="Ej.: VC-744-3H"><p class="ayuda">No se puede cambiar después; los vanos guardados lo usan.</p></div>
      <div class="campo"><label for="tNom">Nombre</label><input id="tNom" data-t="nombre" value="${esc(tipSel.nombre)}" maxlength="100"></div>
     </div>
     <div class="grid2">
      <div class="campo"><label for="tCat">Categoría</label><select id="tCat" data-rr="categoria">${CATEGORIAS.map(c => `<option ${catDe({ ...r, id: tipSel.id }) === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div>
      <div class="campo"><label for="tMat">Material del paño</label><select id="tMat" data-rr="material">${['Vidrio', 'Película'].map(c => `<option ${materialDe(r) === c ? 'selected' : ''}>${c}</option>`).join('')}</select><p class="ayuda">Película: se cobra la película por m² (no lleva vidrio).</p></div>
     </div>
     <div class="grid2">
      <div class="campo"><label for="tDib">Dibujo del plano</label><select id="tDib" data-rr="dibujo">${Object.entries(DIBUJOS).map(([k, v]) => `<option value="${k}" ${r.dibujo === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
      <div class="campo"><label for="tVid">${esc(materialDe(r))} por defecto</label><select id="tVid" data-rr="vidrio_def">${vids.map(i => `<option value="${esc(i.codigo)}" ${r.vidrio_def === i.codigo ? 'selected' : ''}>${esc(i.descripcion)}</option>`).join('')}</select></div>
     </div>
     <div class="grid2">
      <div class="campo"><label for="tHojas">Hojas posibles</label><input id="tHojas" data-rr="hojas" value="${esc((r.hojas || []).join(', '))}" placeholder="2, 3, 4"></div>
      <div class="campo"><label for="tHd">Hojas por defecto</label><input id="tHd" data-rr="hojas_def" value="${esc(r.hojas_def)}" inputmode="numeric"></div>
     </div>
     <label class="chk"><input type="checkbox" data-t="activo" ${tipSel.activo ? 'checked' : ''}> Activa (aparece al crear vanos)</label>
     <div class="campo"><label for="tNota">Nota</label><input id="tNota" data-rr="nota" value="${esc(r.nota || '')}" maxlength="300"></div>
    </section>
    <section class="panel receta"><h2 style="font-size:20px">Fórmulas</h2>
     <details class="bloque" open><summary>¿Cómo se escriben?</summary><p class="ayuda" style="margin:0">Todo en <b>milímetros</b>. Variables: <b>A</b> ancho del vano, <b>H</b> alto, <b>N</b> hojas, <b>NC</b> hojas corredizas, <b>NF</b> hojas fijas, y las auxiliares de abajo. En accesorios también <b>PV</b>: metros de perímetro de vidrio (para empaques). Se puede usar + − * / ( ) y min( ), max( ), ceil( ) (redondear hacia arriba), floor( ), round( ). Ej.: ancho de hoja <code>(A-12+(N-1)*25)/N</code>.</p></details>
     <h3 style="margin:16px 0 6px;font-size:17px">Auxiliares</h3><p class="ayuda" style="margin-top:0">Medidas que se repiten, para no escribirlas varias veces (ej.: HA = ancho de cada hoja).</p>
     <div class="scroll"><table class="t"><thead><tr><th>Nombre</th><th>Fórmula</th><th></th></tr></thead><tbody>${Object.entries(r.vars).map(([k, v], i) => `<tr><td style="width:120px"><input data-var="k" data-i="${i}" value="${esc(k)}" aria-label="Nombre"></td><td><input data-var="v" data-i="${i}" value="${esc(v)}" aria-label="Fórmula"></td><td style="width:34px"><button class="btn chico peligro" type="button" data-acc="var-quitar" data-i="${i}">×</button></td></tr>`).join('')}</tbody></table></div>
     <button class="btn chico" type="button" data-acc="var-nueva">+ Auxiliar</button>
     <h3 style="margin:18px 0 6px;font-size:17px">Perfiles</h3><p class="ayuda" style="margin-top:0">Sistema + función + color del vano arman la referencia del inventario (ej.: 744 + CAB + NE = PER-744-CAB-NE).</p>
     <div class="scroll"><table class="t"><thead><tr><th>Pieza</th><th>Sistema</th><th>Función</th><th>Cantidad</th><th>Largo (mm)</th><th>Corte °</th><th></th></tr></thead><tbody>${r.perfiles.map((_, i) => fila('perfiles', i, ['pieza', 'sistema', 'funcion', 'cant', 'largo', 'corte'], ['24%', '10%', '10%', '14%', '28%', '8%'])).join('')}</tbody></table></div>
     <button class="btn chico" type="button" data-acc="r-nueva" data-l="perfiles">+ Perfil</button>
     <h3 style="margin:18px 0 6px;font-size:17px">Vidrios</h3>
     <div class="scroll"><table class="t"><thead><tr><th>Pieza</th><th>Cantidad</th><th>Ancho (mm)</th><th>Alto (mm)</th><th></th></tr></thead><tbody>${r.vidrios.map((_, i) => fila('vidrios', i, ['nombre', 'cant', 'ancho', 'alto'], ['28%', '16%', '28%', '28%'])).join('')}</tbody></table></div>
     <button class="btn chico" type="button" data-acc="r-nueva" data-l="vidrios">+ Vidrio</button>
     <h3 style="margin:18px 0 6px;font-size:17px">Accesorios</h3><p class="ayuda" style="margin-top:0">Códigos del inventario separados por coma; se usa el primero que exista. <code>{COL}</code> se cambia por el color del vano.</p>
     <div class="scroll"><table class="t"><thead><tr><th>Accesorio</th><th>Códigos</th><th>Cantidad</th><th></th></tr></thead><tbody>${r.accesorios.map((_, i) => fila('accesorios', i, ['nombre', 'codigos', 'cant'], ['30%', '45%', '25%'])).join('')}</tbody></table></div>
     <button class="btn chico" type="button" data-acc="r-nueva" data-l="accesorios">+ Accesorio</button>
    </section>
    <section class="panel"><h2 style="font-size:20px">Probar</h2><p class="ayuda">Vano de prueba para ver que las fórmulas dan bien antes de guardar.</p>
     <div class="grid3"><div class="campo"><label for="pA">Ancho</label><div class="unidad" data-u="cm"><input id="pA" data-pr="A" value="${String(prueba.A / 10).replace('.', ',')}" inputmode="decimal"></div></div><div class="campo"><label for="pH">Alto</label><div class="unidad" data-u="cm"><input id="pH" data-pr="H" value="${String(prueba.H / 10).replace('.', ',')}" inputmode="decimal"></div></div><div class="campo"><label for="pN">Hojas</label><input id="pN" data-pr="N" value="${esc(prueba.N ?? r.hojas_def)}" inputmode="numeric"></div></div>
     <div id="pRes">${pruebaHtml()}</div>
    </section>
    <div class="navp"><button class="btn" type="button" data-acc="tip-volver">Cancelar</button><button class="btn pri" type="button" data-acc="tip-guardar">Guardar tipología</button></div>`;
    return h;
  }
  function recetaLimpia() {
    const r = clon(receta);
    r.hojas = String(Array.isArray(r.hojas) ? r.hojas.join(',') : r.hojas).split(/[,\s]+/).map(Number).filter(n => n >= 1 && n <= 8);
    r.hojas_def = +r.hojas_def || r.hojas[0] || 1;
    r.perfiles = r.perfiles.filter(p => p.pieza || p.funcion || p.largo);
    r.vidrios = r.vidrios.filter(g => g.nombre || g.ancho);
    r.accesorios = r.accesorios.filter(a => a.nombre || (a.codigos || []).length).map(a => ({ ...a, codigos: Array.isArray(a.codigos) ? a.codigos : String(a.codigos || '').split(',').map(s => s.trim()).filter(Boolean) }));
    for (const p of r.perfiles) { p.sistema = String(p.sistema || '').trim(); p.funcion = String(p.funcion || '').trim().toUpperCase(); }
    return r;
  }
  // Revisa todas las fórmulas con medidas de prueba y con cada número de hojas posible
  function revisar(r) {
    const errs = [];
    if (!r.hojas.length) errs.push('Escriba al menos un número de hojas.');
    if (!r.hojas.includes(r.hojas_def)) errs.push('Las hojas por defecto deben estar entre las hojas posibles.');
    for (const N of r.hojas.length ? r.hojas : [1]) for (const [A, H] of [[600, 600], [1500, 1200], [3000, 2400]]) {
      const sc = { A, H, N, NC: Math.max(1, N - 1), NF: 1 };
      try {
        for (const [k, e] of Object.entries(r.vars)) { if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(k)) throw new Error('El nombre de auxiliar «' + k + '» no es válido'); sc[k] = evaluar(e, sc); }
        for (const p of r.perfiles) { evaluar(p.cant, sc); evaluar(p.largo, sc); }
        for (const g of r.vidrios) { evaluar(g.cant, sc); evaluar(g.ancho, sc); evaluar(g.alto, sc); }
        const sc2 = { ...sc, PV: 1 }; for (const a of r.accesorios) evaluar(a.cant, sc2);
      } catch (e) { errs.push(e.message); }
    }
    return [...new Set(errs)];
  }
  function pruebaHtml() {
    const r = recetaLimpia(), errs = revisar(r);
    if (errs.length) return `<div class="aviso err">${errs.slice(0, 6).map(esc).join('<br>')}</div>`;
    const t = { ...r, id: tipSel.id || 'PRUEBA', nombre: tipSel.nombre };
    const M = window.VMV.crear({ items: C.items, tipologias: [t], params: C.params, conCostos: true });
    const cols = M.coloresDe(t);
    const v = { codigo: 'PRUEBA', tip: t.id, A: prueba.A, H: prueba.H, N: r.hojas.includes(+prueba.N) ? +prueba.N : r.hojas_def, color: cols.includes(prueba.color) ? prueba.color : cols[0] || 'XX', vidrio: r.vidrio_def, cant: 1, inst: false };
    const res = M.calc(v);
    if (res.err) return `<div class="aviso err">${esc(res.err)}</div>`;
    return `${cols.length ? '' : '<div class="aviso err">Ningún color tiene todos estos perfiles en el inventario: revise sistema y función.</div>'}${res.faltan.length ? `<div class="aviso info">No están en inventario: ${esc([...new Set(res.faltan)].join(', '))}</div>` : ''}
      <div class="dos-col"><div class="plano">${M.plano(v, res)}</div><div>
      <p class="ayuda">Color de prueba: ${esc(COLN[v.color] || v.color)} · precio de venta del material ${cop(res.material)}${res.costo != null ? ' · costo ' + cop(res.costo) : ''}</p>
      <table class="t"><thead><tr><th>Pieza</th><th class="n">Cant.</th><th class="n">Medida</th></tr></thead><tbody>
      ${res.perf.map(p => `<tr><td>${esc(p.pieza)} <span class="cod">${p.it ? esc(p.it.codigo) : '¿?'}</span></td><td class="n">${p.cant}</td><td class="n">${cm(p.largo)} cm</td></tr>`).join('')}
      ${res.vid.map(g => `<tr><td>${esc(g.nombre)}</td><td class="n">${g.cant}</td><td class="n">${cm(g.w)} × ${cm(g.h)} cm</td></tr>`).join('')}
      ${res.acc.map(a => `<tr><td>${esc(a.nombre)} <span class="cod">${a.it ? esc(a.it.codigo) : '¿?'}</span></td><td class="n">${(+a.cant).toLocaleString("es-CO", { maximumFractionDigits: 2 })}</td><td></td></tr>`).join('')}
      </tbody></table></div></div>`;
  }
  let tPrueba = null;
  const refrescarPrueba = () => { clearTimeout(tPrueba); tPrueba = setTimeout(() => { if ($('pRes')) $('pRes').innerHTML = pruebaHtml(); }, 250); };

  $('vista').addEventListener('input', e => {
    const t = e.target;
    if (t.dataset.r) { const o = receta[t.dataset.r][+t.dataset.i]; o[t.dataset.k] = t.dataset.k === 'codigos' ? t.value.split(',').map(s => s.trim()).filter(Boolean) : t.value; refrescarPrueba(); }
    else if (t.dataset.rr) { receta[t.dataset.rr] = t.value; refrescarPrueba(); }
    else if (t.dataset.t) { tipSel[t.dataset.t] = t.type === 'checkbox' ? t.checked : t.value; }
    else if (t.dataset.var) {
      const ents = Object.entries(receta.vars), i = +t.dataset.i;
      ents[i] = t.dataset.var === 'k' ? [t.value.trim(), ents[i][1]] : [ents[i][0], t.value];
      receta.vars = Object.fromEntries(ents); refrescarPrueba();
    } else if (t.dataset.pr) {
      prueba[t.dataset.pr] = t.dataset.pr === 'N' ? t.value : Math.round(parseFloat(t.value.replace(',', '.')) * 10) || 0; refrescarPrueba();
    }
  });
  $('vista').addEventListener('click', async e => {
    const b = e.target.closest('[data-acc]'); if (!b) return;
    const a = b.dataset.acc;
    if (a === 'tip-abrir') abrirTip(b.dataset.id, false);
    else if (a === 'tip-copiar') abrirTip(b.dataset.id, true);
    else if (a === 'tip-volver') { tipSel = null; msg(); pintar(); }
    else if (a === 'r-nueva') { const l = b.dataset.l; receta[l].push(l === 'perfiles' ? { pieza: '', sistema: receta.sistema || '', funcion: '', cant: '1', largo: 'A', corte: '90' } : l === 'vidrios' ? { nombre: 'Vidrio', cant: '1', ancho: 'A', alto: 'H' } : { nombre: '', codigos: [], cant: '1' }); pintar(); }
    else if (a === 'r-quitar') { receta[b.dataset.l].splice(+b.dataset.i, 1); pintar(); }
    else if (a === 'var-nueva') { let k = 'X', n = 1; while (receta.vars[k + n] != null) n++; receta.vars[k + n] = '0'; pintar(); }
    else if (a === 'var-quitar') { const ents = Object.entries(receta.vars); ents.splice(+b.dataset.i, 1); receta.vars = Object.fromEntries(ents); pintar(); }
    else if (a === 'tip-guardar') {
      const r = recetaLimpia(), errs = revisar(r);
      const id = String(tipSel.id || '').trim().toUpperCase();
      if (!id || !/^[A-Z0-9][A-Z0-9-]{1,19}$/.test(id)) errs.unshift('El código debe tener letras, números o guiones (ej.: VC-744-3H).');
      if (tipSel.nueva && C.tipologiasTodas.some(t => t.id === id)) errs.unshift('Ya existe una tipología con ese código.');
      if (!String(tipSel.nombre || '').trim()) errs.unshift('Escriba el nombre.');
      if (errs.length) return msg('err', '<b>No se guardó:</b><br>' + errs.slice(0, 8).map(esc).join('<br>'));
      r.id = id; r.nombre = tipSel.nombre.trim();
      b.disabled = true;
      const fila = { nombre: r.nombre, receta: r, activo: !!tipSel.activo, orden: tipSel.orden };
      const q = tipSel.nueva ? sb.from('tipologias').insert({ id, ...fila }).select('id') : sb.from('tipologias').update(fila).eq('id', id).select('id');
      const res = await q;
      b.disabled = false;
      if (res.error || !res.data.length) return msg('err', 'No se pudo guardar' + (res.error ? ': ' + esc(res.error.message) : '.'));
      await cargar(); tipSel = null; pintar(); msg('ok', `Tipología ${esc(id)} guardada. Los vanos que la usan se recalculan con las fórmulas nuevas; las cotizaciones ya emitidas no cambian.`);
    }
  });
  $('vista').addEventListener('change', e => {
    const k = e.target.dataset.rr;
    if (k === 'material') { const pri = C.items.find(i => i.categoria === e.target.value); receta.vidrio_def = pri ? pri.codigo : ''; pintar(); return; }
    if (k === 'categoria' || k === 'dibujo' || k === 'vidrio_def') refrescarPrueba();
  });

  pintar();
})();
