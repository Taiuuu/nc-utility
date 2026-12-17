# Base de datos

## Convenciones y seguridad

- Tablas y columnas usan `snake_case`.
- Las entidades usan `uuid` como clave primaria por defecto; `audit_log` usa un identity `bigint` append-only.
- Las fechas se guardan como `timestamptz`. Las tablas mutables usan `created_at` y `updated_at`; `updated_at` se mantiene con `set_updated_at()`.
- La API de datos de Supabase expone los objetos del esquema `public`. Por eso, todas las tablas tienen RLS y los roles `anon` y `authenticated` parten sin privilegios; cada acceso requiere un `GRANT` explícito y una política RLS.
- Los clientes no consultan tablas directamente. App, landing y panel se conectan mediante Edge Functions; la clave `service_role` queda del lado servidor.

## Migraciones

1. Crear cada cambio con `supabase migration new <nombre_en_ingles>`.
2. No editar una migración aplicada. Una corrección posterior se agrega en una migración nueva.
3. Revisar el SQL y ejecutar `supabase db push --dry-run` antes de aplicarlo.
4. Aplicar con `supabase db push` y revisar `supabase migration list --linked`.

Las migraciones son versionadas y se aplican en orden cronológico. Los datos de referencia usan `ON CONFLICT DO NOTHING` y no reemplazan cambios hechos desde el panel.

La migración correctiva `revoke_default_function_execute` revoca el `EXECUTE` por defecto heredado de `PUBLIC` a nivel global de PostgreSQL, además de revocar el permiso ya existente de `set_updated_at()`. PostgreSQL no permite que una revocación por esquema anule ese grant global; por eso esta corrección se agrega como una migración nueva, sin modificar la ya aplicada.

## Esquema E2.1

| Objeto             | Uso                                                                                                                                                  |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `admins`           | Relaciona un usuario de Supabase Auth con el único administrador. No permite escrituras desde `authenticated`.                                       |
| `features`         | Catálogo de features identificadas por un código estable.                                                                                            |
| `plans`            | Planes editables con nombre, estado, orden y duración opcional (`NULL` significa ilimitada).                                                         |
| `plan_features`    | Relación muchos-a-muchos entre planes y features.                                                                                                    |
| `audit_log`        | Historial append-only de acciones administrativas. Solo Edge Functions con `service_role` pueden insertar; el panel puede leerlo como administrador. |
| `set_updated_at()` | Función trigger que actualiza `updated_at`.                                                                                                          |
| `is_admin()`       | Comprueba que el usuario esté en `admins` y que el JWT tenga `aal = aal2`.                                                                           |

`is_admin()` es `SECURITY DEFINER`, tiene `search_path` vacío y solo `authenticated` puede ejecutarla. Exigir `aal2` obliga a usar una sesión con MFA en cada política que delega en esta función.

### Ajustes de Auth remoto

`supabase/config.toml` solo rige el entorno local y no cambia la configuración del proyecto alojado. En el Dashboard del proyecto, en **Authentication → Sign In / Providers**, deshabilitá el registro de nuevos usuarios y dejá deshabilitados los proveedores OAuth. En **Authentication → Multi-Factor Authentication**, habilitá TOTP para enrollment y verification. La política `is_admin()` exige una sesión `aal2`, por lo que la verificación TOTP debe permanecer habilitada.

### Matriz de permisos

| Tabla           | `anon`          | `authenticated`                                              | `service_role` / servidor                             |
| --------------- | --------------- | ------------------------------------------------------------ | ----------------------------------------------------- |
| `admins`        | Sin privilegios | `SELECT` solo con `is_admin()`; sin escrituras               | Administración del usuario desde SQL/Dashboard        |
| `features`      | Sin privilegios | `SELECT`, `INSERT`, `UPDATE`, `DELETE` solo con `is_admin()` | Acceso del servidor según los privilegios de Supabase |
| `plans`         | Sin privilegios | `SELECT`, `INSERT`, `UPDATE`, `DELETE` solo con `is_admin()` | Acceso del servidor según los privilegios de Supabase |
| `plan_features` | Sin privilegios | `SELECT`, `INSERT`, `UPDATE`, `DELETE` solo con `is_admin()` | Acceso del servidor según los privilegios de Supabase |
| `audit_log`     | Sin privilegios | `SELECT` solo con `is_admin()`; sin escrituras               | Solo `INSERT`; sin `UPDATE`, `DELETE` ni `TRUNCATE`   |

Las migraciones y las Edge Functions son código de servidor confiable; no se distribuye `service_role` a los clientes.

## Datos de referencia

El seed inicial crea estos códigos de feature: `monitor.basic`, `pc-profile.export`, `tweaks.office`, `tweaks.gaming`, `tweaks.advanced`, `packs.premium`, `tools.extras` y `before-after.report`.

Los planes iniciales, todos de duración ilimitada, son `free`, `office`, `gaming` y `gaming-plus`. Cada plan incluye las features acumulativas indicadas en el seed. Estos registros son valores iniciales editables desde el panel admin; volver a aplicar el seed no sobrescribe ediciones existentes.

## Prueba de humo RLS

`pnpm db:smoke` usa solo `SUPABASE_URL` y `SUPABASE_PUBLISHABLE_KEY` desde el entorno de la terminal. Acepta claves publishable `sb_publishable_` o la clave pública `anon` legacy; rechaza claves secret/service role. Sin sesión de usuario verifica lecturas y operaciones de escritura sobre las cinco tablas, además de la ejecución de `rpc/is_admin`.

Obtené el Project URL y la clave publishable (o anon) desde el Dashboard de Supabase, **Project Settings → API / API Keys**. En PowerShell, cargalas solo para esa sesión:

```powershell
$env:SUPABASE_URL = "https://<project-ref>.supabase.co"
$env:SUPABASE_PUBLISHABLE_KEY = "<publishable-key>"
pnpm db:smoke
```

No uses ni compartas una clave `secret` o `service_role`.
