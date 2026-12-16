/* Vimocol · PDF de la cotización para el cliente (carta, con marca Vimocol).
 * Recibe la fila de la tabla cotizaciones: { numero, creado, datos }. Los datos ya vienen sin costos.
 */
(function () {
  'use strict';
  const CY = [26, 155, 204], CYD = [31, 95, 139], INK = [15, 42, 58], SOFT = [92, 117, 133], LINE = [214, 228, 236];
  const cop = n => '$' + Math.round(+n || 0).toLocaleString('es-CO');
  const fecha = d => d.toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' });
  // jsPDF con Helvetica solo entiende Latin-1: se cambian los pocos caracteres que no están
  const t = s => String(s == null ? '' : s).replace(/[−–—]/g, '-').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/…/g, '...').replace(/[^\x00-\xff]/g, '');

  // Plano SVG -> imagen JPG (fondo blanco) para meter en el PDF
  function svgAImagen(svg, ancho = 520) {
    return new Promise(res => {
      if (!svg) return res(null);
      const m = /viewBox="([-\d.\s]+)"/.exec(svg); const vb = m ? m[1].trim().split(/\s+/).map(Number) : [0, 0, 4, 3];
      const alto = Math.round(ancho * vb[3] / vb[2]);
      const url = URL.createObjectURL(new Blob([svg.replace('<svg ', `<svg width="${ancho}" height="${alto}" `)], { type: 'image/svg+xml' }));
      const img = new Image();
      img.onload = () => {
        try {
          const c = document.createElement('canvas'); c.width = ancho; c.height = alto;
          const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, ancho, alto); g.drawImage(img, 0, 0, ancho, alto);
          res({ data: c.toDataURL('image/jpeg', 0.9), r: alto / ancho });
        } catch (_) { res(null); } finally { URL.revokeObjectURL(url); }
      };
      img.onerror = () => { URL.revokeObjectURL(url); res(null); };
      img.src = url;
    });
  }

  // Marca Vimocol (mismo dibujo que el logo de 40 × 36): la V y los tres rombos. k = mm por unidad.
  function logo(doc, x, y, k) {
    const P = (u, v) => [x + u * k, y + v * k];
    doc.setFillColor(222, 238, 248); doc.setDrawColor(...CY); doc.setLineWidth(2.5 * k); doc.setLineJoin('round'); doc.setLineCap('round');
    const [ax, ay] = P(8, 4);
    doc.lines([[12 * k, 24 * k], [12 * k, -24 * k]], ax, ay, [1, 1], 'FD', false);
    const r = 7.07 * k;
    [[8, [96, 160, 206]], [18, [133, 199, 238]], [28, [184, 218, 240]]].forEach(([cx, col]) => {
      const [px, py] = P(cx, 23); doc.setFillColor(...col);
      doc.lines([[r, r], [-r, r], [-r, -r]], px, py - r, [1, 1], 'F', true);
    });
  }

  async function cotizacionPDF(fila) {
    const d = fila.datos, { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'mm', format: 'letter' });
    const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), m = 14, ancho = W - 2 * m;
    const emitida = new Date(fila.creado || Date.now());
    const vence = d.validez_dias ? new Date(emitida.getTime() + d.validez_dias * 864e5) : null;
    const planos = await Promise.all(d.lineas.map(l => svgAImagen(l.plano)));

    // ---- encabezado ----
    logo(doc, m, 10, 0.5);
    doc.setTextColor(...INK); doc.setFont('helvetica', 'bold'); doc.setFontSize(16);
    doc.text(t(d.empresa.nombre), m + 22, 18);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...SOFT);
    const emp = ['Arte & Diseño del Cristal · Vidrios y Molduras', d.empresa.nit ? 'NIT ' + d.empresa.nit : '', d.empresa.direccion, [d.empresa.telefonos, d.empresa.correo].filter(Boolean).join(' · ')].filter(Boolean);
    emp.forEach((l, i) => doc.text(t(l), m + 22, 23 + i * 4));
    // recuadro del número
    const bx = W - m - 62;
    doc.setFillColor(238, 247, 252); doc.setDrawColor(...LINE); doc.roundedRect(bx, 10, 62, 28, 2, 2, 'FD');
    doc.setTextColor(...CYD); doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.text('COTIZACIÓN', bx + 5, 17);
    doc.setFontSize(14); doc.setTextColor(...INK); doc.text(t(fila.numero || 'BORRADOR'), bx + 5, 24);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...SOFT);
    doc.text(t('Fecha: ' + fecha(emitida)), bx + 5, 30);
    if (vence) doc.text(t('Válida hasta: ' + fecha(vence)), bx + 5, 34.5);
    let y = 44;
    doc.setDrawColor(...CY); doc.setLineWidth(0.8); doc.line(m, y, W - m, y);

    // ---- cliente ----
    y += 7;
    const par = (et, val, x, yy, w) => { doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(...SOFT); doc.text(t(et.toUpperCase()), x, yy); doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(...INK); const ls = doc.splitTextToSize(t(val || '—'), w); doc.text(ls.slice(0, 2), x, yy + 4.5); return ls.length > 1 ? 9 : 4.5; };
    const col = ancho / 2;
    const h1 = Math.max(par('Cliente', d.proyecto.cliente, m, y, col - 6), par('Obra', d.proyecto.nombre, m + col, y, col));
    y += h1 + 6;
    const h2 = Math.max(par('Teléfono', d.proyecto.telefono, m, y, col - 6), par('Dirección', d.proyecto.direccion, m + col, y, col));
    y += h2 + 8;

    // ---- tabla ----
    const C = { n: m, plano: m + 8, desc: m + 40, cant: W - m - 62, unit: W - m - 30, tot: W - m };
    const cabecera = () => {
      doc.setFillColor(...CY); doc.rect(m, y, ancho, 8, 'F');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.setTextColor(255, 255, 255);
      doc.text('#', C.n + 2, y + 5.3); doc.text('PLANO', C.plano + 2, y + 5.3); doc.text('DESCRIPCIÓN', C.desc, y + 5.3);
      doc.text('CANT.', C.cant, y + 5.3, { align: 'right' }); doc.text('VALOR UNIT.', C.unit, y + 5.3, { align: 'right' }); doc.text('TOTAL', C.tot - 2, y + 5.3, { align: 'right' });
      y += 10;
    };
    const pie = 22;
    const nuevaPagina = () => { doc.addPage(); y = 16; cabecera(); };
    cabecera();
    d.lineas.forEach((l, i) => {
      const img = planos[i], wd = C.cant - 16 - C.desc;
      doc.setFontSize(9.5);
      const tit = [l.codigo, l.zona, l.ubic].filter(Boolean).join(' · ');
      const txt = doc.splitTextToSize(t(l.descripcion), wd);
      const altoTxt = (tit ? 5 : 0) + txt.length * 4.2;
      const ih = img ? Math.min(24, 30 * img.r) : 0, iw = img ? ih / img.r : 0;
      const alto = Math.max(altoTxt, ih) + 5;
      if (y + alto > H - pie) nuevaPagina();
      doc.setTextColor(...SOFT); doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.text(String(l.item), C.n + 2, y + 4);
      if (img) doc.addImage(img.data, 'JPEG', C.plano + (30 - iw) / 2, y, iw, ih);
      let ty = y + 4;
      if (tit) { doc.setFont('helvetica', 'bold'); doc.setTextColor(...INK); doc.text(t(tit), C.desc, ty, { maxWidth: wd }); ty += 5; }
      doc.setFont('helvetica', 'normal'); doc.setTextColor(...(tit ? SOFT : INK)); doc.text(txt, C.desc, ty);
      doc.setTextColor(...INK); doc.setFontSize(9.5);
      doc.text(String(+l.cant % 1 ? (+l.cant).toLocaleString('es-CO') : l.cant), C.cant, y + 4, { align: 'right' });
      doc.text(cop(l.unit), C.unit, y + 4, { align: 'right' });
      doc.setFont('helvetica', 'bold'); doc.text(cop(l.total), C.tot - 2, y + 4, { align: 'right' });
      y += alto;
      doc.setDrawColor(...LINE); doc.setLineWidth(0.2); doc.line(m, y - 2, W - m, y - 2);
    });

    // ---- totales ----
    const filas = [['Subtotal', cop(d.subtotal)]];
    if (d.descuento) filas.push([`Descuento ${(+d.descuento_pct).toLocaleString('es-CO')} %`, '-' + cop(d.descuento)]);
    if (d.iva_incluido) filas.push([`IVA ${Math.round(d.iva_pct * 100)} %`, cop(d.iva)]);
    if (y + filas.length * 6 + 14 > H - pie) { doc.addPage(); y = 16; }
    y += 2;
    const tx = W - m - 80;
    doc.setFontSize(10);
    for (const [a, b] of filas) { doc.setFont('helvetica', 'normal'); doc.setTextColor(...SOFT); doc.text(t(a), tx, y + 4); doc.setTextColor(...INK); doc.text(b, W - m - 2, y + 4, { align: 'right' }); y += 6; }
    doc.setFillColor(238, 247, 252); doc.rect(tx - 3, y, 83, 10, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(...CYD); doc.text('TOTAL', tx, y + 6.8); doc.text(cop(d.total), W - m - 2, y + 6.8, { align: 'right' });
    y += 16;

    // ---- condiciones ----
    const bloque = (et, val) => {
      if (!val) return;
      doc.setFontSize(9.5);
      const ls = doc.splitTextToSize(t(val), ancho);
      if (y + 6 + ls.length * 4.3 > H - pie) { doc.addPage(); y = 16; }
      doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(...CYD); doc.text(t(et.toUpperCase()), m, y); y += 4.5;
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(...INK); doc.text(ls, m, y); y += ls.length * 4.3 + 3;
    };
    bloque('Forma de pago', d.forma_pago);
    bloque('Tiempo de entrega', d.tiempo_entrega);
    bloque('Validez', d.validez_dias ? `${d.validez_dias} días a partir de la fecha de esta cotización.` : '');
    bloque('Condiciones', d.condiciones);
    bloque('Observaciones', d.observaciones);
    if (y + 16 > H - pie) { doc.addPage(); y = 16; }
    y += 6;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...SOFT);
    doc.text(t('Elaboró: ' + (d.elaboro || '')), m, y);

    // ---- pie de cada página ----
    const n = doc.getNumberOfPages();
    for (let p = 1; p <= n; p++) {
      doc.setPage(p);
      doc.setDrawColor(...LINE); doc.setLineWidth(0.3); doc.line(m, H - 13, W - m, H - 13);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(...SOFT);
      doc.text(t([d.empresa.nombre, d.empresa.telefonos, d.empresa.correo, 'vimocol.com'].filter(Boolean).join(' · ')), m, H - 8.5);
      doc.text(t(`${fila.numero || ''}  ·  Página ${p} de ${n}`), W - m, H - 8.5, { align: 'right' });
    }
    doc.setProperties({ title: `Cotización ${fila.numero || ''} · ${d.proyecto.cliente || d.proyecto.nombre}`, author: d.empresa.nombre, creator: 'Sistema del equipo Vimocol' });
    return doc;
  }

  window.VM = Object.assign(window.VM || {}, { cotizacionPDF });
})();
