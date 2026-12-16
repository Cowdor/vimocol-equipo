/* Vimocol · carga del catálogo (inventario, tipologías y parámetros) para proyectos y cotizaciones.
 * Los costos solo se piden si el usuario es admin y NUNCA se guardan en el teléfono.
 * Sin señal se usa la última copia (sin costos) guardada en este equipo.
 */
(function () {
  'use strict';
  const LLAVE = 'vm_cat_v1';

  async function catalogo(sb, esAdmin) {
    try {
      const [ri, rt, rp] = await Promise.all([
        sb.from('items').select('codigo,categoria,sistema,funcion,color,espesor,descripcion,unidad,precio_venta,precio_instalado,activo'),
        sb.from('tipologias').select('id,nombre,orden,receta,activo').order('orden'),
        sb.from('parametros').select('clave,valor,etiqueta,ayuda,grupo,orden,por_definir').order('grupo').order('orden'),
      ]);
      for (const r of [ri, rt, rp]) if (r.error) throw r.error;
      const base = { items: ri.data, tipologias: rt.data, parametros: rp.data, fecha: new Date().toISOString() };
      try { localStorage.setItem(LLAVE, JSON.stringify(base)); } catch (_) {}
      const out = armar(base);
      if (esAdmin) {
        const rc = await sb.from('costos').select('codigo,costo_unidad,costo_presentacion,presentacion,cant_presentacion');
        if (!rc.error) {
          const m = new Map(rc.data.map(c => [c.codigo, c]));
          out.items = out.items.map(i => { const c = m.get(i.codigo); return c ? { ...i, costo_unidad: c.costo_unidad != null ? +c.costo_unidad : null, costo_presentacion: c.costo_presentacion != null ? +c.costo_presentacion : null, presentacion: c.presentacion } : i; });
          out.conCostos = true;
        }
      }
      return out;
    } catch (e) {
      let g = null; try { g = JSON.parse(localStorage.getItem(LLAVE)); } catch (_) {}
      if (!g) throw e;
      const out = armar(g); out.sinConexion = true; return out;
    }
  }

  function armar(b) {
    const params = {};
    for (const p of b.parametros) params[p.clave] = p.valor;
    return {
      items: b.items.map(i => ({ ...i, precio_venta: i.precio_venta != null ? +i.precio_venta : null, precio_instalado: i.precio_instalado != null ? +i.precio_instalado : null })),
      tipologias: b.tipologias.filter(t => t.activo !== false).map(t => ({ ...t.receta, id: t.id, nombre: t.nombre })),
      tipologiasTodas: b.tipologias,
      params, parametros: b.parametros, fecha: b.fecha, conCostos: false,
    };
  }

  window.VM = Object.assign(window.VM || {}, { catalogo });
})();
