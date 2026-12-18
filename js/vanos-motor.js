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


  // ---------- formas irregulares ----------
  // v.forma: 'rect' | 'circulo' | 'medio_punto' | 'arco' | 'triangulo' | 'inclinado' | 'punta' | 'libre'
  // v.fm: medidas de la forma en mm. Devuelve el rectángulo que la contiene (w, h), área y perímetro reales,
  // el contorno para dibujar (d, en mm, y hacia abajo) y textos de cotas.
  const FORMAS = {
    circulo: { nombre: 'Círculo', campos: [['d', 'Diámetro']] },
    medio_punto: { nombre: 'Medio punto', campos: [['a', 'Ancho']] },
    arco: { nombre: 'Arco rebajado', campos: [['a', 'Ancho'], ['hl', 'Alto lado'], ['hc', 'Alto centro']] },
    triangulo: { nombre: 'Triángulo', campos: [['b', 'Base'], ['h', 'Alto'], ['p', 'Punta desde la izq.']] },
    inclinado: { nombre: 'Inclinado', campos: [['a', 'Ancho'], ['hi', 'Alto izq.'], ['hd', 'Alto der.']] },
    punta: { nombre: 'Punta', campos: [['a', 'Ancho'], ['hl', 'Alto lado'], ['hp', 'Alto punta']] },
    libre: { nombre: 'Silueta dibujada', campos: [] },
  };
  const esIrregular = v => !!(v && v.forma && v.forma !== 'rect');
  const hyp = (x, y) => Math.sqrt(x * x + y * y);
  function geometria(v) {
    const f = v.fm || {}, n = k => +f[k] || 0, R = { err: null, avisos: [], cotas: [] };
    const listo = (w, h, area, perim, d) => Object.assign(R, { w: Math.round(w), h: Math.round(h), area, perim, d });
    switch (v.forma) {
      case 'circulo': { const d = n('d'); if (!d) return { err: 'Falta el diámetro' }; R.cotas.push('Ø ' + cm(d) + ' cm'); return listo(d, d, Math.PI * d * d / 4, Math.PI * d, `M0 ${d / 2}A${d / 2} ${d / 2} 0 1 1 ${d} ${d / 2}A${d / 2} ${d / 2} 0 1 1 0 ${d / 2}Z`); }
      case 'medio_punto': { const a = n('a'); if (!a) return { err: 'Falta el ancho' }; const r = a / 2; return listo(a, r, Math.PI * r * r / 2, a + Math.PI * r, `M0 ${r}A${r} ${r} 0 0 1 ${a} ${r}Z`); }
      case 'arco': {
        const a = n('a'), hl = n('hl'), hc = n('hc');
        if (!a || !hl || !hc) return { err: 'Faltan medidas' };
        if (hc <= hl) return { err: 'El alto del centro debe ser mayor que el del lado' };
        const fl = hc - hl, Rr = (fl * fl + a * a / 4) / (2 * fl), seg = Rr * Rr * Math.acos((Rr - fl) / Rr) - (Rr - fl) * Math.sqrt(2 * Rr * fl - fl * fl);
        R.cotas.push('Alto lado ' + cm(hl) + ' cm');
        return listo(a, hc, a * hl + seg, a + 2 * hl + 2 * Rr * Math.asin(Math.min(1, a / (2 * Rr))), `M0 ${hc}L0 ${fl}A${Rr} ${Rr} 0 0 1 ${a} ${fl}L${a} ${hc}Z`);
      }
      case 'triangulo': {
        const b = n('b'), h = n('h'), p = f.p != null && f.p !== '' ? n('p') : b / 2;
        if (!b || !h) return { err: 'Faltan base y alto' };
        if (p < 0 || p > b) return { err: 'La punta debe quedar dentro de la base' };
        R.cotas.push('Punta a ' + cm(p) + ' cm de la izq.');
        return listo(b, h, b * h / 2, b + hyp(p, h) + hyp(b - p, h), `M0 ${h}L${p} 0L${b} ${h}Z`);
      }
      case 'inclinado': {
        const a = n('a'), hi = n('hi'), hd = n('hd'), H = Math.max(hi, hd);
        if (!a || !hi || !hd) return { err: 'Faltan medidas' };
        R.cotas.push('Alto izq. ' + cm(hi) + ' · der. ' + cm(hd) + ' · lado inclinado ' + cm(hyp(a, hi - hd)) + ' cm');
        return listo(a, H, a * (hi + hd) / 2, a + hi + hd + hyp(a, hi - hd), `M0 ${H}L0 ${H - hi}L${a} ${H - hd}L${a} ${H}Z`);
      }
      case 'punta': {
        const a = n('a'), hl = n('hl'), hp = n('hp');
        if (!a || !hl || !hp) return { err: 'Faltan medidas' };
        if (hp <= hl) return { err: 'El alto de la punta debe ser mayor que el del lado' };
        R.cotas.push('Alto lado ' + cm(hl) + ' cm');
        return listo(a, hp, a * hl + a * (hp - hl) / 2, a + 2 * hl + 2 * hyp(a / 2, hp - hl), `M0 ${hp}L0 ${hp - hl}L${a / 2} 0L${a} ${hp - hl}L${a} ${hp}Z`);
      }
      case 'libre': return libre(f, R);
    }
    return { err: 'Forma desconocida' };
  }
  // Silueta dibujada: puntos sobre una cuadrícula + medida real de cada lado. La escala sale de las medidas.
  function libre(f, R) {
    const pts = Array.isArray(f.pts) ? f.pts : [], n = pts.length, lados = f.lados || [], curvas = f.curvas || {};
    if (n < 3 || !f.cerrada) return { err: 'Dibuje la silueta y ciérrela' };
    const dib = i => { const a = pts[i], b = pts[(i + 1) % n]; return hyp(b[0] - a[0], b[1] - a[1]); };
    let sr = 0, sd = 0;
    for (let i = 0; i < n; i++) if (+lados[i] > 0) { sr += +lados[i]; sd += dib(i); }
    if (!sd) return { err: 'Escriba la medida de al menos un lado' };
    const k = sr / sd, P = pts.map(([x, y]) => [x * k, y * k]);
    let cx = 0, cy = 0; for (const [x, y] of P) { cx += x / n; cy += y / n; }
    let area = 0; for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
    area = Math.abs(area) / 2;
    let perim = 0, d = `M${P[0][0]} ${P[0][1]}`; const extra = [];
    for (let i = 0; i < n; i++) {
      const a = P[i], b = P[(i + 1) % n], c = hyp(b[0] - a[0], b[1] - a[1]), fl = +curvas[i] || 0, real = +lados[i] > 0 ? +lados[i] : c;
      if (+lados[i] > 0 && Math.abs(+lados[i] - c) / +lados[i] > 0.15) R.avisos.push(`El lado ${String.fromCharCode(97 + i)} no se parece al dibujo: revise la medida o mueva los puntos`);
      if (fl > 0 && c > 0) {
        const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2; let nx = (b[1] - a[1]) / c, ny = -(b[0] - a[0]) / c;
        if ((mx + nx - cx) ** 2 + (my + ny - cy) ** 2 < (mx - cx) ** 2 + (my - cy) ** 2) { nx = -nx; ny = -ny; }
        d += `Q${mx + nx * 2 * fl} ${my + ny * 2 * fl} ${b[0]} ${b[1]}`; extra.push([mx + nx * fl, my + ny * fl]);
        area += 2 / 3 * c * fl; perim += Math.sqrt(real * real + 16 / 3 * fl * fl);
      } else { d += `L${b[0]} ${b[1]}`; perim += real; }
    }
    d += 'Z';
    const todos = P.concat(extra), x0 = Math.min(...todos.map(p => p[0])), y0 = Math.min(...todos.map(p => p[1]));
    const w = Math.max(...todos.map(p => p[0])) - x0, h = Math.max(...todos.map(p => p[1])) - y0;
    if (+f.diag > 0 && n >= 4) { const dd = hyp(P[2][0] - P[0][0], P[2][1] - P[0][1]); if (Math.abs(+f.diag - dd) / +f.diag > 0.1) R.avisos.push('La diagonal no cuadra con los lados: revise las medidas'); }
    if (n >= 4 && !(+f.diag > 0)) R.avisos.push('Falta la diagonal (del punto 1 al 3) para fijar la forma');
    R.k = k; R.x0 = x0; R.y0 = y0; R.P = P;
    return Object.assign(R, { w: Math.round(w), h: Math.round(h), area, perim, d: d.replace(/(-?\d+\.\d+)/g, m => (+m).toFixed(1)), dx: -x0, dy: -y0 });
  }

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
    const tipDe = id => tip.find(t => t.id === id) || null;
    const esCorr = v => (tipDe(v.tip) || {}).dibujo === 'corrediza';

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

    function calc(v0) {
      const t = tipDe(v0.tip);
      const out = { t, err: null, perf: [], vid: [], acc: [], faltan: [], sc: null, geo: null };
      const q = Math.max(1, +v0.cant || 1);
      let v = v0;
      if (esIrregular(v0)) {
        const g = geometria(v0); out.geo = g;
        if (g.err) { out.err = g.err; return totalizar(out, v0, q); }
        v = { ...v0, A: g.w, H: g.h };
      }
      if (!t) { out.err = 'Falta escoger el sistema'; return totalizar(out, v, q); }
      if (!(+v.A > 0 && +v.H > 0)) { out.err = 'Faltan las medidas'; return totalizar(out, v, q); }
      // si las hojas tomadas en obra no existen en este sistema, se calcula con las del sistema
      if (!t.hojas.includes(+v.N)) v = { ...v, N: t.hojas_def || t.hojas[0] || 1 };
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
          const rec = out.geo ? 1 + (+P.recargo_irregular || 0) : 1;
          return { ...g, cant, w, h, m2, venta: m2 * pr.venta * rec, costo: pr.costo != null ? m2 * pr.costo : null, origen: pr.origen };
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
      out.m2vano = (out.geo && !out.geo.err ? out.geo.area : (+v.A || 0) * (+v.H || 0)) / 1e6 * q;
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
      if (r.geo) return planoForma(v, r, opc);
      const t = r.t || { dibujo: (+v.N || 1) > 1 ? 'corrediza' : 'fija', nombre: opc.nombre || 'Vano' };
      const A = +v.A, H = +v.H, N = +v.N || 1; if (!(A > 0 && H > 0)) return '';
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
      } else if (t.dibujo === 'espejo') {
        g += `<rect x="0" y="0" width="${A}" height="${H}" fill="#c9d3da" stroke="${INK}" stroke-width="${sw * 2}"/>`;
        g += `<path d="M${A * .12} ${H * .55}L${A * .45} ${H * .12}M${A * .2} ${H * .75}L${A * .62} ${H * .2}" stroke="#fff" stroke-width="${sw * 3}" opacity=".8"/>` + txt(A / 2, H / 2 + fs * .35, 'ESPEJO', 'font-weight="700"');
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

    // Plano de una forma irregular, con el rectángulo que la contiene acotado
    function planoForma(v, r, opc = {}) {
      const g = r.geo; if (!g || g.err) return '';
      const A = g.w, H = g.h, AMB = '#c7641b', CY2 = '#1F5F8B', INK = '#0F2A3A';
      const M = Math.max(A, H), pad = M * .22, fs = M / 24, sw = M / 300;
      const gl = byCode[v.vidrio] ? colVid(byCode[v.vidrio]) : '#bfe6f5';
      const tr = g.dx != null ? ` transform="translate(${g.dx.toFixed(1)} ${g.dy.toFixed(1)})"` : '';
      let c = `<rect x="0" y="0" width="${A}" height="${H}" fill="none" stroke="#9fb3bf" stroke-width="${sw}" stroke-dasharray="${fs * .5} ${fs * .4}"/>`;
      c += `<path d="${g.d}"${tr} fill="${gl}" fill-opacity=".75" stroke="${INK}" stroke-width="${sw * 2.2}" stroke-linejoin="round"/>`;
      if (v.forma === 'libre' && g.P) {
        const n = g.P.length, L = (v.fm && v.fm.lados) || [];
        g.P.forEach(([x, y], i) => {
          const b = g.P[(i + 1) % n], mx = (x + b[0]) / 2 + g.dx, my = (y + b[1]) / 2 + g.dy;
          c += `<circle cx="${(x + g.dx).toFixed(1)}" cy="${(y + g.dy).toFixed(1)}" r="${fs * .25}" fill="${INK}"/>`;
          c += `<text x="${mx.toFixed(1)}" y="${my.toFixed(1)}" font-size="${fs * .8}" font-weight="700" text-anchor="middle" fill="${CY2}" paint-order="stroke" stroke="#fff" stroke-width="${fs * .25}">${String.fromCharCode(97 + i)}${+L[i] > 0 ? ' ' + cm(L[i]) : ''}</text>`;
        });
        if (n >= 4 && +v.fm.diag > 0) c += `<path d="M${(g.P[0][0] + g.dx).toFixed(1)} ${(g.P[0][1] + g.dy).toFixed(1)}L${(g.P[2][0] + g.dx).toFixed(1)} ${(g.P[2][1] + g.dy).toFixed(1)}" stroke="${AMB}" stroke-width="${sw * 1.4}" stroke-dasharray="${fs * .5} ${fs * .4}"/>`;
      }
      const tk = fs * .5, cs = `stroke="${AMB}" stroke-width="${sw}"`, yb = H + pad * .42, xr = A + pad * .42;
      c += `<path d="M0 ${H + tk}V${yb + tk}M${A} ${H + tk}V${yb + tk}M0 ${yb}H${A}" ${cs}/><text x="${A / 2}" y="${yb - fs * .35}" font-size="${fs}" font-weight="700" text-anchor="middle" fill="${AMB}">${cm(A)} cm</text>`;
      c += `<path d="M${A + tk} 0H${xr + tk}M${A + tk} ${H}H${xr + tk}M${xr} 0V${H}" ${cs}/><text x="${xr + fs * .4}" y="${H / 2}" font-size="${fs}" font-weight="700" text-anchor="middle" fill="${AMB}" transform="rotate(-90 ${xr + fs * .4} ${H / 2})" dy="-.2em">${cm(H)} cm</text>`;
      const notas = (g.cotas || []).map((t, i) => `<text x="${-pad * .85}" y="${H + pad * .95 + i * fs * 1.1}" font-size="${fs * .75}" fill="${INK}">${esc(t)}</text>`).join('');
      const head = opc.sinTitulo ? '' : `<text x="${-pad * .85}" y="${-pad * .55}" font-size="${fs * .9}" font-weight="800" fill="${CY2}">${esc(v.codigo || '')} · ${esc(FORMAS[v.forma] ? FORMAS[v.forma].nombre : '')}</text>`;
      const dims = opc.ancho ? ` width="${opc.ancho}" height="${opc.alto}"` : '';
      const extraH = (g.cotas || []).length * fs * 1.1;
      return `<svg xmlns="http://www.w3.org/2000/svg"${dims} viewBox="${-pad} ${-pad * .8} ${A + pad * 2} ${H + pad * 1.8 + extraH}" preserveAspectRatio="xMidYMid meet" font-family="Inter, Arial, sans-serif" role="img" aria-label="Plano del vano ${esc(v.codigo || '')}">${head}${c}${notas}</svg>`;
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
      else if (t.dibujo === 'espejo') g = `<rect x="6" y="4" width="68" height="52" rx="2" fill="#c9d3da" stroke="currentColor" stroke-width="2.5"/><path d="M14 36L32 12M20 46L44 16" stroke="#fff" stroke-width="3"/>${F(48, 'ESP')}`;
      else if (t.dibujo === 'solo_vidrio') g = `<rect x="3" y="3" width="74" height="54" fill="none" stroke="currentColor" stroke-width="3" stroke-dasharray="6 4"/><rect x="9" y="9" width="62" height="42" ${gl}/>${F(40, 'VIDRIO')}`;
      else if (t.dibujo === 'pelicula') g = `<rect x="4" y="4" width="72" height="52" fill="#cfeaf4" stroke="currentColor" stroke-width="2"/><path d="M4 30 30 4M4 56 56 4M28 56 76 8M54 56 76 34" stroke="#fff" stroke-width="2.5"/>${F(40, 'PELÍCULA')}`;
      else if (t.dibujo === 'fijo_batiente') g = `<rect x="3" y="3" width="36" height="54" ${gl}/><rect x="41" y="3" width="36" height="54" ${gl}/>${F(21, 'F')}<path d="M77 3 41 30 77 57" fill="none" stroke="#c7641b" stroke-width="2" stroke-dasharray="4 3"/>`;
      else g += `<rect x="7" y="7" width="66" height="46" ${gl}/>${F(40, 'FIJO')}`;
      return `<svg class="ico" viewBox="0 0 80 60" width="80" height="60" aria-hidden="true">${g}</svg>`;
    }

    // Descripción de un vano para la cotización
    function descripcion(v) {
      const t = tipDe(v.tip), vid = byCode[v.vidrio], irr = esIrregular(v), g = irr ? geometria(v) : null;
      const med = g ? (g.err ? '' : v.forma === 'circulo' ? `Ø ${cm(g.w)} cm` : `${cm(g.w)} × ${cm(g.h)} cm (rectángulo que la contiene)`) : `${cm(v.A)} × ${cm(v.H)} cm`;
      return [(t ? t.nombre : 'Vano') + (irr ? ', forma ' + FORMAS[v.forma].nombre.toLowerCase() : esCorr(v) ? ' (' + panTxt(v).replace(/F/g, 'Fijo').replace(/C/g, 'Corrediza').replace(/-/g, ', ') + ')' : ''),
        t && t.perfiles.length && v.color && v.color !== 'XX' ? 'aluminio ' + COLN[v.color].toLowerCase() : null,
        vid ? vid.descripcion.replace(/\s*\(lámina[^)]*\)/i, '') : null, med].filter(Boolean).join(' · ');
    }

    return { P, items, byCode, vidrios, materiales, materialDe, catDe, tip, tipById, tipDe, planoForma, esCorr, coloresDe, calc, optimizar, plano, icono, descripcion, conCostos };
  }

  const API = { crear, geometria, FORMAS, esIrregular, evaluar, cm, esc, COLN, ALU, PAN_DEF, paneles, panTxt, tipoVid, CATEGORIAS, catDe, materialDe };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.VMV = API;
})(typeof self !== 'undefined' ? self : this);
