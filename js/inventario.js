/* Vimocol · Inventario y precios
 * Todo el equipo ve códigos y precios de venta. Los costos solo llegan si el usuario es admin:
 * la base de datos (RLS) no los entrega a nadie más, aunque alguien modifique esta página.
 */
(async () => {
  'use strict';
  const { sb, perfil, esAdmin } = await window.VM.requerir();
  const { esc, cop } = window.VM;
  const $ = id => document.getElementById(id);

  const SISTEMAS = { '744': 'Corrediza 744', '8025': 'Corrediza 8025', MON: 'Monumental', PRY: 'Proyectante', BAN: 'División de baño', PTA: 'Puerta 1101/1102', GEN: 'Perfiles generales', CRU: 'Vidrio crudo', TEM: 'Vidrio templado', ESP: 'Espejo', VTE: 'Herrajes templado', PEL: 'Película' };
  const COLORES = { BM: 'Blanco / Mate', NE: 'Negro', MD: 'Maderato', NA: 'Natural', XX: '—' };
  const UNIDAD = { m: 'm', m2: 'm²', und: 'und', rollo: 'rollo' };
  const CATS = ['Perfil', 'Vidrio', 'Película', 'Accesorio', 'Herraje vidrio templado', 'Insumo'];

  let items = [], costos = new Map(), cat = '', editando = null;
  const msg = (tipo, html) => { $('msg').innerHTML = html ? `<div class="aviso ${tipo}">${html}</div>` : ''; };

  if (esAdmin) {
    $('introTxt').textContent = 'Precios de venta, costos de compra y márgenes. Toque un ítem para cambiar su precio o su costo; cada cambio queda en el historial.';
    $('btnHist').hidden = false; $('btnNuevo').hidden = false;
  }

  async function cargar() {
    const r1 = await sb.from('items').select('*').order('categoria').order('sistema').order('codigo');
    if (r1.error) return msg('err', 'No se pudo cargar el inventario: ' + esc(r1.error.message));
    items = r1.data;
    if (esAdmin) {
      const r2 = await sb.from('costos').select('*');
      if (r2.error) return msg('err', 'No se pudieron cargar los costos: ' + esc(r2.error.message));
      costos = new Map(r2.data.map(c => [c.codigo, c]));
    }
    llenarFiltros(); pintar();
  }

  function llenarFiltros() {
    const sis = [...new Set(items.map(i => i.sistema).filter(Boolean))].sort();
    const col = [...new Set(items.map(i => i.color).filter(c => c && c !== 'XX'))].sort();
    $('fSistema').innerHTML = '<option value="">Todos los sistemas</option>' + sis.map(s => `<option value="${esc(s)}">${esc(SISTEMAS[s] || s)}</option>`).join('');
    $('fColor').innerHTML = '<option value="">Todos los colores</option>' + col.map(c => `<option value="${esc(c)}">${esc(COLORES[c] || c)}</option>`).join('');
    const n = c => items.filter(i => i.categoria === c).length;
    $('chips').innerHTML = `<button type="button" data-c="" aria-pressed="${cat === ''}">Todos (${items.length})</button>` +
      CATS.filter(n).map(c => `<button type="button" data-c="${esc(c)}" aria-pressed="${cat === c}">${esc(c)} (${n(c)})</button>`).join('');
  }

  const sinTildes = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  function filtrados() {
    const q = sinTildes($('busca').value).split(/\s+/).filter(Boolean);
    const s = $('fSistema').value, c = $('fColor').value;
    return items.filter(i => (!cat || i.categoria === cat) && (!s || i.sistema === s) && (!c || i.color === c) &&
      q.every(t => sinTildes(`${i.codigo} ${i.descripcion} ${SISTEMAS[i.sistema] || ''} ${COLORES[i.color] || ''} ${i.espesor ? i.espesor + 'mm' : ''}`).includes(t)));
  }

  const margen = (venta, costo) => (venta > 0 && costo > 0) ? (venta - costo) / costo : null;
  const pct = m => m == null ? '—' : (m * 100).toLocaleString('es-CO', { maximumFractionDigits: 0 }) + ' %';

  function pintar() {
    const lista = filtrados();
    $('cuenta').textContent = `${lista.length} de ${items.length} ítems`;
    $('thead').innerHTML = `<tr><th>Código</th><th>Descripción</th><th class="c-sis">Sistema</th><th class="c-col">Color</th><th class="c-uni">Unidad</th><th class="num">Venta</th><th class="num">Instalado</th>${esAdmin ? '<th class="num">Costo</th><th class="num">Margen</th>' : ''}</tr>`;
    if (!lista.length) { $('tbody').innerHTML = `<tr><td colspan="9" class="vacio">No hay ítems con esa búsqueda.</td></tr>`; return; }
    let h = '', grupo = '';
    for (const i of lista) {
      if (!cat && i.categoria !== grupo) { grupo = i.categoria; h += `<tr class="grupo"><td colspan="9">${esc(grupo)}</td></tr>`; }
      const c = costos.get(i.codigo), u = UNIDAD[i.unidad] || i.unidad;
      const m = c ? margen(+i.precio_venta, +c.costo_unidad) : null;
      const calc = /^Calculado/.test(i.precio_origen || '');
      h += `<tr class="fila${esAdmin ? ' admin' : ''}${i.activo ? '' : ' inactivo'}" data-cod="${esc(i.codigo)}" ${esAdmin ? 'tabindex="0"' : ''}>
        <td class="cod-c"><span class="cod">${esc(i.codigo)}</span></td>
        <td class="desc">${esc(i.descripcion)}${i.activo ? '' : ' <span class="tag gris">inactivo</span>'}${esAdmin && calc ? ' <span class="tag amb" title="' + esc(i.precio_origen) + '">margen de ejemplo</span>' : ''}${i.precio_venta == null ? ' <span class="tag amb">precio por definir</span>' : ''}<small>${esc(SISTEMAS[i.sistema] || i.sistema || '')}${i.color && i.color !== 'XX' ? ' · ' + esc(COLORES[i.color] || i.color) : ''}</small></td>
        <td class="c-sis">${esc(i.sistema || '')}</td><td class="c-col">${esc(i.color && i.color !== 'XX' ? i.color : '—')}</td><td class="c-uni">${esc(u)}</td>
        <td class="num" data-l="Venta"><b>${cop(i.precio_venta)}</b><small style="color:var(--muted)"> /${esc(u)}</small></td>
        <td class="num" data-l="Instalado">${i.precio_instalado ? cop(i.precio_instalado) : '—'}</td>
        ${esAdmin ? `<td class="num costo" data-l="Costo">${c ? cop(c.costo_unidad) : '—'}</td><td class="num margen ${m == null ? '' : m < 0.2 ? 'bajo' : 'ok'}" data-l="Margen">${pct(m)}</td>` : ''}
      </tr>`;
    }
    $('tbody').innerHTML = h;
    $('pie').textContent = esAdmin
      ? 'Margen = (venta − costo) ÷ costo. En rojo, márgenes por debajo de 20 %. "Margen de ejemplo" marca precios calculados con el margen provisional (perfiles y accesorios 40 %, vidrio 60 %) que aún no confirma Vimocol.'
      : 'Precios de venta vigentes. Si ve un precio que no corresponde, avísele al administrador.';
  }

  $('busca').addEventListener('input', pintar);
  $('fSistema').addEventListener('change', pintar);
  $('fColor').addEventListener('change', pintar);
  $('chips').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; cat = b.dataset.c; llenarFiltros(); pintar(); });

  // ---------- CSV ----------
  $('btnCsv').addEventListener('click', () => {
    const cols = ['Código', 'Categoría', 'Sistema', 'Color', 'Descripción', 'Unidad', 'Precio venta', 'Precio instalado'].concat(esAdmin ? ['Costo por unidad', 'Margen %', 'Presentación', 'Costo presentación', 'Rinde', 'Proveedor', 'Origen del precio'] : []);
    const filas = filtrados().map(i => {
      const c = costos.get(i.codigo) || {};
      const base = [i.codigo, i.categoria, i.sistema, i.color, i.descripcion, i.unidad, i.precio_venta, i.precio_instalado];
      return esAdmin ? base.concat([c.costo_unidad, (m => m == null ? '' : Math.round(m * 100))(margen(+i.precio_venta, +c.costo_unidad)), c.presentacion, c.costo_presentacion, c.cant_presentacion, c.proveedor, i.precio_origen]) : base;
    });
    const csv = [cols].concat(filas).map(r => r.map(v => { const s = v == null ? '' : String(v); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `Inventario Vimocol ${new Date().toISOString().slice(0, 10)}.csv`;
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  });

  await cargar();
  if (!esAdmin) return; // ===== de aquí en adelante, solo administradores =====

  // ---------- editar / crear ----------
  const num = v => { const s = String(v ?? '').replace(/[$\s.]/g, '').replace(',', '.'); return s === '' ? null : +s; };
  const numDec = v => { const s = String(v ?? '').trim().replace(/\s/g, '').replace(',', '.'); return s === '' ? null : +s; };
  const enInput = n => n == null ? '' : String(Math.round(+n));

  function abrir(codigo) {
    const nuevo = !codigo;
    const i = nuevo ? { categoria: 'Perfil', unidad: 'm', color: 'BM', activo: true } : items.find(x => x.codigo === codigo);
    const c = (nuevo ? {} : costos.get(codigo)) || {};
    editando = nuevo ? null : codigo;
    $('mTit').textContent = nuevo ? 'Nuevo ítem' : i.descripcion;
    $('mSub').textContent = nuevo ? 'Agregue un perfil, vidrio o accesorio al catálogo.' : `${i.codigo} · ${i.precio_origen || ''}`;
    $('camposNuevo').hidden = !nuevo;
    $('iCodigo').value = i.codigo || ''; $('iCategoria').value = i.categoria; $('iUnidad').value = i.unidad;
    $('iSistema').value = i.sistema || ''; $('iColor').value = i.color || 'XX'; $('iDesc').value = i.descripcion || '';
    $('iVenta').value = enInput(i.precio_venta); $('iInst').value = enInput(i.precio_instalado);
    $('iCostoPres').value = enInput(c.costo_presentacion); $('iCant').value = c.cant_presentacion == null ? '' : String(+c.cant_presentacion).replace('.', ',');
    $('iPres').value = c.presentacion || ''; $('iProv').value = c.proveedor || ''; $('iNota').value = c.nota || '';
    $('iActivo').checked = i.activo !== false;
    $('mMsg').innerHTML = ''; vista();
    $('modalItem').classList.add('on');
    setTimeout(() => (nuevo ? $('iCodigo') : $('iVenta')).focus(), 30);
  }
  function vista() {
    const u = UNIDAD[$('iUnidad').value] || $('iUnidad').value;
    $('cInst').hidden = !['Vidrio', 'Película'].includes($('iCategoria').value);
    $('ayVenta').textContent = `Por ${u}.`;
    const cp = num($('iCostoPres').value), cant = numDec($('iCant').value) || 1, v = num($('iVenta').value);
    const cu = cp != null ? cp / cant : null, m = margen(v, cu);
    $('preview').innerHTML = cu == null ? 'Escriba el costo para ver el margen.'
      : `Costo por ${esc(u)}: <b>${cop(cu)}</b> · Venta: <b>${cop(v)}</b> · Margen: <b class="margen ${m != null && m < 0.2 ? 'bajo' : 'ok'}">${pct(m)}</b>
         ${cu ? ` · <button type="button" class="enl-m" data-m="0.4" style="border:0;background:none;color:var(--cy-dark);text-decoration:underline;cursor:pointer;font:inherit">poner +40 %</button>` : ''}`;
  }
  $('formItem').addEventListener('input', vista);
  $('preview').addEventListener('click', e => {
    const b = e.target.closest('[data-m]'); if (!b) return;
    const cu = num($('iCostoPres').value) / (numDec($('iCant').value) || 1);
    const r = ['Vidrio', 'Película'].includes($('iCategoria').value) ? 1000 : 100;
    $('iVenta').value = String(Math.round(cu * (1 + +b.dataset.m) / r) * r); vista();
  });
  const cerrar = () => { $('modalItem').classList.remove('on'); editando = null; };
  $('mCancelar').addEventListener('click', cerrar);
  $('modalItem').addEventListener('click', e => { if (e.target.id === 'modalItem') cerrar(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { cerrar(); $('modalHist').classList.remove('on'); } });
  $('tbody').addEventListener('click', e => { const tr = e.target.closest('tr.fila'); if (tr) abrir(tr.dataset.cod); });
  $('tbody').addEventListener('keydown', e => { if (e.key === 'Enter') { const tr = e.target.closest('tr.fila'); if (tr) abrir(tr.dataset.cod); } });
  $('btnNuevo').addEventListener('click', () => abrir(null));

  $('formItem').addEventListener('submit', async e => {
    e.preventDefault();
    const err = t => { $('mMsg').innerHTML = `<div class="aviso err">${t}</div>`; };
    const venta = num($('iVenta').value), inst = num($('iInst').value), cp = num($('iCostoPres').value), cant = numDec($('iCant').value);
    if (venta == null || !(venta >= 0)) return err('Escriba el precio de venta.');
    if (cp != null && !(cant > 0)) return err('Escriba cuántas unidades de venta rinde la presentación (ej. 6 para una tira de 6 m).');
    const b = $('mGuardar'); b.disabled = true;
    try {
      let codigo = editando;
      if (!editando) {
        codigo = $('iCodigo').value.trim().toUpperCase();
        if (!/^[A-Z]{3}-[A-Z0-9]{2,5}-[A-Z0-9]{2,4}-[A-Z]{2}$/.test(codigo)) throw new Error('El código debe tener la forma TIPO-SISTEMA-FUNCIÓN-COLOR, por ejemplo PER-744-JAM-BM.');
        if (items.some(x => x.codigo === codigo)) throw new Error('Ya existe un ítem con ese código.');
        if (!$('iDesc').value.trim()) throw new Error('Escriba la descripción.');
        const r = await sb.from('items').insert({ codigo, categoria: $('iCategoria').value, sistema: $('iSistema').value.trim().toUpperCase() || null, color: $('iColor').value, descripcion: $('iDesc').value.trim(), unidad: $('iUnidad').value, precio_venta: venta, precio_instalado: ['Vidrio', 'Película'].includes($('iCategoria').value) ? inst : null, precio_origen: 'Creado por ' + (perfil.nombre || perfil.correo), activo: $('iActivo').checked });
        if (r.error) throw r.error;
      } else {
        const i = items.find(x => x.codigo === editando);
        const cambio = { precio_venta: venta, precio_instalado: ['Vidrio', 'Película'].includes(i.categoria) ? inst : i.precio_instalado, activo: $('iActivo').checked };
        if (+i.precio_venta !== venta || (+i.precio_instalado || null) !== (cambio.precio_instalado || null)) cambio.precio_origen = 'Editado por ' + (perfil.nombre || perfil.correo) + ' el ' + new Date().toLocaleDateString('es-CO');
        const r = await sb.from('items').update(cambio).eq('codigo', editando);
        if (r.error) throw r.error;
      }
      const antes = costos.get(codigo) || {};
      const nuevoCosto = { costo_presentacion: cp, cant_presentacion: cant, presentacion: $('iPres').value.trim() || null, proveedor: $('iProv').value.trim() || null, nota: $('iNota').value.trim() || null };
      const vacio = v => (v === '' || v == null) ? null : v;
      const cambioCosto = Object.keys(nuevoCosto).some(k => { const x = vacio(antes[k]), y = vacio(nuevoCosto[k]); return typeof y === 'number' ? +x !== y : x !== y; });
      if (cp != null && cambioCosto) {
        const r = await sb.from('costos').upsert({ codigo, costo_presentacion: cp, cant_presentacion: cant, costo_unidad: Math.round(cp / cant * 100) / 100, presentacion: $('iPres').value.trim() || null, proveedor: $('iProv').value.trim() || null, nota: $('iNota').value.trim() || null });
        if (r.error) throw r.error;
      }
      cerrar(); await cargar(); msg('ok', `Guardado: ${esc(codigo)}.`); setTimeout(() => msg(), 4000);
    } catch (ex) { err(esc(ex.message || ex)); }
    finally { b.disabled = false; }
  });

  // ---------- historial ----------
  const CAMPOS = { precio_venta: 'venta', precio_instalado: 'instalado', costo_unidad: 'costo/u', costo_presentacion: 'costo compra', cant_presentacion: 'rinde', activo: 'activo', descripcion: 'descripción', proveedor: 'proveedor' };
  const fmtCampo = (k, v) => k === 'activo' ? (v ? 'sí' : 'no') : (k === 'cant_presentacion' || k === 'descripcion' || k === 'proveedor') ? esc(v ?? '—') : cop(v);
  const igual = (x, y) => (x === '' ? null : x ?? null) === (y === '' ? null : y ?? null) || (x != null && y != null && +x === +y && String(+x) !== 'NaN');
  $('btnHist').addEventListener('click', async () => {
    $('modalHist').classList.add('on'); $('listaHist').innerHTML = '<li>Cargando…</li>';
    const [h, p] = await Promise.all([sb.from('cambios').select('*').order('fecha', { ascending: false }).limit(100), sb.from('perfiles').select('id, nombre, correo')]);
    if (h.error) { $('listaHist').innerHTML = `<li>${esc(h.error.message)}</li>`; return; }
    const nombres = new Map((p.data || []).map(x => [x.id, x.nombre || x.correo]));
    if (!h.data.length) { $('listaHist').innerHTML = '<li>Aún no hay cambios registrados. La carga inicial del catálogo no cuenta como cambio.</li>'; return; }
    $('listaHist').innerHTML = h.data.map(c => {
      const a = c.antes || {}, d = c.despues || {};
      const dif = Object.keys(CAMPOS).filter(k => (k in a || k in d) && !igual(a[k], d[k]))
        .map(k => `${CAMPOS[k]}: ${c.antes ? fmtCampo(k, a[k]) + ' → ' : ''}<b>${fmtCampo(k, d[k])}</b>`);
      const que = !c.antes ? 'creó' : !c.despues ? 'borró' : 'cambió';
      return `<li><b>${esc(nombres.get(c.usuario) || 'Sistema')}</b> ${que} <span class="cod">${esc(c.codigo)}</span> <small>(${c.tabla === 'costos' ? 'costo' : 'precio'})</small><br>${dif.join(' · ') || ''}<br><small>${new Date(c.fecha).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' })}</small></li>`;
    }).join('');
  });
  $('hCerrar').addEventListener('click', () => $('modalHist').classList.remove('on'));
  $('modalHist').addEventListener('click', e => { if (e.target.id === 'modalHist') $('modalHist').classList.remove('on'); });

})();
