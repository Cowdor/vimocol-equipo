# Vimocol · Sistema del equipo (equipo.vimocol.com)

Herramientas internas del taller. **No es público**: todo exige usuario y contraseña.

## Qué hay
| Página | Qué hace | Quién |
|---|---|---|
| `/` | Ingreso y panel. Administración del equipo (roles, activar/desactivar). | Todos / admin |
| `/cortes` | Optimizador de cortes (láminas y rollos), en cm. Trabajos guardados en la nube. | Todos |
| `/inventario` | Catálogo con códigos y precios de venta. Costos, márgenes, edición e historial. | Todos / admin |

## Cómo está armada la seguridad
- **Supabase Auth**: cada persona tiene su usuario; no hay registro abierto (los crea el admin).
- **Reglas en la base de datos (RLS)**: la base decide qué entrega a cada usuario. Los **costos** (`costos`) y el **historial** (`cambios`) solo salen para rol `admin`, aunque alguien modifique la página.
- Usuarios **desactivados** no ven nada. Nadie puede cambiarse su propio rol, y siempre queda al menos un admin.
- Todo cambio de precio o costo queda registrado (quién, cuándo, antes → después).
- Cabeceras de seguridad (CSP, no indexar, no incrustar) en `vercel.json`. Librerías copiadas en `js/vendor` (sin depender de terceros).
- `js/config.js` lleva la clave **publishable** de Supabase, que está hecha para ir en el navegador. La clave secreta **nunca** va en este repositorio.

## Base de datos
Proyecto Supabase `vimocol-equipo`. Las migraciones aplicadas están en `supabase/`.

## Publicar cambios
Cada `git push` a `main` se publica en equipo.vimocol.com (Vercel).

## Proyectos y cotizaciones (dic 2026)

- `/proyectos` lista de obras · `/proyecto?id=` pasos: Proyecto → Zonas → Vanos → Despiece → Cotización.
- Medidas en pantalla en **cm**; se guardan en mm porque las fórmulas de descuento están en mm.
- Guardado automático: primero en el teléfono (`localStorage`, clave `vm_proy_<id>`), luego en Supabase con control de versión (`actualizado`). Si dos personas guardan a la vez, se pregunta qué versión dejar.
- `sw.js` guarda copia de las páginas (nunca datos de Supabase) para abrirlas sin señal.
- `js/vanos-motor.js`: fórmulas (analizador propio, sin `eval`, por la CSP), despiece, tiras de aluminio y plano 2D.
- `js/cotizacion-pdf.js`: PDF carta con marca Vimocol. La cotización emitida guarda una copia fija **sin costos** (con los planos dibujados); el número `COT-AAAA-0001` lo pone la base de datos y la fila no se puede modificar después (solo su estado).
- `/configuracion` (solo admin): parámetros (mano de obra, instalación, IVA, NIT, condiciones…) y editor de tipologías con prueba en vivo.
- Valores marcados "por definir" en `parametros` muestran un aviso en la cotización hasta que Vimocol los confirme.

## Toma rápida de medidas (dic 2026)

- El proyecto tiene tres pestañas: **Medir**, **Completar** y **Cotizar**. Los datos de la obra se abren con el botón "Datos de la obra".
- **Medir:** todas las zonas en una pantalla, cada una se despliega. Los vanos se anotan en una hoja que se abre encima:
  - categoría
  - medidas con **teclado propio** (también funciona el teclado físico)
  - hojas F/C
  - iguales y dónde queda
  - "Guardar y otro" deja el siguiente vano listo con la misma categoría y las mismas hojas.
- **Formas irregulares:** círculo, medio punto, arco rebajado, triángulo, inclinado y punta, o una silueta dibujada sobre cuadrícula con la medida de cada lado y una diagonal (`VMV.geometria`).
  - El material se cobra por el rectángulo que contiene la forma, más el parámetro `recargo_irregular` (por definir).
  - Los irregulares se cotizan como vidrio o película. El marco curvo o inclinado va como línea adicional.
- **Completar:** lista de lo que le falta a cada vano (sistema, color, vidrio). Se marcan varios y se les aplica todo de una vez, o se completan uno por uno.
- **Cotizar:** solo entran los vanos completos.
