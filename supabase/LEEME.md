# Base de datos (Supabase · proyecto `vimocol-equipo`)

Migraciones aplicadas (el SQL completo queda guardado en Supabase → Database → Migrations):
1. `base_equipo_roles_inventario_cortes`: perfiles y roles, inventario (`items`), costos solo admin (`costos`),
   historial (`cambios`), trabajos del optimizador (`trabajos_corte`), reglas RLS y disparadores.
2. `items_categorias_ampliadas`: categorías Herraje vidrio templado e Insumo.
3. `permisos_usuarios_con_sesion`: permisos solo para usuarios con sesión.

Los datos de costos **no** se guardan en este repositorio: viven solo en la base de datos.
