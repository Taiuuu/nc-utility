Antes de cualquier tarea:

1. Inspeccioná el estado real del repositorio; no asumas que algo existe.
2. Leé context.md y los docs/ relevantes.
3. Respetá la arquitectura y las convenciones existentes.

Reglas permanentes:

- No modifiques módulos fuera del alcance del prompt.
- No dupliques código ni funcionalidad; reutilizá @nc/shared y @nc/ui.
- TypeScript estricto. Rust sin unwrap()/expect() en código de producción.
- Validá toda entrada externa (zod en TS, serde en Rust). Manejo de errores explícito.
- Nunca pongas secretos en el repositorio. Nunca uses la service_role key fuera de Edge Functions.
- RLS activado en toda tabla nueva; sin políticas permisivas por defecto.
- El servidor nunca manda comandos arbitrarios a la app; solo datos con operaciones en lista blanca.
- Si falta algo manual del usuario (cuenta, credencial, dominio, instalación): DETENETE y explicá paso a paso qué hacer.
- Antes de terminar, corré lint, typecheck y los tests relevantes.
- Actualizá docs/ y context.md cuando cambie algo estructural.
- Commits en inglés, Conventional Commits.
- Al terminar informá: qué hiciste, archivos creados/modificados, pruebas ejecutadas, resultado, pendientes y problemas.
- No avances a etapas que no te pedí.
- Respondé en español rioplatense.
