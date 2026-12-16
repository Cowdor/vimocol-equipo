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
