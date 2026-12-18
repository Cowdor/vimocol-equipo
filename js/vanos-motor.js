/* Vimocol · Motor de vanos: fórmulas de descuento, despiece, precios, tiras y plano 2D
 *
 * - Medidas internas en milímetros (las recetas están en mm); en pantalla se muestran en cm.
 * - Precios: precio de venta del inventario. Costos solo si el usuario es admin (vienen de la tabla costos).
 * - Las fórmulas se evalúan con un analizador propio (sin eval): números, + - * / ( ), variables
 *   y min, max, ceil, floor, round, abs (también como Math.min, etc.).
 */
(function (root) {
  'use strict';

  // ---------- evaluador seguro de fórmulas ----------
  const FUNCS = { min: Math.min, max: Math.max, ceil: Math.ceil, floor: Math.floor, round: Math.round, abs: Math.abs, sqrt: Math.sqrt };
  function evaluar(expr, sc) {
    const s = String(expr == null ? '' : expr).trim() || '0';
    let i = 0;
    const err = m => { throw new Error(m + ' en «' + s + '»'); };
    const ws = () => { while (i < s.length && /\s/.test(s[i])) i++; };
    function primario() {
      ws();
      const c = s[i];
      if (c === '(') { i++; const v = suma(); ws(); if (s[i] !== ')') err('Falta cerrar un paréntesis'); i++; return v; }
      if (c === '-') { i++; return -primario(); }
      if (c === '+') { i++; return primario(); }
      if (c !== undefined && /[0-9.]/.test(c)) {
        const m = /^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/i.exec(s.slice(i));
        if (!m) err('Número mal escrito');
        i += m[0].length; return parseFloat(m[0]);
      }
      if (c !== undefined && /[A-Za-z_]/.test(c)) {
        const m = /^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)?/.exec(s.slice(i))[0];
        i += m.length;
        const nombre = m.startsWith('Math.') ? m.slice(5) : m;
        ws();
        if (s[i] === '(') {
          const f = FUNCS[nombre]; if (!f) err('Función desconocida ' + m);
          i++; const args = []; ws();
          if (s[i] !== ')') { for (;;) { args.push(suma()); ws(); if (s[i] === ',') { i++; continue; } break; } }
          if (s[i] !== ')') err('Falta cerrar un paréntesis'); i++;
          return f(...args);
        }
        if (m.includes('.') || !Object.prototype.hasOwnProperty.call(sc, nombre)) err('Variable desconocida ' + m);
        return +sc[nombre];
      }
      err(c === undefined ? 'La fórmula está incompleta' : 'Carácter no permitido «' + c + '»');
    }
    function producto() { let v = primario(); for (;;) { ws(); const c = s[i]; if (c === '*' || c === '/') { i++; const d = primario(); v = c === '*' ? v * d : v / d; } else return v; } }
    function suma() { let v = producto(); for (;;) { ws(); const c = s[i]; if (c === '+' || c === '-') { i++; const d = producto(); v = c === '+' ? v + d : v - d; } else return v; } }
    const r = suma(); ws();
    if (i < s.length) err('Sobra algo después de la fórmula');
    if (!isFinite(r)) err('El resultado no es un número');
    return r;
  }

  // ---------- utilidades ----------
  const COLN = { BM: 'Blanco / Mate', NE: 'Negro', MD: 'Maderato', NA: 'Natural', XX: 'Sin aluminio' };
  const ALU = { BM: '#e9eef1', NE: '#2a2d30', MD: '#8a5a33', NA: '#b9bec2', XX: '#9aa7ae' };
  const PAN_DEF = { 1: ['F'], 2: ['F', 'C'], 3: ['F', 'C', 'F'], 4: ['F', 'C', 'C', 'F'] };
  // Categorías de producto, en el orden en que se muestran
  const CATEGORIAS = ['Puertas - fachadas', 'Ventanas', 'Divisiones de baño', 'Vidrio - Películas'];
  const catDe = t => (t && t.categoria) || (t && /^DB-/.test(t.id) ? 'Divisiones de baño' : t && /^P[BC]-/.test(t.id) ? 'Puertas - fachadas' : 'Ventanas');
  const materialDe = t => (t && t.material) || 'Vidrio';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const cm = mm => (Math.round(+mm || 0) / 10).toLocaleString('es-CO', { maximumFractionDigits: 1, useGrouping: false });
  const paneles = v => { const n = +v.N || 1; return Array.isArray(v.paneles) && v.paneles.length === n ? v.paneles : (PAN_DEF[n] || Array(n).fill('C')); };
  const panTxt = v => paneles(v).join('-');
  const tipoVid = it => it.sistema === 'TEM' ? 'Templado' : (/espejo/i.test(it.descripcion) || it.sistema === 'ESP') ? 'Espejo' : /acr[ií]lico/i.test(it.descripcion) ? 'Acrílico' : 'Crudo';
  const colVid = it => { const d = (it.descripcion || '').toLowerCase(); if (it.categoria === 'Película') return /solar|polariz/.test(d) ? '#5d6b73' : /esmeril/.test(d) ? '#f1f5f7' : '#cfeaf4'; return /espejo/.test(d) ? '#c9d3da' : /bronce/.test(d) ? '#c9a77c' : /gris/.test(d) ? '#9aa3a8' : /reflectivo|lake|azul/.test(d) ? '#5f9fd0' : /grabado|miniboreal|acr[ií]lico/.test(d) ? '#e3ecef' : '#bfe6f5'; };

  // ---------- motor ----------
  // datos: { items:[{codigo,categoria,sistema,funcion,color,descripcion,unidad,precio_venta,precio_instalado,costo_unidad?,costo_presentacion?}], tipologias:[receta], params:{clave:valor} }
  function crear(datos) {
    const items = datos.items || [];
    const byCode = Object.fromEntries(items.map(i => [i.codigo, i]));
    const perfIdx = {};
    items.filter(i => i.categoria === 'Perfil' && i.activo !== false).forEach(i => { const k = i.sistema + '|' + i.funcion + '|' + i.color; if (!perfIdx[k]) perfIdx[k] = i; });
    const vidrios = items.filter(i => i.categoria === 'Vidrio' && i.activo !== false);
    const materiales = t => items.filter(i => i.categoria === materialDe(t) && i.activo !== false);
    const sinPrecio = it => it && it.precio_venta == null;
    const tip = datos.tipologias || [];
    const P = Object.assign({ largo_tira_mm: 6000, corte_sierra_mm: 4, desperdicio_vidrio: 0.15, mano_obra_m2: 0, instalacion_m2: 0, recargo_aluminio: 0 }, datos.params || {});
    const conCostos = !!datos.conCostos;
    const tipById = id => tip.find(t => t.id === id) || tip[0];
    const esCorr = v => (tipById(v.tip) || {}).dibujo === 'corrediza';

    function coloresDe(t) {
      if (!t || !t.perfiles.length) return ['XX'];
      return ['BM', 'NE', 'MD', 'NA'].filter(c => t.perfiles.every(p => perfIdx[p.sistema + '|' + p.funcion + '|' + c]));
    }
    function resolverAcc(codigos, color) { for (const c of codigos || []) { const k = c.replace('{COL}', color); if (byCode[k]) return byCode[k]; } return null; }
    function precioVid(it, inst) {
      const venta = inst && +it.precio_instalado ? +it.precio_instalado : (+it.precio_venta || 0);
      let costo = it.costo_unidad != null ? +it.costo_unidad : null;
      if (costo != null && it.categoria === 'Vidrio' && tipoVid(it) === 'Crudo') costo *= 1 + (+P.desperdicio_vidrio || 0);
      return { venta, costo, origen: inst && +it.precio_instalado ? 'instalado' : 'sin instalar' };
    }

    function calc(v) {
      const t = tipById(v.tip);
      const out = { t, err: null, perf: [], vid: [], acc: [], faltan: [], sc: null };
      const q = Math.max(1, +v.cant || 1);
      if (!t) { out.err = 'No hay tipologías cargadas'; return totalizar(out, v, q); }
      try {
        const sc = { A: +v.A, H: +v.H, N: +v.N || t.hojas_def || 1 };
        const pan = t.dibujo === 'corrediza' ? paneles(v) : [];
        sc.NC = pan.filter(x => x === 'C').length; sc.NF = pan.filter(x => x === 'F').length;
        for (const [k, e] of Object.entries(t.vars || {})) sc[k] = evaluar(e, sc);
        out.sc = sc;
        const recargo = 1 + (+P.recargo_aluminio || 0);
        out.perf = t.perfiles.map(p => {
          const it = perfIdx[p.sistema + '|' + p.funcion + '|' + v.color];
          const c1 = Math.round(evaluar(p.cant, sc)), largo = Math.round(evaluar(p.largo, sc)), cant = c1 * q, ml = cant * largo / 1000;
          if (!it) out.faltan.push(p.pieza); else if (sinPrecio(it)) out.faltan.push('precio de ' + it.codigo);
          if (largo > +P.largo_tira_mm) out.faltan.push(p.pieza + ' (más larga que la tira)');
          if (largo <= 0 && c1 > 0) out.faltan.push(p.pieza + ' (medida negativa: revise el vano)');
          return { ...p, it, cant, largo, ml, venta: it ? ml * (+it.precio_venta || 0) * recargo : 0, costo: it && it.costo_unidad != null ? ml * it.costo_unidad : null };
        }).filter(p => p.cant > 0);
        const itv = byCode[v.vidrio];
        let pv = 0;
        out.vid = t.vidrios.map(g => {
          const c1 = Math.round(evaluar(g.cant, sc)), w = Math.round(evaluar(g.ancho, sc)), h = Math.round(evaluar(g.alto, sc));
          pv += c1 * 2 * (w + h) / 1000;
          const cant = c1 * q, m2 = cant * Math.max(0, w) * Math.max(0, h) / 1e6, pr = itv ? precioVid(itv, v.inst) : { venta: 0, costo: null, origen: '' };
          if (!itv) out.faltan.push(materialDe(t).toLowerCase());
          else if (sinPrecio(itv) && !(v.inst && +itv.precio_instalado)) out.faltan.push('precio de ' + itv.descripcion);
          return { ...g, cant, w, h, m2, venta: m2 * pr.venta, costo: pr.costo != null ? m2 * pr.costo : null, origen: pr.origen };
        }).filter(g => g.cant > 0);
        sc.PV = pv;
        out.acc = t.accesorios.map(a => {
          const it = resolverAcc(a.codigos, v.color); const raw = evaluar(a.cant, sc);
          const cant = (it && it.unidad === 'm' ? Math.round(raw * 100) / 100 : Math.ceil(raw - 1e-9)) * q;
          if (!it) out.faltan.push(a.nombre); else if (sinPrecio(it)) out.faltan.push('precio de ' + it.codigo);
          return { ...a, it, cant, venta: it ? cant * (+it.precio_venta || 0) : 0, costo: it && it.costo_unidad != null ? cant * it.costo_unidad : null };
        }).filter(a => a.cant > 0);
      } catch (e) { out.err = e.message; }
      return totalizar(out, v, q);
    }
    function totalizar(out, v, q) {
      const s = (a, k) => a.reduce((x, y) => x + (y[k] || 0), 0);
      out.m2vano = (+v.A || 0) * (+v.H || 0) / 1e6 * q;
      out.ml = s(out.perf, 'ml'); out.m2vid = s(out.vid, 'm2');
      out.ventaPerf = s(out.perf, 'venta'); out.ventaVid = s(out.vid, 'venta'); out.ventaAcc = s(out.acc, 'venta');
      out.material = out.ventaPerf + out.ventaVid + out.ventaAcc;
      out.manoObra = out.m2vano * (+P.mano_obra_m2 || 0);
      out.instalacion = v.inst ? out.m2vano * (+P.instalacion_m2 || 0) : 0;
      out.venta = out.material + out.manoObra + out.instalacion;
      out.costo = conCostos ? s(out.perf, 'costo') + s(out.vid, 'costo') + s(out.acc, 'costo') : null;
      return out;
    }

    // Tiras de aluminio: cortes de mayor a menor en tiras de L mm, con pérdida de sierra
    function optimizar(vanos) {
      const L = +P.largo_tira_mm, k = +P.corte_sierra_mm, cuts = {}, meta = {};
      for (const v of vanos) {
        const r = calc(v); if (r.err) continue;
        for (const p of r.perf) { if (!p.it) continue; (cuts[p.it.codigo] = cuts[p.it.codigo] || []); meta[p.it.codigo] = p.it; for (let i = 0; i < p.cant; i++) cuts[p.it.codigo].push({ l: p.largo, v: v.codigo }); }
      }
      return Object.entries(cuts).map(([c, arr]) => {
        arr.sort((a, b) => b.l - a.l);
        const bars = [], largas = [];
        for (const x of arr) {
          if (x.l > L) { largas.push(x); continue; }
          let b = bars.find(b => b.rest >= x.l);
          if (!b) { b = { rest: L, cuts: [] }; bars.push(b); }
          b.cuts.push(x); b.rest -= x.l + k; if (b.rest < 0) b.rest = 0;
        }
        const usado = arr.reduce((s, x) => s + x.l, 0), n = bars.length, it = meta[c];
        return { codigo: c, it, n, bars, largas, usado, desp: n ? 1 - usado / (n * L) : 0, costo: conCostos && it.costo_presentacion != null ? n * it.costo_presentacion : null };
      }).sort((a, b) => a.codigo.localeCompare(b.codigo));
    }

    // Plano 2D acotado en cm. Colores fijos (sirve en pantalla y para el PDF).
    function plano(v, r, opc = {}) {
      const t = r.t, A = +v.A, H = +v.H, N = +v.N || 1; if (!t || !(A > 0 && H > 0)) return '';
      const AMB = '#c7641b', CY2 = '#1F5F8B', INK = '#0F2A3A';
      const M = Math.max(A, H), pad = M * .2, fs = M / 26, sw = M / 320, f = Math.max(28, Math.min(A, H) * .045);
      const alu = ALU[v.color] || '#9aa7ae', gl = byCode[v.vidrio] ? colVid(byCode[v.vidrio]) : '#bfe6f5';
      const st = `stroke="${INK}" stroke-width="${sw}"`;
      let g = '';
      const rect = (x, y, w, h, fill, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" ${st} ${extra}/>`;
      const vidrio = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#fff"/>` + rect(x, y, w, h, gl, 'fill-opacity=".6"') + `<path d="M${x + w * .15} ${y + h * .8}L${x + w * .35} ${y + h * .2}M${x + w * .25} ${y + h * .85}L${x + w * .42} ${y + h * .4}" stroke="#fff" stroke-width="${sw * 1.6}" opacity=".7"/>`;
      const txt = (x, y, s, o = '', tam = fs) => `<text x="${x}" y="${y}" font-size="${tam}" text-anchor="middle" fill="${INK}" ${o}>${esc(s)}</text>`;
      const flecha = (cx, cy, dir) => { const a = Math.min(A / N, H) * .18; return `<path d="M${cx - a * dir} ${cy}H${cx + a * dir}M${cx + a * dir - a * .35 * dir} ${cy - a * .3}L${cx + a * dir} ${cy}L${cx + a * dir - a * .35 * dir} ${cy + a * .3}" fill="none" stroke="${AMB}" stroke-width="${sw * 2.4}" stroke-linecap="round" stroke-linejoin="round"/>`; };
      const cotas = [];
      if (t.dibujo === 'fijo_batiente') {
        const PU = (r.sc && r.sc.PU) || A / 2, wf = A - PU;
        g += vidrio(0, 0, wf - 5, H) + txt((wf - 5) / 2, H / 2, 'FIJO', 'font-weight="700"');
        g += vidrio(wf + 5, 0, PU - 5, H - 10) + `<path d="M${A} 0L${wf + 5} ${(H - 10) / 2}L${A} ${H - 10}" fill="none" stroke="${AMB}" stroke-width="${sw * 1.5}" stroke-dasharray="${fs * .6} ${fs * .4}"/>`;
        [H * .15, H * .85].forEach(y => { g += `<rect x="${wf - fs * .35}" y="${y - fs * .4}" width="${fs * .7}" height="${fs * .8}" fill="#4b5a63"/>`; });
        cotas.push([0, wf, 'Fijo ' + cm(wf)], [wf, A, 'Puerta ' + cm(PU)]);
      } else if (t.dibujo === 'solo_vidrio') {
        const hol = Math.max(f * .35, 12);
        g += `<rect x="0" y="0" width="${A}" height="${H}" fill="none" stroke="#4b5a63" stroke-width="${f * .5}" stroke-dasharray="${f * .9} ${f * .5}"/>`;
        g += vidrio(hol, hol, A - 2 * hol, H - 2 * hol) + txt(A / 2, H / 2, 'VIDRIO', 'font-weight="700"');
        g += txt(A / 2, H - hol - fs * .5, 'marco existente', '', fs * .55);
      } else if (t.dibujo === 'pelicula') {
        g += `<rect x="0" y="0" width="${A}" height="${H}" fill="#fff" stroke="#4b5a63" stroke-width="${sw * 1.5}"/>`;
        g += `<rect x="0" y="0" width="${A}" height="${H}" fill="${gl}" fill-opacity=".75" ${st}/>`;
        let l = ''; for (let x = -H; x < A; x += Math.max(A, H) / 9) l += `M${Math.max(0, x)} ${Math.max(0, -x)}L${Math.min(A, x + H)} ${Math.min(H, A - x)}`;
        g += `<path d="${l}" stroke="#fff" stroke-width="${sw * 1.2}" opacity=".55"/>` + txt(A / 2, H / 2, 'PELÍCULA', 'font-weight="700"');
      } else {
        g += rect(0, 0, A, H, alu);
        const x0 = f, y0 = f, W = A - 2 * f, Hh = H - 2 * f;
        if (t.dibujo === 'corrediza') {
          const w = W / N, ov = Math.min(f * .8, w * .08), pan = paneles(v);
          for (let i = 0; i < N; i++) {
            const x = x0 + i * w - (i ? ov / 2 : 0), ww = w + (i && i < N - 1 ? ov : ov / 2), cx = x + ww / 2, cy = y0 + Hh * .5;
            g += rect(x, y0, ww, Hh, alu) + vidrio(x + f * .55, y0 + f * .55, ww - f * 1.1, Hh - f * 1.1);
            if (pan[i] === 'F') g += txt(cx, cy + fs * .35, 'FIJO', 'font-weight="700"');
            else { const izq = i > 0, der = i < N - 1; g += izq && der ? flecha(cx, cy, 1) + flecha(cx, cy, -1) : flecha(cx, cy, izq ? -1 : 1); }
          }
          const HA = r.sc && r.sc.HA;
          if (N > 1) for (let i = 0; i < N; i++) cotas.push([i * A / N, (i + 1) * A / N, HA ? (pan[i] === 'F' ? 'Fijo ' : 'Corrediza ') + cm(HA) : '']);
        } else if (t.dibujo === 'proyectante') {
          g += rect(x0, y0, W, Hh, alu) + vidrio(x0 + f * .55, y0 + f * .55, W - f * 1.1, Hh - f * 1.1);
          g += `<path d="M${x0} ${y0 + Hh}L${x0 + W / 2} ${y0}L${x0 + W} ${y0 + Hh}" fill="none" stroke="${AMB}" stroke-width="${sw * 1.5}" stroke-dasharray="${fs * .6} ${fs * .4}"/>`;
          g += txt(x0 + W / 2, y0 + Hh + f * .75 + fs * .35, 'abre hacia afuera', '', fs * .6);
        } else if (t.dibujo === 'batiente') {
          g += rect(x0, y0, W, H - y0, alu) + vidrio(x0 + f * .55, y0 + f * .55, W - f * 1.1, H - y0 - f * 1.6);
          g += `<path d="M${x0 + W} ${y0}L${x0} ${y0 + (H - y0) / 2}L${x0 + W} ${H}" fill="none" stroke="${AMB}" stroke-width="${sw * 1.5}" stroke-dasharray="${fs * .6} ${fs * .4}"/>`;
          g += `<rect x="${x0 + W - f * 1.4}" y="${H * .48}" width="${f * .5}" height="${f * 2.2}" rx="${f * .2}" fill="#4b5a63"/>`;
        } else {
          g += vidrio(x0, y0, W, Hh) + txt(A / 2, H / 2, 'FIJO', 'font-weight="700"');
        }
      }
      const tk = fs * .5, cs = `stroke="${AMB}" stroke-width="${sw}"`, yb = H + pad * .42, xr = A + pad * .42;
      let c = `<path d="M0 ${H + tk}V${yb + tk}M${A} ${H + tk}V${yb + tk}M0 ${yb}H${A}" ${cs}/><path d="M${-tk} ${yb + tk}L${tk} ${yb - tk}M${A - tk} ${yb + tk}L${A + tk} ${yb - tk}" ${cs}/>`;
      c += `<text x="${A / 2}" y="${yb - fs * .35}" font-size="${fs}" font-weight="700" text-anchor="middle" fill="${AMB}">${cm(A)} cm</text>`;
      c += `<path d="M${A + tk} 0H${xr + tk}M${A + tk} ${H}H${xr + tk}M${xr} 0V${H}" ${cs}/><path d="M${xr - tk} ${tk}L${xr + tk} ${-tk}M${xr - tk} ${H + tk}L${xr + tk} ${H - tk}" ${cs}/>`;
      c += `<text x="${xr + fs * .4}" y="${H / 2}" font-size="${fs}" font-weight="700" text-anchor="middle" fill="${AMB}" transform="rotate(-90 ${xr + fs * .4} ${H / 2})" dy="-.2em">${cm(H)} cm</text>`;
      const yt = -pad * .32;
      cotas.forEach(([a, b, s]) => { c += `<path d="M${a} ${yt}H${b}M${a} ${yt - tk}V${yt + tk}M${b} ${yt - tk}V${yt + tk}" ${cs}/>`; if (s) c += `<text x="${(a + b) / 2}" y="${yt - fs * .35}" font-size="${fs * .75}" text-anchor="middle" fill="${AMB}">${esc(s)}</text>`; });
      const head = opc.sinTitulo ? '' : `<text x="${-pad * .85}" y="${-pad * .62}" font-size="${fs * .9}" font-weight="800" fill="${CY2}">${esc(v.codigo)} · ${esc(t.nombre)}</text>`;
      const dims = opc.ancho ? ` width="${opc.ancho}" height="${opc.alto}"` : '';
      return `<svg xmlns="http://www.w3.org/2000/svg"${dims} viewBox="${-pad} ${-pad * .9} ${A + pad * 2} ${H + pad * 1.8}" preserveAspectRatio="xMidYMid meet" font-family="Inter, Arial, sans-serif" color="${INK}" role="img" aria-label="Plano del vano ${esc(v.codigo)}">${head}${g}${c}</svg>`;
    }

    // Ícono pequeño de la estructura (tarjetas)
    function icono(t, v) {
      const flechaIco = (cx, dir) => { const r = `M${cx - 8} 30h16m-5-5 5 5-5 5`, l = `M${cx + 8} 30h-16m5-5-5 5 5 5`; return `<path d="${dir === 0 ? r + l : dir > 0 ? r : l}" fill="none" stroke="#c7641b" stroke-width="2.5" stroke-linecap="round"/>`; };
      const N = v ? (+v.N || 1) : t.hojas_def, pan = t.dibujo === 'corrediza' ? (v ? paneles(v) : (PAN_DEF[N] || [])) : [];
      const gl = 'fill="#bfe6f5" stroke="currentColor" stroke-width="1.5"', F = (x, s) => `<text x="${x}" y="34" font-size="11" text-anchor="middle" fill="currentColor" font-weight="800">${s}</text>`;
      let g = '<rect x="2" y="2" width="76" height="56" rx="2" fill="none" stroke="currentColor" stroke-width="3"/>';
      if (t.dibujo === 'corrediza') { const w = 72 / N; for (let i = 0; i < N; i++) { const x = 4 + i * w, cx = x + w / 2; g += `<rect x="${x + 1}" y="5" width="${w - 2}" height="50" ${gl}/>`; g += pan[i] === 'F' ? F(cx, 'F') : flechaIco(cx, i > 0 && i < N - 1 ? 0 : i > 0 ? -1 : 1); } }
      else if (t.dibujo === 'proyectante') g += `<rect x="7" y="7" width="66" height="46" ${gl}/><path d="M7 53 40 7 73 53" fill="none" stroke="#c7641b" stroke-width="2" stroke-dasharray="4 3"/>`;
      else if (t.dibujo === 'batiente') g += `<rect x="7" y="7" width="66" height="51" ${gl}/><path d="M73 7 7 32 73 58" fill="none" stroke="#c7641b" stroke-width="2" stroke-dasharray="4 3"/>`;
      else if (t.dibujo === 'solo_vidrio') g = `<rect x="3" y="3" width="74" height="54" fill="none" stroke="currentColor" stroke-width="3" stroke-dasharray="6 4"/><rect x="9" y="9" width="62" height="42" ${gl}/>${F(40, 'VIDRIO')}`;
      else if (t.dibujo === 'pelicula') g = `<rect x="4" y="4" width="72" height="52" fill="#cfeaf4" stroke="currentColor" stroke-width="2"/><path d="M4 30 30 4M4 56 56 4M28 56 76 8M54 56 76 34" stroke="#fff" stroke-width="2.5"/>${F(40, 'PELÍCULA')}`;
      else if (t.dibujo === 'fijo_batiente') g = `<rect x="3" y="3" width="36" height="54" ${gl}/><rect x="41" y="3" width="36" height="54" ${gl}/>${F(21, 'F')}<path d="M77 3 41 30 77 57" fill="none" stroke="#c7641b" stroke-width="2" stroke-dasharray="4 3"/>`;
      else g += `<rect x="7" y="7" width="66" height="46" ${gl}/>${F(40, 'FIJO')}`;
      return `<svg class="ico" viewBox="0 0 80 60" width="80" height="60" aria-hidden="true">${g}</svg>`;
    }

    // Descripción de un vano para la cotización
    function descripcion(v) {
      const t = tipById(v.tip) || { nombre: v.tip };
      const vid = byCode[v.vidrio];
      return [t.nombre + (esCorr(v) ? ' (' + panTxt(v).replace(/F/g, 'Fijo').replace(/C/g, 'Corrediza').replace(/-/g, ', ') + ')' : ''),
        v.color && v.color !== 'XX' ? 'aluminio ' + COLN[v.color].toLowerCase() : null,
        vid ? vid.descripcion.replace(/\s*\(lámina[^)]*\)/i, '') : null,
        `${cm(v.A)} × ${cm(v.H)} cm`].filter(Boolean).join(' · ');
    }

    return { P, items, byCode, vidrios, materiales, materialDe, catDe, tip, tipById, esCorr, coloresDe, calc, optimizar, plano, icono, descripcion, conCostos };
  }

  const API = { crear, evaluar, cm, esc, COLN, ALU, PAN_DEF, paneles, panTxt, tipoVid, CATEGORIAS, catDe, materialDe };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.VMV = API;
})(typeof self !== 'undefined' ? self : this);
