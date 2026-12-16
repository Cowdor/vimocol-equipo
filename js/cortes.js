/* Vimocol · Optimizador de cortes (app del equipo): requiere sesión; los trabajos se guardan en la nube */
(async () => {
'use strict';
const $ = id => document.getElementById(id);
const ctx = await window.VM.requerir();
const { sb, perfil } = ctx;

// ================= ESTADO =================
const GUARDA = 'vm_eq_cortes_v1'; // borrador en este equipo (el trabajo guardado vive en la nube)
const base = {
 modo: 'lamina', unidad: 'cm',
 lamW: 3500, lamH: 2100, rolH: 1220, rolW: 0,
 kerfLamina: 0.3, kerfRollo: 0, refile: 0, retal: 200, girar: true,
 trabajo: '', piezas: [{ ref: '', w: null, h: null, cant: 1 }],
};
let E = Object.assign({}, base);
try { const g = JSON.parse(localStorage.getItem(GUARDA) || 'null'); if (g && g.piezas) E = Object.assign({}, base, g); } catch (_) {}
let trabajoId = E._id || null, trabajoDueno = E._dueno || null, sinGuardarFlag = false;
const guardar = () => { try { localStorage.setItem(GUARDA, JSON.stringify(E)); } catch (_) {} };

// ================= UNIDADES =================
const FACT = { mm: 1, cm: 10, m: 1000 };
const DEC = { mm: 1, cm: 2, m: 3 };
const num = v => { if (v == null) return NaN; const s = String(v).trim().replace(/\s/g, '').replace(',', '.'); return s === '' ? NaN : parseFloat(s); };
const aMM = v => { const n = num(v); return isFinite(n) ? n * FACT[E.unidad] : NaN; };
const enU = mm => (mm == null || !isFinite(mm)) ? '' : (+(mm / FACT[E.unidad]).toFixed(DEC[E.unidad])).toString().replace('.', ',');
const fmt = mm => enU(Math.round(mm * 10) / 10);
const m2 = a => (a / 1e6).toLocaleString('es-CO', { maximumFractionDigits: 2 });

// ================= COLORES Y LETRAS =================
const letra = i => i < 26 ? String.fromCharCode(65 + i) : letra(Math.floor(i / 26) - 1) + String.fromCharCode(65 + (i % 26));
const tono = i => (195 + i * 47) % 360;
const relleno = i => `hsl(${tono(i)} 62% 86%)`;
const borde = i => `hsl(${tono(i)} 45% 34%)`;
function hslRgb(h, s, l) { s /= 100; l /= 100; const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l), f = n => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)); return [255 * f(0), 255 * f(8), 255 * f(4)].map(Math.round); }

// ================= FORMULARIO =================
function pintarModo() {
 document.querySelectorAll('[data-modo]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.modo === E.modo)));
 $('camposLamina').hidden = E.modo !== 'lamina';
 $('camposRollo').hidden = E.modo !== 'rollo';
 $('kerf').value = String(E.modo === 'lamina' ? E.kerfLamina : E.kerfRollo).replace('.', ',');
}
function pintarCampos() {
 $('lamW').value = enU(E.lamW); $('lamH').value = enU(E.lamH);
 $('rolH').value = enU(E.rolH); $('rolW').value = E.rolW ? enU(E.rolW) : '';
 $('refile').value = String(E.refile).replace('.', ',');
 $('retal').value = enU(E.retal);
 $('unidad').value = E.unidad; $('girar').checked = E.girar; $('trabajo').value = E.trabajo;
 const u = ` (${E.unidad})`;
 ['lamW', 'lamH', 'rolH', 'rolW'].forEach(id => { const l = document.querySelector(`label[for=${id}]`); l.textContent = l.textContent.replace(/ \(.*\)$/, '') + u; });
 const r = document.querySelector('label[for=retal]'); r.textContent = 'Retal útil desde' + u;
 $('hAncho').textContent = 'Ancho' + u; $('hAlto').textContent = 'Alto' + u;
 pintarModo(); pintarFilas();
}
function pintarFilas() {
 $('filas').innerHTML = E.piezas.map((p, i) => `
  <div class="fila" data-i="${i}">
   <span class="chip" style="background:${relleno(i)};border-color:${borde(i)};color:${borde(i)}">${letra(i)}</span>
   <input data-k="ref" value="${(p.ref || '').replace(/"/g, '&quot;')}" placeholder="Ref." aria-label="Referencia pieza ${letra(i)}" autocomplete="off">
   <input data-k="w" value="${enU(p.w)}" inputmode="decimal" placeholder="Ancho" aria-label="Ancho pieza ${letra(i)}" autocomplete="off">
   <input data-k="h" value="${enU(p.h)}" inputmode="decimal" placeholder="Alto" aria-label="Alto pieza ${letra(i)}" autocomplete="off">
   <input data-k="cant" value="${p.cant ?? ''}" inputmode="numeric" placeholder="1" aria-label="Cantidad pieza ${letra(i)}" autocomplete="off">
   <button type="button" class="borrar" data-borrar="${i}" aria-label="Quitar pieza ${letra(i)}">×</button>
  </div>`).join('');
 total();
}
function total() {
 const n = E.piezas.reduce((s, p) => s + (p.w > 0 && p.h > 0 ? (+p.cant || 0) : 0), 0);
 const a = E.piezas.reduce((s, p) => s + (p.w > 0 && p.h > 0 ? p.w * p.h * (+p.cant || 0) : 0), 0);
 $('totalPiezas').textContent = n ? `${n} pieza${n === 1 ? '' : 's'} · ${m2(a)} m² en total` : '';
}
function marcarViejo() { if (ultimo) $('res').classList.add('viejo'); sinGuardar(); }

$('filas').addEventListener('input', e => {
 const inp = e.target, fila = inp.closest('.fila'); if (!fila) return;
 const p = E.piezas[+fila.dataset.i], k = inp.dataset.k;
 if (k === 'ref') p.ref = inp.value;
 else if (k === 'cant') p.cant = Math.max(0, Math.round(num(inp.value)) || 0);
 else p[k] = aMM(inp.value) || null;
 inp.classList.remove('mal'); total(); guardar(); marcarViejo();
});
$('filas').addEventListener('keydown', e => { // Enter en la última fila agrega otra
 if (e.key !== 'Enter') return; e.preventDefault();
 const fila = e.target.closest('.fila'); const i = +fila.dataset.i;
 if (i === E.piezas.length - 1) $('agregar').click(); else document.querySelector(`.fila[data-i="${i + 1}"] input[data-k=w]`).focus();
});
$('filas').addEventListener('click', e => {
 const b = e.target.closest('[data-borrar]'); if (!b) return;
 E.piezas.splice(+b.dataset.borrar, 1); if (!E.piezas.length) E.piezas.push({ ref: '', w: null, h: null, cant: 1 });
 pintarFilas(); guardar(); marcarViejo();
});
$('agregar').addEventListener('click', () => {
 E.piezas.push({ ref: '', w: null, h: null, cant: 1 }); pintarFilas(); guardar();
 document.querySelector(`.fila[data-i="${E.piezas.length - 1}"] input[data-k=w]`).focus();
});
$('limpiar').addEventListener('click', () => {
 if (!confirmarLimpiar()) return;
 E.piezas = [{ ref: '', w: null, h: null, cant: 1 }]; E.trabajo = ''; olvidarTrabajo(); pintarCampos(); guardar(); marcarViejo();
});
let avisoLimpiar = 0;
function confirmarLimpiar() { // segundo toque confirma (sin ventanas emergentes)
 const b = $('limpiar'); const t = Date.now();
 if (t - avisoLimpiar < 3000) { b.textContent = 'Limpiar'; return true; }
 avisoLimpiar = t; b.textContent = '¿Seguro? toque otra vez'; setTimeout(() => { b.textContent = 'Limpiar'; }, 3000); return false;
}
$('ejemplo').addEventListener('click', () => {
 Object.assign(E, { modo: 'lamina', unidad: 'cm', lamW: 3500, lamH: 2100, girar: true, trabajo: 'Ejemplo · ventanas casa',
  piezas: [{ ref: 'V1 sala', w: 1200, h: 800, cant: 4 }, { ref: 'V2 cuartos', w: 900, h: 600, cant: 6 }, { ref: 'V3 cocina', w: 1500, h: 500, cant: 3 }, { ref: 'Fijo baño', w: 400, h: 400, cant: 5 }] });
 olvidarTrabajo(); pintarCampos(); guardar(); calcular();
});
$('btnPegar').addEventListener('click', () => { $('cajaPegar').hidden = false; $('txtPegar').focus(); });
$('cerrarPegar').addEventListener('click', () => { $('cajaPegar').hidden = true; });
$('agregarPegado').addEventListener('click', () => {
 const nuevas = [];
 for (const linea of $('txtPegar').value.split(/\r?\n/)) {
  const nums = linea.match(/\d+(?:[.,]\d+)?/g); if (!nums || nums.length < 2) continue;
  const w = aMM(nums[0]), h = aMM(nums[1]);
  const cant = nums[2] && /^\d+$/.test(nums[2]) ? +nums[2] : 1;
  let ref = linea; nums.slice(0, nums[2] ? 3 : 2).forEach(n => { ref = ref.replace(n, ''); });
  ref = ref.replace(/^[\s\t x×*,;:-]+|[\s\t x×*,;:-]+$/gi, '').replace(/^(x|×)\s*/i, '').trim();
  if (w > 0 && h > 0) nuevas.push({ ref, w, h, cant });
 }
 if (!nuevas.length) { $('txtPegar').focus(); return; }
 E.piezas = E.piezas.filter(p => p.w || p.h).concat(nuevas);
 $('txtPegar').value = ''; $('cajaPegar').hidden = true; pintarFilas(); guardar(); marcarViejo();
});

document.querySelectorAll('[data-modo]').forEach(b => b.addEventListener('click', () => { E.modo = b.dataset.modo; pintarModo(); guardar(); marcarViejo(); }));
const enlazar = (id, fn) => $(id).addEventListener('input', () => { fn($(id).value); guardar(); marcarViejo(); });
enlazar('lamW', v => E.lamW = aMM(v)); enlazar('lamH', v => E.lamH = aMM(v));
enlazar('rolH', v => E.rolH = aMM(v)); enlazar('rolW', v => E.rolW = aMM(v) || 0);
enlazar('kerf', v => { const n = Math.max(0, num(v) || 0); if (E.modo === 'lamina') E.kerfLamina = n; else E.kerfRollo = n; });
enlazar('refile', v => E.refile = Math.max(0, num(v) || 0));
enlazar('retal', v => E.retal = aMM(v) || 0);
enlazar('trabajo', v => E.trabajo = v);
$('girar').addEventListener('change', () => { E.girar = $('girar').checked; guardar(); marcarViejo(); });
$('unidad').addEventListener('change', () => { E.unidad = $('unidad').value; pintarCampos(); guardar(); if (ultimo) pintarResultado(ultimo); });

// ================= CÁLCULO =================
let worker = null, pedido = 0, ultimo = null, ultimaEntrada = null;
try { worker = new Worker('/cortes-worker.js'); } catch (_) { worker = null; }
function correr(entrada, opciones) {
 return new Promise((ok, mal) => {
  if (!worker) { setTimeout(() => { try { ok(VimocolCortes.resolver(entrada, opciones)); } catch (e) { mal(e); } }, 30); return; }
  const id = ++pedido;
  const fn = e => { if (e.data.id !== id) return; worker.removeEventListener('message', fn); e.data.ok ? ok(e.data.r) : mal(new Error(e.data.error)); };
  worker.addEventListener('message', fn);
  worker.onerror = () => { worker = null; correr(entrada, opciones).then(ok, mal); };
  worker.postMessage({ id, entrada, opciones });
 });
}
function armarEntrada() {
 const errores = [];
 document.querySelectorAll('.fila input.mal').forEach(i => i.classList.remove('mal'));
 const piezas = E.piezas.map((p, i) => {
  const vacia = !p.w && !p.h;
  if (!vacia && !(p.w > 0)) { errores.push(`Falta el ancho de la pieza ${letra(i)}.`); document.querySelector(`.fila[data-i="${i}"] input[data-k=w]`).classList.add('mal'); }
  if (!vacia && !(p.h > 0)) { errores.push(`Falta el alto de la pieza ${letra(i)}.`); document.querySelector(`.fila[data-i="${i}"] input[data-k=h]`).classList.add('mal'); }
  return { ref: p.ref, w: p.w, h: p.h, cant: vacia ? 0 : (p.cant || 1) };
 });
 const rollo = E.modo === 'rollo';
 const W = rollo ? (E.rolW || 0) : E.lamW, H = rollo ? E.rolH : E.lamH;
 if (!rollo && !(W > 0 && H > 0)) errores.unshift('Falta el largo o el ancho de la lámina.');
 if (rollo && !(H > 0)) errores.unshift('Falta el ancho del rollo.');
 if (!piezas.some(p => p.cant > 0 && p.w > 0 && p.h > 0)) errores.push('Agregue al menos una pieza con ancho y alto.');
 return { errores, entrada: { rollo, W, H, kerf: rollo ? E.kerfRollo : E.kerfLamina, refile: E.refile, girar: E.girar, piezas } };
}
async function calcular(profundo) {
 const { errores, entrada } = armarEntrada();
 $('vacio').hidden = true; $('salida').hidden = false;
 if (errores.length) { $('salida').innerHTML = `<div class="aviso err"><b>Revise los datos:</b><br>${[...new Set(errores)].join('<br>')}</div>`; return; }
 const btn = $('calcular'); btn.disabled = true; btn.textContent = 'Calculando…';
 if (!profundo) $('salida').innerHTML = `<div class="cargando"><div class="spin"></div>Buscando la mejor forma de cortar…</div>`;
 else { const b = $('btnMas'); if (b) { b.disabled = true; b.textContent = 'Buscando… (hasta 15 s)'; } }
 try {
  const r = await correr(entrada, { profundo: !!profundo });
  if (profundo && ultimo && ultimo.ok && r.ok && r.resumen.pen >= ultimo.resumen.pen - 1e-6) {
   ultimo.mejorado = false; pintarResultado(ultimo, 'La búsqueda larga no encontró una forma mejor: este plano ya es el mejor que encontramos.');
  } else {
   ultimo = r; ultimaEntrada = entrada; r.profundo = !!profundo;
   pintarResultado(r, profundo ? '¡Listo! Se encontró una forma mejor de cortar.' : '');
  }
  $('res').classList.remove('viejo');
  if (!profundo && innerWidth < 1000) $('res').scrollIntoView({ behavior: 'smooth', block: 'start' });
 } catch (e) {
  $('salida').innerHTML = `<div class="aviso err">No se pudo calcular: ${e.message}</div>`;
 } finally { btn.disabled = false; btn.textContent = 'Calcular cortes'; }
}
$('calcular').addEventListener('click', () => calcular(false));

// ================= DIBUJO =================
function agrupar(r) { // láminas idénticas seguidas se muestran una vez con "× N"
 const g = [];
 r.hojas.forEach((h, i) => { const ult = g[g.length - 1]; if (ult && !r.rollo && ult.hoja.firma === h.firma) ult.idx.push(i); else g.push({ hoja: h, idx: [i] }); });
 return g;
}
function esRetal(s) { return E.retal > 0 && Math.min(s.w, s.h) >= E.retal; }

function planoSVG(r, hoja, verCortes) {
 const W = r.rollo ? hoja.largo : r.W, H = r.H;
 const S = Math.max(W, H);
 const fs = Math.max(S * 0.011, Math.min(S * 0.024, H * 0.06, W * 0.06));
 const pad = fs * 2.6;
 const o = [];
 o.push(`<svg viewBox="${-pad * 1.25} ${-pad} ${W + pad * 1.6} ${H + pad * 1.5}" xmlns="http://www.w3.org/2000/svg" font-family="Inter,Arial,sans-serif" role="img" aria-label="Plano de cortes">`);
 o.push(`<defs><pattern id="rayado" width="${fs * 0.9}" height="${fs * 0.9}" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="${fs * 0.9}" height="${fs * 0.9}" fill="#F3F6F8"/><line x1="0" y1="0" x2="0" y2="${fs * 0.9}" stroke="#C9D5DD" stroke-width="${fs * 0.12}"/></pattern></defs>`);
 // material
 o.push(`<rect x="0" y="0" width="${W}" height="${H}" fill="url(#rayado)" stroke="#0F2A3A" stroke-width="${fs * 0.08}"/>`);
 // cotas exteriores
 const cy = -pad * 0.45, cx = -pad * 0.55, t = fs * 0.35;
 o.push(`<g stroke="#4a6577" stroke-width="${fs * 0.05}"><line x1="0" y1="${cy}" x2="${W}" y2="${cy}"/><line x1="0" y1="${cy - t}" x2="0" y2="${cy + t}"/><line x1="${W}" y1="${cy - t}" x2="${W}" y2="${cy + t}"/><line x1="${cx}" y1="0" x2="${cx}" y2="${H}"/><line x1="${cx - t}" y1="0" x2="${cx + t}" y2="0"/><line x1="${cx - t}" y1="${H}" x2="${cx + t}" y2="${H}"/></g>`);
 o.push(`<text x="${W / 2}" y="${cy - fs * 0.35}" text-anchor="middle" font-size="${fs}" font-weight="600" fill="#0F2A3A">${fmt(W)}${r.rollo ? ' (largo usado)' : ''}</text>`);
 o.push(`<text transform="translate(${cx - fs * 0.35} ${H / 2}) rotate(-90)" text-anchor="middle" font-size="${fs}" font-weight="600" fill="#0F2A3A">${fmt(H)}</text>`);
 // sobrantes
 let nRet = 0;
 for (const s of hoja.sobrantes) {
  if (!esRetal(s)) continue; nRet++;
  o.push(`<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" fill="none" stroke="#8ba2b1" stroke-width="${fs * 0.05}" stroke-dasharray="${fs * 0.4} ${fs * 0.3}"/>`);
  const L = lados(s, fs);
  if (L.fw) o.push(`<text x="${s.x + s.w / 2}" y="${s.y + L.fw * 1.05}" text-anchor="middle" font-size="${L.fw}" fill="#6f8591">${L.tw}</text>`);
  if (L.fh) o.push(`<text transform="translate(${s.x + L.fh * 1.05} ${s.y + s.h / 2}) rotate(-90)" text-anchor="middle" font-size="${L.fh}" fill="#6f8591">${L.th}</text>`);
  const f = Math.min(fs * 0.8, s.w / 5, s.h / 3);
  if (f > fs * 0.3) o.push(`<text x="${s.x + s.w / 2 + (L.fh || 0) * 0.5}" y="${s.y + s.h / 2 + f * 0.35 + (L.fw || 0) * 0.4}" text-anchor="middle" font-size="${f}" fill="#8ba2b1">Retal</text>`);
 }
 // piezas
 for (const p of hoja.piezas) {
  o.push(`<rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" fill="${relleno(p.fila)}" stroke="${borde(p.fila)}" stroke-width="${fs * 0.07}"/>`);
  // medida de cada lado: ancho arriba, alto a la izquierda (vertical)
  const L = lados(p, fs);
  if (L.fw) o.push(`<text x="${p.x + p.w / 2}" y="${p.y + L.fw * 1.05}" text-anchor="middle" font-size="${L.fw}" font-weight="600" fill="#0F2A3A">${L.tw}</text>`);
  if (L.fh) o.push(`<text transform="translate(${p.x + L.fh * 1.05} ${p.y + p.h / 2}) rotate(-90)" text-anchor="middle" font-size="${L.fh}" font-weight="600" fill="#0F2A3A">${L.th}</text>`);
  // letra al centro del espacio que queda
  const ix = p.x + (L.fh ? L.fh * 1.4 : 0), iy = p.y + (L.fw ? L.fw * 1.4 : 0);
  const iw = p.x + p.w - ix, ih = p.y + p.h - iy;
  const fl = Math.min(fs * 1.15, iw / (p.rot ? 2.4 : 1.1), ih / 1.25);
  if (fl > fs * 0.22) o.push(`<text x="${ix + iw / 2}" y="${iy + ih / 2 + fl * 0.36}" text-anchor="middle" font-size="${fl}" font-weight="700" fill="${borde(p.fila)}" opacity=".9">${letra(p.fila)}${p.rot ? ' ↻' : ''}</text>`);
 }
 // cortes numerados
 if (verCortes) {
  const rr = fs * 0.55;
  for (const c of hoja.cortes) o.push(`<line x1="${c.x1}" y1="${c.y1}" x2="${c.x2}" y2="${c.y2}" stroke="#d93025" stroke-width="${fs * 0.06}" stroke-dasharray="${fs * 0.5} ${fs * 0.25}" opacity=".85"/>`);
  for (const c of hoja.cortes) {
   const [mx, my] = puntoCorte(c, rr);
   o.push(`<circle cx="${mx}" cy="${my}" r="${rr}" fill="#d93025"/><text x="${mx}" y="${my + rr * 0.38}" text-anchor="middle" font-size="${rr * (c.n > 99 ? 0.8 : 1.05)}" font-weight="700" fill="#fff">${c.n}</text>`);
  }
 }
 o.push('</svg>');
 return { svg: o.join(''), nRet };
}

// Tamaño de letra para escribir la medida de cada lado dentro de un rectángulo
function lados(p, fs) {
 const tw = fmt(p.w), th = fmt(p.h);
 const ajusta = (largo, n, otro) => Math.min(fs * 0.85, largo / (n * 0.6 + 0.8), otro * 0.3);
 let fw = ajusta(p.w, tw.length, p.h), fh = ajusta(p.h, th.length, p.w);
 const min = fs * 0.18;
 return { tw, th, fw: fw >= min ? fw : 0, fh: fh >= min ? fh : 0 };
}

// Número del corte cerca de donde empieza (esquina), para no tapar las medidas de los lados
function puntoCorte(c, r) {
 const largo = Math.hypot(c.x2 - c.x1, c.y2 - c.y1), d = Math.min(largo / 2, r * 1.7);
 return c.eje === 'h' ? [c.x1 + d, c.y1] : [c.x1, c.y1 + d];
}

function textoCorte(r, c) {
 const dir = c.eje === 'h' ? 'horizontal' : 'vertical';
 const desde = c.eje === 'h' ? 'desde arriba' : 'desde la izquierda';
 return `En el trozo de ${fmt(c.trozo.w)} × ${fmt(c.trozo.h)}: corte ${dir} a <b>${fmt(c.a)}</b> ${desde}`;
}

function pintarResultado(r, mensaje) {
 const out = $('salida');
 if (!r.ok) { out.innerHTML = `<div class="aviso err">${r.noCaben.length ? avisoNoCaben(r) : 'No hay piezas para cortar.'}</div>`; return; }
 const R = r.resumen, verCortes = !!E.verCortes;
 const desperdicio = R.areaUsada - R.areaPiezas;
 const grupos = agrupar(r);
 const u = E.unidad;
 let h = '';
 h += `<div class="print-tit">Vimocol · Plano de cortes${E.trabajo ? ' — ' + esc(E.trabajo) : ''}</div>`;
 h += `<div class="aviso info desactualizado">Cambió datos después de calcular. Toque <b>Calcular cortes</b> para actualizar el plano.</div>`;
 if (mensaje) h += `<div class="aviso info">${mensaje}</div>`;
 if (r.noCaben.length) h += `<div class="aviso err">${avisoNoCaben(r)}</div>`;
 h += `<div class="resumen">`;
 if (r.rollo) {
  const rollos = R.hojas;
  h += `<div class="dato dest"><b>${fmtLargo(R.largoUsado)}</b><span>de rollo${rollos > 1 ? ` (${rollos} rollos)` : ''} de ${fmt(r.H)} ${u} de ancho</span></div>`;
 } else {
  h += `<div class="dato dest"><b>${R.hojas} lámina${R.hojas === 1 ? '' : 's'}</b><span>de ${fmt(r.W)} × ${fmt(r.H)} ${u}</span></div>`;
 }
 h += `<div class="dato"><b>${(R.aprovechamiento * 100).toLocaleString('es-CO', { maximumFractionDigits: 1 })} %</b><span>aprovechamiento</span></div>`;
 h += `<div class="dato"><b>${m2(desperdicio)} m²</b><span>sobrante${r.rollo ? '' : ' (incluye retales)'}</span></div>`;
 h += `<div class="dato"><b>${R.piezas}</b><span>piezas</span></div>`;
 h += `<div class="dato"><b>${R.cortes}</b><span>cortes</span></div>`;
 h += `</div>`;
 h += `<div class="barra-acc no-print">
   <button type="button" class="btn pri" id="btnPdf">Descargar PDF</button>
   <button type="button" class="btn" id="btnPrint">Imprimir</button>
   ${r.profundo ? '' : `<button type="button" class="btn" id="btnMas" title="Busca durante más tiempo una forma con menos desperdicio">Buscar mejor (más tiempo)</button>`}
   <label class="switch"><input type="checkbox" id="verCortes" ${verCortes ? 'checked' : ''}><span><b>Ver orden de cortes</b></span></label>
  </div>`;

 grupos.forEach((g, gi) => {
  const { svg, nRet } = planoSVG(r, g.hoja, verCortes);
  const nombre = r.rollo ? (r.hojas.length > 1 ? `Rollo ${g.idx[0] + 1}` : 'Rollo') : (g.idx.length > 1 ? `Láminas ${g.idx[0] + 1} a ${g.idx[g.idx.length - 1] + 1}` : `Lámina ${g.idx[0] + 1}`);
  const usado = g.hoja.piezas.reduce((s, p) => s + p.w * p.h, 0);
  const areaMat = r.rollo ? g.hoja.largo * r.H : r.W * r.H;
  h += `<article class="hoja"><div class="hoja-tit"><h3>${nombre}${g.idx.length > 1 ? ` <span style="font:600 15px Inter;color:var(--cy)">× ${g.idx.length} iguales</span>` : ''}</h3><span>${g.hoja.piezas.length} piezas · ${(usado / areaMat * 100).toLocaleString('es-CO', { maximumFractionDigits: 1 })} % aprovechado</span></div>`;
  h += `<div class="plano">${svg}</div>`;
  // leyenda
  const cuenta = new Map();
  g.hoja.piezas.forEach(p => { const k = p.fila; const c = cuenta.get(k) || { n: 0, rot: 0 }; c.n++; if (p.rot) c.rot++; cuenta.set(k, c); });
  h += `<div class="leyenda"><div><h4>Piezas en ${g.idx.length > 1 ? 'cada lámina' : 'esta ' + (r.rollo ? 'parte del rollo' : 'lámina')}</h4><ul>`;
  [...cuenta.entries()].sort((a, b) => a[0] - b[0]).forEach(([f, c]) => {
   const p = E.piezas[f] || {};
   h += `<li><span class="chip" style="background:${relleno(f)};border-color:${borde(f)};color:${borde(f)}">${letra(f)}</span>${esc(p.ref || 'Pieza ' + letra(f))} · ${fmt(p.w)} × ${fmt(p.h)}${c.rot ? ` <span title="girada" style="color:var(--muted)">(${c.rot} girada${c.rot > 1 ? 's' : ''} ↻)</span>` : ''}<em>× ${c.n}</em></li>`;
  });
  h += `</ul></div>`;
  const retales = g.hoja.sobrantes.filter(esRetal).sort((a, b) => b.w * b.h - a.w * a.h);
  h += `<div><h4>Retales para guardar</h4>`;
  h += retales.length ? `<ul>${retales.map(s => `<li>${fmt(s.w)} × ${fmt(s.h)} ${u}<em>${m2(s.w * s.h)} m²</em></li>`).join('')}</ul>` : `<p class="ayuda" style="margin:0">Ningún sobrante alcanza el tamaño de retal útil (${fmt(E.retal)} ${u}).</p>`;
  h += `</div></div>`;
  // secuencia
  h += `<details class="secuencia" ${verCortes ? 'open' : ''}><summary>Secuencia de cortes (${g.hoja.cortes.length})</summary><ol>`;
  if (r.refile > 0) h += `<li style="list-style:none;margin-left:-22px">Antes: refilar ${String(r.refile).replace('.', ',')} mm en cada borde.</li>`;
  h += g.hoja.cortes.map(c => `<li>${textoCorte(r, c)}</li>`).join('');
  h += `</ol><p class="ayuda" style="margin:6px 0 0">Cada corte va de borde a borde del trozo que tiene en la mesa. Las medidas ya descuentan ${String(r.kerf).replace('.', ',')} mm por corte.</p></details>`;
  h += `</article>`;
 });
 out.innerHTML = h;
 $('btnPdf').onclick = () => descargarPDF(r);
 $('btnPrint').onclick = () => { document.querySelectorAll('details.secuencia').forEach(d => d.open = true); window.print(); };
 if ($('btnMas')) $('btnMas').onclick = () => calcular(true);
 $('verCortes').onchange = e => { E.verCortes = e.target.checked; guardar(); pintarResultado(r); };
}
function fmtLargo(mm) { return mm >= 1000 ? (mm / 1000).toLocaleString('es-CO', { maximumFractionDigits: 2 }) + ' m' : fmt(mm) + ' ' + E.unidad; }
function avisoNoCaben(r) {
 return '<b>Estas piezas no caben en el material</b> (ni giradas):<br>' + r.noCaben.map(p => `${letra(p.fila)} ${esc(p.ref || '')} — ${fmt(p.w)} × ${fmt(p.h)} (× ${p.cant})`).join('<br>');
}
function esc(s) { return String(s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

// ================= PDF =================
let jsPDFcargado = null;
function cargarJsPDF() {
 if (window.jspdf) return Promise.resolve();
 if (jsPDFcargado) return jsPDFcargado;
 jsPDFcargado = new Promise((ok, mal) => {
  const s = document.createElement('script');
  s.src = '/js/vendor/jspdf.umd.min.js';
  s.onload = ok; s.onerror = () => { jsPDFcargado = null; mal(new Error('No se pudo cargar el generador de PDF. Use "Imprimir" y elija "Guardar como PDF".')); };
  document.head.appendChild(s);
 });
 return jsPDFcargado;
}
async function descargarPDF(r) {
 const b = $('btnPdf'); b.disabled = true; b.textContent = 'Generando PDF…';
 try { await cargarJsPDF(); armarPDF(r); }
 catch (e) { alertaSuave(e.message); }
 finally { b.disabled = false; b.textContent = 'Descargar PDF'; }
}
function alertaSuave(msg) { const d = document.createElement('div'); d.className = 'aviso err'; d.textContent = msg; $('salida').prepend(d); setTimeout(() => d.remove(), 8000); }
// Medidas de los lados en el PDF: ancho arriba, alto vertical a la izquierda. Devuelve el espacio ocupado (mm)
function ladosPDF(doc, p, s, X, Y) {
 const wmm = p.w * s, hmm = p.h * s, tw = fmt(p.w), th = fmt(p.h);
 const pt = (largo, n, otro) => Math.min(8, largo / (n * 0.55 + 0.8) * 2.83, otro * 0.3 * 2.83);
 const fw = pt(wmm, tw.length, hmm), fh = pt(hmm, th.length, wmm);
 let dw = 0, dh = 0;
 if (fw >= 3.2) { doc.setFontSize(fw); doc.text(tw, X(p.x) + wmm / 2, Y(p.y) + fw / 2.83 * 1.0, { align: 'center' }); dw = fw / 2.83 * 1.3; }
 if (fh >= 3.2) { doc.setFontSize(fh); doc.text(th, X(p.x) + fh / 2.83 * 1.0, Y(p.y) + hmm / 2 + doc.getTextWidth(th) / 2, { angle: 90 }); dh = fh / 2.83 * 1.3; }
 return { dw, dh };
}
function sinAcento(s) { return String(s || '').replace(/[↻]/g, ''); }

function armarPDF(r) {
 const { jsPDF } = window.jspdf;
 const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
 const PW = 297, PH = 210, M = 10;
 const R = r.resumen, u = E.unidad;
 const fecha = new Date().toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' });
 const material = r.rollo ? `Rollo de ${fmt(r.H)} ${u} de ancho` : `Lámina de ${fmt(r.W)} × ${fmt(r.H)} ${u}`;
 const resumen = r.rollo
  ? `Usa ${fmtLargo(R.largoUsado)} de rollo · ${R.piezas} piezas · ${R.cortes} cortes · aprovechamiento ${(R.aprovechamiento * 100).toFixed(1).replace('.', ',')} %`
  : `${R.hojas} lámina${R.hojas === 1 ? '' : 's'} · ${R.piezas} piezas · ${R.cortes} cortes · aprovechamiento ${(R.aprovechamiento * 100).toFixed(1).replace('.', ',')} %`;
 const grupos = agrupar(r);
 const verCortes = true; // en el PDF siempre van los números de corte

 const cabecera = (titulo, pag) => {
  doc.setFillColor(26, 155, 204); doc.rect(0, 0, PW, 3, 'F');
  doc.setFont('times', 'italic'); doc.setFontSize(16); doc.setTextColor(15, 42, 58); doc.text('Vimocol', M, 12);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(74, 101, 119);
  doc.text('Arte & Diseño del Cristal · Plano de cortes', M + 24, 12);
  doc.text(`${fecha} · pág. ${pag}`, PW - M, 12, { align: 'right' });
  doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(15, 42, 58);
  doc.text(titulo, M, 20);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(74, 101, 119);
  doc.text(`${E.trabajo ? E.trabajo + ' · ' : ''}${material} · corte ${String(r.kerf).replace('.', ',')} mm${r.refile ? ' · refile ' + String(r.refile).replace('.', ',') + ' mm' : ''} · ${resumen}`, M, 25.5, { maxWidth: PW - 2 * M });
 };

 let pag = 0;
 grupos.forEach((g, gi) => {
  if (pag) doc.addPage(); pag++;
  const nombre = r.rollo ? (r.hojas.length > 1 ? `Rollo ${g.idx[0] + 1}` : 'Rollo') : (g.idx.length > 1 ? `Láminas ${g.idx[0] + 1} a ${g.idx[g.idx.length - 1] + 1}  (× ${g.idx.length} iguales)` : `Lámina ${g.idx[0] + 1} de ${r.hojas.length}`);
  cabecera(nombre, pag);
  const hoja = g.hoja;
  const W = r.rollo ? hoja.largo : r.W, H = r.H;
  // zona del plano: izquierda; lista a la derecha
  const lado = 82, x0 = M + 8, y0 = 36, bw = PW - 2 * M - lado - 14, bh = PH - y0 - 16;
  const s = Math.min(bw / W, bh / H);
  const ox = x0, oy = y0;
  const X = v => ox + v * s, Y = v => oy + v * s;
  // material (sobrante rayado claro)
  doc.setDrawColor(15, 42, 58); doc.setLineWidth(0.35); doc.setFillColor(243, 246, 248);
  doc.rect(X(0), Y(0), W * s, H * s, 'FD');
  // cotas
  doc.setDrawColor(74, 101, 119); doc.setLineWidth(0.15);
  doc.line(X(0), oy - 3, X(W), oy - 3); doc.line(X(0), oy - 4.2, X(0), oy - 1.8); doc.line(X(W), oy - 4.2, X(W), oy - 1.8);
  doc.line(ox - 3, Y(0), ox - 3, Y(H)); doc.line(ox - 4.2, Y(0), ox - 1.8, Y(0)); doc.line(ox - 4.2, Y(H), ox - 1.8, Y(H));
  doc.setFontSize(8); doc.setTextColor(15, 42, 58); doc.setFont('helvetica', 'bold');
  doc.text(`${fmt(W)} ${u}${r.rollo ? ' (largo usado)' : ''}`, X(W / 2), oy - 4.3, { align: 'center' });
  const tH = `${fmt(H)} ${u}`; doc.text(tH, ox - 4.3, Y(H / 2) + doc.getTextWidth(tH) / 2, { angle: 90 });
  // retales
  doc.setFont('helvetica', 'normal');
  hoja.sobrantes.filter(esRetal).forEach(sb => {
   doc.setDrawColor(139, 162, 177); doc.setLineWidth(0.2); doc.setLineDashPattern([1.2, 0.8], 0);
   doc.rect(X(sb.x), Y(sb.y), sb.w * s, sb.h * s, 'S'); doc.setLineDashPattern([], 0);
   doc.setTextColor(111, 133, 145); doc.setFont('helvetica', 'normal');
   ladosPDF(doc, sb, s, X, Y);
   const f = Math.min(7, sb.w * s / 6 * 2.83, sb.h * s / 3 * 2.83);
   if (f >= 4) { doc.setFontSize(f); doc.setTextColor(139, 162, 177); doc.text('Retal', X(sb.x + sb.w / 2), Y(sb.y + sb.h / 2) + f / 2.83 * 0.5, { align: 'center' }); }
  });
  // piezas
  hoja.piezas.forEach(p => {
   doc.setFillColor(...hslRgb(tono(p.fila), 62, 86)); doc.setDrawColor(...hslRgb(tono(p.fila), 45, 34)); doc.setLineWidth(0.25);
   doc.rect(X(p.x), Y(p.y), p.w * s, p.h * s, 'FD');
   doc.setTextColor(15, 42, 58); doc.setFont('helvetica', 'bold');
   const L = ladosPDF(doc, p, s, X, Y);
   const ix = X(p.x) + L.dh, iy = Y(p.y) + L.dw, iw = p.w * s - L.dh, ih = p.h * s - L.dw;
   const fl = Math.min(11, iw / (p.rot ? 2.6 : 1.2) * 2.83, ih / 1.3 * 2.83); // pt
   if (fl >= 3) { doc.setTextColor(...hslRgb(tono(p.fila), 45, 30)); doc.setFontSize(fl); doc.text(letra(p.fila) + (p.rot ? ' (g)' : ''), ix + iw / 2, iy + ih / 2 + fl / 2.83 * 0.36, { align: 'center' }); }
  });
  // cortes numerados
  if (verCortes) {
   doc.setDrawColor(217, 48, 37); doc.setLineWidth(0.15); doc.setLineDashPattern([1, 0.6], 0);
   hoja.cortes.forEach(c => doc.line(X(c.x1), Y(c.y1), X(c.x2), Y(c.y2)));
   doc.setLineDashPattern([], 0);
   const rr = Math.max(1.4, Math.min(2.2, Math.min(bw, bh) / 70));
   hoja.cortes.forEach(c => {
    const [px, py] = puntoCorte(c, rr / s); const mx = X(px), my = Y(py);
    doc.setFillColor(217, 48, 37); doc.circle(mx, my, rr, 'F');
    doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(rr * 2.83 * (c.n > 99 ? 0.75 : 0.95));
    doc.text(String(c.n), mx, my + rr * 0.36, { align: 'center' });
   });
  }
  // columna derecha: piezas + retales + secuencia
  let tx = PW - M - lado, ty = 38;
  const linea = (txt, opt = {}) => {
   if (ty > PH - 12) { doc.addPage(); pag++; cabecera(nombre + ' (continuación)', pag); tx = M; ty = 36; }
   doc.setFont('helvetica', opt.b ? 'bold' : 'normal'); doc.setFontSize(opt.size || 7.6); doc.setTextColor(...(opt.color || [15, 42, 58]));
   const partes = doc.splitTextToSize(sinAcento(txt), (opt.ancho || lado));
   doc.text(partes, tx, ty); ty += partes.length * (opt.size || 7.6) / 2.83 * 1.3 + (opt.extra || 0);
  };
  linea(g.idx.length > 1 ? 'PIEZAS EN CADA LÁMINA' : 'PIEZAS', { b: true, size: 7, color: [139, 162, 177], extra: 0.8 });
  const cuenta = new Map(); hoja.piezas.forEach(p => cuenta.set(p.fila, (cuenta.get(p.fila) || 0) + 1));
  [...cuenta.entries()].sort((a, b) => a[0] - b[0]).forEach(([f, n]) => {
   const p = E.piezas[f] || {};
   doc.setFillColor(...hslRgb(tono(f), 62, 86)); doc.setDrawColor(...hslRgb(tono(f), 45, 34)); doc.setLineWidth(0.2);
   doc.rect(tx, ty - 2.6, 3.4, 3.4, 'FD');
   const old = tx; tx += 5; linea(`${letra(f)} · ${p.ref ? p.ref + ' · ' : ''}${fmt(p.w)} × ${fmt(p.h)}  —  × ${n}`, { ancho: lado - 5 }); tx = old;
  });
  const ret = hoja.sobrantes.filter(esRetal).sort((a, b) => b.w * b.h - a.w * a.h);
  if (ret.length) { ty += 2; linea('RETALES PARA GUARDAR', { b: true, size: 7, color: [139, 162, 177], extra: 0.8 }); ret.forEach(sb => linea(`${fmt(sb.w)} × ${fmt(sb.h)} ${u}`)); }
  ty += 2; linea(`SECUENCIA DE CORTES (${hoja.cortes.length})`, { b: true, size: 7, color: [139, 162, 177], extra: 0.8 });
  if (r.refile > 0) linea(`Antes: refilar ${String(r.refile).replace('.', ',')} mm en cada borde.`);
  hoja.cortes.forEach(c => linea(`${c.n}. Trozo ${fmt(c.trozo.w)} × ${fmt(c.trozo.h)}: corte ${c.eje === 'h' ? 'horizontal' : 'vertical'} a ${fmt(c.a)} ${c.eje === 'h' ? 'desde arriba' : 'desde la izq.'}`, { size: 7 }));
  // pie
  doc.setFontSize(6.5); doc.setTextColor(139, 162, 177); doc.setFont('helvetica', 'normal');
  doc.text(`Medidas en ${u}. Cortes de borde a borde (guillotina), en el orden numerado. (g) = pieza girada. Vimocol · Cll. 15 # 8-11, Villavicencio · 310 607 0065`, M, PH - 6);
 });
 const nombreArchivo = `Plano de cortes ${E.trabajo ? E.trabajo.replace(/[^\p{L}\p{N} _-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 40) + ' ' : ''}${new Date().toISOString().slice(0, 10)}.pdf`;
 doc.save(nombreArchivo);
}


// ================= TRABAJOS GUARDADOS (en la nube) =================
const CAMPOS_T = ['modo', 'unidad', 'lamW', 'lamH', 'rolH', 'rolW', 'kerfLamina', 'kerfRollo', 'refile', 'retal', 'girar', 'trabajo', 'piezas'];
let listaT = [], nombresT = new Map();
const hora = () => new Date().toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' });
const puedeEditar = dueno => dueno === perfil.id || ctx.esAdmin;
function pintarTrabajo(estado) {
 $('trabNombre').textContent = trabajoId ? (E.trabajo || 'Sin nombre') : 'Trabajo nuevo';
 const e = $('trabEstado');
 e.textContent = estado != null ? estado : (trabajoId ? (sinGuardarFlag ? 'Cambios sin guardar' : 'Guardado en la nube') : 'Todavía no está guardado');
 e.className = (!trabajoId || sinGuardarFlag) ? 'pend' : 'ok';
}
function sinGuardar() { if (!sinGuardarFlag) { sinGuardarFlag = true; pintarTrabajo(); } }
function olvidarTrabajo() { trabajoId = trabajoDueno = null; E._id = E._dueno = null; sinGuardarFlag = false; pintarTrabajo(); }

async function guardarTrabajo() {
 const nombre = (E.trabajo || '').trim();
 if (!nombre) { $('trabajo').classList.add('mal'); $('trabajo').focus(); pintarTrabajo('Escriba el nombre del trabajo (en el paso 2) para guardarlo.'); return; }
 $('trabajo').classList.remove('mal');
 const datos = {}; CAMPOS_T.forEach(k => { datos[k] = E[k]; });
 const vigente = ultimo && ultimo.ok && !$('res').classList.contains('viejo');
 const resumen = vigente ? { hojas: ultimo.resumen.hojas, aprovechamiento: ultimo.resumen.aprovechamiento, piezas: ultimo.resumen.piezas, largoUsado: ultimo.resumen.largoUsado, rollo: ultimo.rollo } : null;
 const b = $('btnGuardarT'); b.disabled = true; b.textContent = 'Guardando…';
 const editar = trabajoId && puedeEditar(trabajoDueno);
 const q = editar ? sb.from('trabajos_corte').update({ nombre, datos, resumen }).eq('id', trabajoId) : sb.from('trabajos_corte').insert({ nombre, datos, resumen });
 const { data, error } = await q.select('id, creado_por').single();
 b.disabled = false; b.textContent = 'Guardar';
 if (error) { pintarTrabajo('No se pudo guardar: ' + error.message); return; }
 const copia = trabajoId && !editar;
 trabajoId = data.id; trabajoDueno = data.creado_por; E._id = trabajoId; E._dueno = trabajoDueno; guardar();
 sinGuardarFlag = false; pintarTrabajo((copia ? 'Guardado como copia suya · ' : 'Guardado · ') + hora());
}

async function abrirLista() {
 $('modalTrab').classList.add('on'); $('listaTrab').innerHTML = '<p class="ayuda">Cargando…</p>';
 const [t, p] = await Promise.all([
  sb.from('trabajos_corte').select('id, nombre, resumen, creado_por, actualizado').order('actualizado', { ascending: false }).limit(200),
  sb.from('perfiles').select('id, nombre, correo'),
 ]);
 if (t.error) { $('listaTrab').innerHTML = `<div class="aviso err">${esc(t.error.message)}</div>`; return; }
 listaT = t.data; nombresT = new Map((p.data || []).map(x => [x.id, x.nombre || x.correo]));
 pintarLista(); setTimeout(() => $('buscaTrab').focus(), 30);
}
function pintarLista() {
 const q = $('buscaTrab').value.trim().toLowerCase();
 const l = listaT.filter(x => !q || x.nombre.toLowerCase().includes(q) || (nombresT.get(x.creado_por) || '').toLowerCase().includes(q));
 $('listaTrab').innerHTML = l.length ? l.map(x => {
  const r = x.resumen || {};
  const det = r.piezas ? ` · ${r.piezas} piezas · ${r.rollo ? fmtLargo(r.largoUsado) + ' de rollo' : r.hojas + ' lámina' + (r.hojas === 1 ? '' : 's')}` : '';
  return `<div class="trab-item"><button type="button" class="trab-abrir" data-abrir="${x.id}"><b>${esc(x.nombre)}</b><small>${esc(nombresT.get(x.creado_por) || '')} · ${new Date(x.actualizado).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' })}${det}</small></button>${puedeEditar(x.creado_por) ? `<button type="button" class="borrar" data-borrar-t="${x.id}" aria-label="Borrar ${esc(x.nombre)}">×</button>` : ''}</div>`;
 }).join('') : `<p class="ayuda">${listaT.length ? 'Ningún trabajo coincide.' : 'Todavía no hay trabajos guardados.'}</p>`;
}
async function abrirTrabajo(id) {
 const { data, error } = await sb.from('trabajos_corte').select('id, nombre, datos, creado_por').eq('id', id).single();
 if (error) { $('listaTrab').insertAdjacentHTML('afterbegin', `<div class="aviso err">${esc(error.message)}</div>`); return; }
 E = Object.assign({}, base, data.datos, { trabajo: data.nombre, _id: data.id, _dueno: data.creado_por });
 trabajoId = data.id; trabajoDueno = data.creado_por; sinGuardarFlag = false;
 guardar(); pintarCampos(); $('modalTrab').classList.remove('on');
 ultimo = null; $('res').classList.remove('viejo');
 pintarTrabajo(puedeEditar(trabajoDueno) ? 'Abierto · ' + hora() : 'Es de otra persona: si lo cambia y guarda, queda una copia suya');
 calcular();
}
$('btnGuardarT').addEventListener('click', guardarTrabajo);
$('btnAbrirT').addEventListener('click', abrirLista);
$('btnNuevoT').addEventListener('click', () => {
 E = Object.assign({}, base, { unidad: E.unidad, modo: E.modo, lamW: E.lamW, lamH: E.lamH, rolH: E.rolH, rolW: E.rolW, kerfLamina: E.kerfLamina, kerfRollo: E.kerfRollo, refile: E.refile, retal: E.retal, girar: E.girar, piezas: [{ ref: '', w: null, h: null, cant: 1 }] });
 olvidarTrabajo(); guardar(); pintarCampos();
 ultimo = null; $('salida').hidden = true; $('vacio').hidden = false; $('res').classList.remove('viejo');
 $('trabajo').focus();
});
$('buscaTrab').addEventListener('input', pintarLista);
$('cerrarTrab').addEventListener('click', () => $('modalTrab').classList.remove('on'));
$('modalTrab').addEventListener('click', e => { if (e.target.id === 'modalTrab') $('modalTrab').classList.remove('on'); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') $('modalTrab').classList.remove('on'); });
let borrarPend = null;
$('listaTrab').addEventListener('click', async e => {
 const a = e.target.closest('[data-abrir]'); if (a) return abrirTrabajo(a.dataset.abrir);
 const b = e.target.closest('[data-borrar-t]'); if (!b) return;
 const id = b.dataset.borrarT;
 if (borrarPend !== id) { borrarPend = id; b.textContent = '¿Borrar?'; b.classList.add('confirmar'); setTimeout(() => { if (borrarPend === id) { borrarPend = null; pintarLista(); } }, 3000); return; }
 borrarPend = null;
 const { error } = await sb.from('trabajos_corte').delete().eq('id', id);
 if (error) { $('listaTrab').insertAdjacentHTML('afterbegin', `<div class="aviso err">${esc(error.message)}</div>`); return; }
 listaT = listaT.filter(x => x.id !== id); if (id === trabajoId) olvidarTrabajo(); pintarLista();
});

// ================= INICIO =================
pintarCampos();
pintarTrabajo();
if (E.piezas.some(p => p.w > 0 && p.h > 0)) total();
})();
