/* Vimocol · Motor de optimización de cortes 2D (tipo guillotina)
 *
 * Problema: sacar piezas rectangulares de láminas (vidrio, espejo, acrílico) o de un rollo
 * (película, vinilo) con el menor desperdicio posible.
 *
 * Método:
 *  1. Constructor "guillotina" (Jylänki, "A Thousand Ways to Pack the Bin"): cada pieza se ubica
 *     en un espacio libre y el espacio se parte con cortes de borde a borde. Así todo plano
 *     resultante se puede cortar de verdad en vidrio (rayar y partir).
 *  2. Barrido de reglas: varios órdenes de piezas × reglas de elección de espacio × reglas de partición.
 *  3. Búsqueda local con recocido simulado sobre el orden de las piezas y las reglas, con semilla fija
 *     (la misma lista da siempre el mismo plano).
 *
 * Cada corte resta "kerf" (pérdida por corte, p. ej. 0,3 mm en vidrio, 0 en película).
 * El resultado guarda el árbol de cortes, de donde sale la secuencia de cortes para el taller.
 *
 * Funciona en el navegador, en un Web Worker y en Node (pruebas).
 */
(function (root) {
  'use strict';

  const EPS = 1e-6;

  // ---------- utilidades ----------
  function rng(seed) { // mulberry32
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

  // ---------- reglas ----------
  const ORDENES = {
    area: (a, b) => b.w * b.h - a.w * a.h || Math.max(b.w, b.h) - Math.max(a.w, a.h),
    ladoMayor: (a, b) => Math.max(b.w, b.h) - Math.max(a.w, a.h) || b.w * b.h - a.w * a.h,
    ladoMenor: (a, b) => Math.min(b.w, b.h) - Math.min(a.w, a.h) || b.w * b.h - a.w * a.h,
    perimetro: (a, b) => (b.w + b.h) - (a.w + a.h) || b.w * b.h - a.w * a.h,
    ancho: (a, b) => b.w - a.w || b.h - a.h,
    alto: (a, b) => b.h - a.h || b.w - a.w,
  };
  const ELECCION = ['area', 'ladoCorto', 'ladoLargo', 'esquina'];
  const PARTICION = ['sobranteCorto', 'sobranteLargo', 'minArea', 'maxArea', 'ejeCorto', 'ejeLargo'];

  // Puntaje de colocar una pieza w×h en el espacio libre f (menor = mejor)
  function puntaje(regla, f, w, h, ctx) {
    const dw = f.w - w, dh = f.h - h;
    switch (regla) {
      case 'area': return (f.w * f.h - w * h) * 1e4 + Math.min(dw, dh);
      case 'ladoCorto': return Math.min(dw, dh) * 1e6 + Math.max(dw, dh);
      case 'ladoLargo': return Math.max(dw, dh) * 1e6 + Math.min(dw, dh);
      case 'esquina': // lámina: arriba-izquierda; rollo: lo más al inicio del rollo
        return ctx.rollo ? (f.x * 1e7 + f.y) : (f.y * 1e7 + f.x);
    }
    return 0;
  }

  // ¿Primer corte horizontal (franja de ancho completo) o vertical?
  function primeroHorizontal(regla, f, w, h) {
    const rw = f.w - w, rh = f.h - h;
    switch (regla) {
      case 'sobranteCorto': return rw <= rh;
      case 'sobranteLargo': return rw > rh;
      case 'minArea': return w * rh > rw * h;
      case 'maxArea': return w * rh <= rw * h;
      case 'ejeCorto': return f.w <= f.h;
      case 'ejeLargo': return f.w > f.h;
    }
    return true;
  }

  // ---------- una lámina ----------
  function nuevaHoja(ctx) {
    const raiz = { x: ctx.m, y: ctx.m, w: ctx.W - 2 * ctx.m, h: ctx.H - 2 * ctx.m, t: 'libre' };
    return { raiz, libres: [raiz] };
  }

  // Ubica la pieza (w×h) arriba a la izquierda del espacio f y lo parte con cortes guillotina.
  function ubicar(hoja, f, w, h, item, rot, reglaParticion, k) {
    const rw = f.w - w, rh = f.h - h;
    const cortaDerecha = rw > k + EPS;  // si sobra menos que el corte, no hay corte (se absorbe)
    const cortaAbajo = rh > k + EPS;
    const nuevos = [];
    const pieza = (x, y) => ({ x, y, w, h, t: 'pieza', item, rot });
    const libre = (x, y, ww, hh) => { const n = { x, y, w: ww, h: hh, t: 'libre' }; nuevos.push(n); return n; };

    const horiz = primeroHorizontal(reglaParticion, f, w, h);
    f.t = 'corte';
    if (horiz) {
      // corte 1: horizontal a lo ancho de f; corte 2: vertical dentro de la franja
      let franja = f;
      if (cortaAbajo) {
        franja = { x: f.x, y: f.y, w: f.w, h: h, t: 'corte' };
        f.corte = { eje: 'h', pos: f.y + h };
        f.hijos = [franja, libre(f.x, f.y + h + k, f.w, rh - k)];
      }
      if (cortaDerecha) {
        franja.corte = { eje: 'v', pos: f.x + w };
        franja.hijos = [pieza(f.x, f.y), libre(f.x + w + k, f.y, rw - k, franja.h)];
        franja.t = 'corte';
      } else if (franja === f) {
        Object.assign(f, { t: 'pieza', item, rot, w: f.w, h: f.h, pw: w, ph: h });
      } else {
        Object.assign(franja, { t: 'pieza', item, rot, pw: w, ph: h });
      }
    } else {
      let columna = f;
      if (cortaDerecha) {
        columna = { x: f.x, y: f.y, w: w, h: f.h, t: 'corte' };
        f.corte = { eje: 'v', pos: f.x + w };
        f.hijos = [columna, libre(f.x + w + k, f.y, rw - k, f.h)];
      }
      if (cortaAbajo) {
        columna.corte = { eje: 'h', pos: f.y + h };
        columna.hijos = [pieza(f.x, f.y), libre(f.x, f.y + h + k, columna.w, rh - k)];
        columna.t = 'corte';
      } else if (columna === f) {
        Object.assign(f, { t: 'pieza', item, rot, pw: w, ph: h });
      } else {
        Object.assign(columna, { t: 'pieza', item, rot, pw: w, ph: h });
      }
    }
    const i = hoja.libres.indexOf(f);
    hoja.libres.splice(i, 1);
    for (const n of nuevos) if (n.w > EPS && n.h > EPS) hoja.libres.push(n);
  }

  // Busca el mejor espacio libre de una hoja para el item
  function mejorEspacio(hoja, it, ctx, reglaEleccion) {
    let mejor = null;
    for (const f of hoja.libres) {
      if (it.w <= f.w + EPS && it.h <= f.h + EPS) {
        const s = puntaje(reglaEleccion, f, it.w, it.h, ctx);
        if (!mejor || s < mejor.s) mejor = { f, w: it.w, h: it.h, rot: false, s };
      }
      if (ctx.girar && it.gira && it.w !== it.h && it.h <= f.w + EPS && it.w <= f.h + EPS) {
        const s = puntaje(reglaEleccion, f, it.h, it.w, ctx);
        if (!mejor || s < mejor.s) mejor = { f, w: it.h, h: it.w, rot: true, s };
      }
    }
    return mejor;
  }

  // Empaca los items en el orden dado con una configuración de reglas
  function empacar(items, orden, cfg, ctx) {
    const hojas = [];
    for (const idx of orden) {
      const it = items[idx];
      let elegido = null, hojaElegida = null;
      for (const hoja of hojas) {
        const c = mejorEspacio(hoja, it, ctx, cfg.eleccion);
        if (c && (!elegido || c.s < elegido.s)) { elegido = c; hojaElegida = hoja; if (cfg.hojas === 'primera') break; }
      }
      if (!elegido) {
        if (ctx.maxHojas && hojas.length >= ctx.maxHojas) return null;
        hojaElegida = nuevaHoja(ctx); hojas.push(hojaElegida);
        elegido = mejorEspacio(hojaElegida, it, ctx, cfg.eleccion);
        if (!elegido) return null; // no cabe (se valida antes)
      }
      ubicar(hojaElegida, elegido.f, elegido.w, elegido.h, it, elegido.rot, cfg.particion, ctx.k);
    }
    return hojas;
  }

  // Llena una sola hoja con los items en el orden dado; los que no caben se saltan
  function llenarUna(items, orden, cfg, ctx) {
    const hoja = nuevaHoja(ctx);
    let area = 0; const puestos = [];
    for (const idx of orden) {
      const it = items[idx];
      const c = mejorEspacio(hoja, it, ctx, cfg.eleccion);
      if (!c) continue;
      ubicar(hoja, c.f, c.w, c.h, it, c.rot, cfg.particion, ctx.k);
      area += it.w * it.h; puestos.push(idx);
    }
    let rem = 0; const A = (ctx.W - 2 * ctx.m) * (ctx.H - 2 * ctx.m);
    for (const f of hoja.libres) rem += (f.w * f.h) * (f.w * f.h) / (A * A);
    return { hoja, area, puestos, val: area / A + rem * 1e-3 };
  }

  // Método 2: lámina por lámina, cada una lo más llena posible (búsqueda por hoja)
  function porHojas(items, ctx, rand, presupuesto, t0, tMax) {
    let restantes = items.map((_, i) => i);
    const hojas = [];
    while (restantes.length) {
      let mejor = null;
      const probar = (orden, cfg) => {
        const r = llenarUna(items, orden, cfg, ctx);
        if (!mejor || r.val > mejor.val + 1e-12) mejor = Object.assign(r, { orden: orden.slice(), cfg: Object.assign({}, cfg) });
        return r;
      };
      const semillas = [];
      for (const o of Object.keys(ORDENES)) {
        const orden = restantes.slice().sort((a, b) => ORDENES[o](items[a], items[b]) || a - b);
        for (const eleccion of ELECCION) for (const particion of PARTICION) {
          const cfg = { eleccion, particion, hojas: 'una' };
          semillas.push({ orden, cfg, val: probar(orden, cfg).val });
        }
      }
      semillas.sort((a, b) => b.val - a.val);
      // ¿Ya cabe todo en esta hoja? entonces no hace falta buscar más
      if (mejor.puestos.length < restantes.length) {
        const nR = restantes.length, porHoja = Math.max(200, presupuesto);
        for (const s of semillas.slice(0, 3)) {
          let act = { orden: s.orden.slice(), cfg: s.cfg, val: s.val };
          const pasos = Math.ceil(porHoja / 3);
          for (let j = 0; j < pasos; j++) {
            if ((j & 31) === 0 && now() - t0 > tMax) break;
            const orden = act.orden.slice();
            const a = (rand() * nR) | 0, b = (rand() * nR) | 0;
            if (rand() < 0.5) { const t = orden[a]; orden[a] = orden[b]; orden[b] = t; }
            else { const [x] = orden.splice(a, 1); orden.splice(b, 0, x); }
            const cfg = rand() < 0.1 ? { eleccion: act.cfg.eleccion, particion: PARTICION[(rand() * PARTICION.length) | 0], hojas: 'una' } : act.cfg;
            const r = probar(orden, cfg);
            const T = 0.004 * (1 - j / pasos) + 1e-9;
            if (r.val >= act.val || rand() < Math.exp((r.val - act.val) / T)) act = { orden, cfg, val: r.val };
          }
        }
      }
      hojas.push(mejor.hoja);
      const usados = new Set(mejor.puestos);
      restantes = restantes.filter(i => !usados.has(i));
    }
    return hojas;
  }

  // ---------- evaluación ----------
  function recorrer(n, fn) { fn(n); if (n.hijos) for (const h of n.hijos) recorrer(h, fn); }

  function evaluar(hojas, ctx) {
    let cortes = 0, rem = 0, largo = 0, minLleno = 1, hojaLiviana = 0;
    const A = (ctx.W - 2 * ctx.m) * (ctx.H - 2 * ctx.m);
    hojas.forEach((hoja, i) => {
      let ext = 0, ocupado = 0;
      recorrer(hoja.raiz, n => {
        if (n.corte) cortes++;
        if (n.t === 'pieza') { ext = Math.max(ext, n.x + (n.pw || n.w)); ocupado += (n.pw || n.w) * (n.ph || n.h); }
      });
      if (!ctx.rollo && ocupado / A < minLleno) { minLleno = ocupado / A; hojaLiviana = i; }
      if (ctx.rollo) largo += (i < hojas.length - 1 ? ctx.W : ext + ctx.m);
      else for (const f of hoja.libres) rem += (f.w * f.h) * (f.w * f.h) / (A * A);
    });
    const pen = ctx.rollo
      ? hojas.length * 1e9 + largo * 100 + cortes * 0.01
      // Menos hojas; luego vaciar la hoja más liviana (para poder eliminarla) y concentrar el sobrante
      : hojas.length * 1e6 + minLleno * 3e3 - rem * 5e2 + cortes * 0.01;
    return { pen, hojas: hojas.length, cortes, largo, hojaLiviana };
  }

  // ---------- búsqueda ----------
  function resolver(entrada, opciones) {
    opciones = opciones || {};
    const t0 = now();
    const ctx = {
      W: +entrada.W, H: +entrada.H,
      k: Math.max(0, +entrada.kerf || 0),
      m: Math.max(0, +entrada.refile || 0),
      girar: entrada.girar !== false,
      rollo: !!entrada.rollo,
      maxHojas: 0,
    };
    // En rollo: W = largo del rollo (eje x), H = ancho del rollo
    if (ctx.rollo && !(ctx.W > 0)) ctx.W = 1e7;
    const UW = ctx.W - 2 * ctx.m, UH = ctx.H - 2 * ctx.m;

    // Expandir piezas por cantidad y validar
    const items = [], noCaben = [];
    (entrada.piezas || []).forEach((p, fila) => {
      const w = +p.w, h = +p.h, c = Math.max(0, Math.round(+p.cant || 0));
      if (!(w > 0 && h > 0 && c > 0)) return;
      const gira = p.gira !== false;
      const cabe = (w <= UW + EPS && h <= UH + EPS) || (ctx.girar && gira && h <= UW + EPS && w <= UH + EPS);
      if (!cabe) { noCaben.push({ fila, w, h, cant: c, ref: p.ref }); return; }
      for (let i = 0; i < c; i++) items.push({ id: items.length, fila, w, h, gira, ref: p.ref || '' });
    });
    if (!items.length) return { ok: false, noCaben, hojas: [], resumen: null };

    const seed = hash(JSON.stringify([ctx, items.map(i => [i.w, i.h, i.gira])]));
    const rand = rng(seed);
    const n = items.length;
    const iterMax = opciones.iteraciones || (opciones.profundo ? 25000 : 4000);
    const tMax = opciones.tiempoMax || (opciones.profundo ? 15000 : 3000);

    let mejor = null;
    const probar = (orden, cfg) => {
      const hojas = empacar(items, orden, cfg, ctx);
      if (!hojas) return null;
      const ev = evaluar(hojas, ctx);
      if (!mejor || ev.pen < mejor.ev.pen - EPS) mejor = { hojas, ev, orden: orden.slice(), cfg: Object.assign({}, cfg) };
      ev.hojasRef = hojas;
      return ev;
    };

    // 1) barrido determinista
    const semillas = [];
    for (const o of Object.keys(ORDENES)) {
      if (semillas.length && now() - t0 > tMax * 0.5) break;
      const orden = items.map((_, i) => i).sort((a, b) => ORDENES[o](items[a], items[b]) || a - b);
      for (const eleccion of ELECCION) for (const particion of PARTICION) for (const pol of ['global', 'primera']) {
        const cfg = { eleccion, particion, hojas: pol };
        const ev = probar(orden, cfg);
        if (ev) semillas.push({ orden, cfg, pen: ev.pen });
      }
    }
    semillas.sort((a, b) => a.pen - b.pen);

    // 2) recocido simulado desde las mejores semillas
    let iter = 0;
    if (n > 1) {
      const arranques = semillas.slice(0, 4);
      const porArranque = Math.ceil(iterMax / arranques.length);
      for (const s of arranques) {
        let actual = { orden: s.orden.slice(), cfg: Object.assign({}, s.cfg), pen: s.pen, livianos: null };
        // Temperatura: en lámina mueve la calidad del sobrante; en rollo, ~20 cm de largo
        const T0 = ctx.rollo ? 2e4 : 60;
        for (let j = 0; j < porArranque; j++, iter++) {
          if ((iter & 63) === 0 && now() - t0 > tMax) break;
          const cand = { orden: actual.orden.slice(), cfg: Object.assign({}, actual.cfg) };
          const r = rand();
          if (!ctx.rollo && r < 0.06 && actual.livianos && actual.livianos.length) {
            // sacar las piezas de la hoja más liviana y ponerlas antes, para que entren en las otras
            const ids = new Set(actual.livianos);
            const resto = cand.orden.filter(i => !ids.has(i));
            for (const id of actual.livianos) resto.splice((rand() * (resto.length + 1)) | 0, 0, id);
            cand.orden = resto;
          } else if (r < 0.45) { // intercambiar dos piezas
            const a = (rand() * n) | 0, b = (rand() * n) | 0;
            const t = cand.orden[a]; cand.orden[a] = cand.orden[b]; cand.orden[b] = t;
          } else if (r < 0.8) { // mover una pieza
            const a = (rand() * n) | 0, b = (rand() * n) | 0;
            const [x] = cand.orden.splice(a, 1); cand.orden.splice(b, 0, x);
          } else if (r < 0.9) { // invertir un tramo
            let a = (rand() * n) | 0, b = (rand() * n) | 0; if (a > b) [a, b] = [b, a];
            const tramo = cand.orden.slice(a, b + 1).reverse(); cand.orden.splice(a, tramo.length, ...tramo);
          } else if (r < 0.95) {
            cand.cfg.particion = PARTICION[(rand() * PARTICION.length) | 0];
          } else {
            cand.cfg.eleccion = ELECCION[(rand() * ELECCION.length) | 0];
          }
          const ev = probar(cand.orden, cand.cfg);
          if (!ev) continue;
          const T = T0 * (1 - j / porArranque) + 1e-9;
          const d = ev.pen - actual.pen;
          if (d <= 0 || rand() < Math.exp(-d / T)) {
            actual = { orden: cand.orden, cfg: cand.cfg, pen: ev.pen, livianos: null };
            if (!ctx.rollo) {
              const ids = [];
              recorrer(ev.hojasRef[ev.hojaLiviana].raiz, nd => { if (nd.t === 'pieza') ids.push(nd.item.id); });
              actual.livianos = ids;
            }
          }
        }
        if (now() - t0 > tMax) break;
      }
    }

    // 3) método lámina por lámina (solo láminas); se queda el mejor de los dos
    let metodo = 'pieza por pieza';
    if (!ctx.rollo && n > 1) {
      const estHojas = Math.max(1, mejor.ev.hojas);
      const pres = Math.round((opciones.profundo ? 12000 : 2500) / estHojas);
      const hojas2 = porHojas(items, ctx, rand, pres, now(), tMax);
      const ev2 = evaluar(hojas2, ctx);
      if (ev2.pen < mejor.ev.pen - EPS) { mejor = { hojas: hojas2, ev: ev2, cfg: { metodo: 'lamina' } }; metodo = 'lámina por lámina'; }
    }

    return armarResultado(mejor, items, noCaben, ctx, { iter, metodo, pen: mejor.ev.pen, ms: Math.round(now() - t0) });
  }

  // ---------- resultado legible ----------
  function armarResultado(mejor, items, noCaben, ctx, meta) {
    const hojas = mejor.hojas.map((hoja, i) => {
      const piezas = [], sobrantes = [], cortes = [];
      let ext = 0;
      (function dfs(nd) {
        if (nd.corte) {
          const c = nd.corte;
          const corte = c.eje === 'h'
            ? { n: cortes.length + 1, eje: 'h', x1: nd.x, y1: c.pos + ctx.k / 2, x2: nd.x + nd.w, y2: c.pos + ctx.k / 2, a: c.pos - nd.y }
            : { n: cortes.length + 1, eje: 'v', x1: c.pos + ctx.k / 2, y1: nd.y, x2: c.pos + ctx.k / 2, y2: nd.y + nd.h, a: c.pos - nd.x };
          corte.trozo = { w: nd.w, h: nd.h };
          cortes.push(corte);
        }
        if (nd.t === 'pieza') {
          const w = nd.pw || nd.w, h = nd.ph || nd.h;
          piezas.push({ x: nd.x, y: nd.y, w, h, fila: nd.item.fila, ref: nd.item.ref, rot: nd.rot, id: nd.item.id });
          ext = Math.max(ext, nd.x + w);
        }
        if (nd.hijos) nd.hijos.forEach(dfs);
      })(hoja.raiz);
      for (const f of hoja.libres) sobrantes.push({ x: f.x, y: f.y, w: f.w, h: f.h });
      const largo = ctx.rollo ? (i < mejor.hojas.length - 1 ? ctx.W : ext + ctx.m) : ctx.W;
      // En rollo, el sobrante se recorta al largo usado
      const sob = ctx.rollo
        ? sobrantes.map(s => ({ ...s, w: Math.min(s.x + s.w, largo) - s.x })).filter(s => s.w > EPS && s.x < largo)
        : sobrantes;
      const firma = piezas.map(p => [p.x, p.y, p.w, p.h, p.fila].join(',')).sort().join('|');
      return { piezas, sobrantes: sob, cortes, largo, ancho: ctx.H, firma };
    });

    const areaPiezas = items.reduce((s, it) => s + it.w * it.h, 0);
    const areaUsada = ctx.rollo
      ? hojas.reduce((s, h) => s + h.largo * ctx.H, 0)
      : hojas.length * ctx.W * ctx.H;
    return {
      ok: true,
      rollo: ctx.rollo,
      W: ctx.W, H: ctx.H, kerf: ctx.k, refile: ctx.m,
      hojas, noCaben,
      resumen: {
        piezas: items.length,
        hojas: hojas.length,
        largoUsado: ctx.rollo ? hojas.reduce((s, h) => s + h.largo, 0) : null,
        areaPiezas, areaUsada,
        aprovechamiento: areaUsada > 0 ? areaPiezas / areaUsada : 0,
        cortes: hojas.reduce((s, h) => s + h.cortes.length, 0),
        regla: mejor.cfg,
        ...meta,
      },
    };
  }

  const API = { resolver, _interno: { empacar, evaluar, ORDENES, ELECCION, PARTICION } };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.VimocolCortes = API;
})(typeof self !== 'undefined' ? self : this);
