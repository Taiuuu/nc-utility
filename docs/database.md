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

## Esquema E2.2

| Objeto                   | Uso                                                                                                               |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| `customers`              | Datos mínimos de contacto y notas para administración de clientes. No almacena información de PC.                 |
| `licenses`               | Licencia, hash irreversible de su key, plan, estado, fechas y cupo. La key completa no se guarda.                 |
| `devices`                | Huella hasheada y metadatos mínimos del dispositivo activado. No se almacenan direcciones IP.                     |
| `license_is_valid()`     | Calcula si una licencia activa sigue vigente; la caducidad se deriva de `expires_at`, no es un estado almacenado. |
| `enforce_device_limit()` | Trigger interno que bloquea la licencia y fuerza `max_devices` ante altas y reactivaciones concurrentes.          |

Relaciones:

```text
plans ──< licenses >── customers
             │
             └──< devices
```

`customers.display_name` se valida por longitud después de `btrim`; `contact_channel` se limita a canales conocidos. `licenses.key_hash` contiene 64 dígitos hexadecimales minúsculos y `key_hint` únicamente los últimos cuatro caracteres en mayúsculas o dígitos. El servidor calcula el hash con un pepper guardado como secreto de Edge Functions. `duration_days` conserva el valor del plan al emitir la licencia; `NULL` significa sin vencimiento. `expires_at` se establece en la primera activación y la licencia está vigente solo mientras sea nulo o futuro. `revoked_at` debe corresponder exactamente al estado `revoked`.

Los dispositivos tienen una huella SHA-256 en hexadecimal, estado activo o revocado y nombres/versiones acotados. La combinación de licencia y huella es única. El trigger serializa cambios activos por licencia antes de contar dispositivos, evitando superar el cupo con activaciones simultáneas. Los datos se limitan a lo necesario para gestionar el contacto, el acceso y la activación; no se guardan IPs.

### Columnas y validaciones E2.2

| Tabla       | Columnas                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `customers` | `id` UUID generado; `display_name` obligatorio, 1–120 caracteres tras `btrim`; `contact_channel` obligatorio, por defecto `other`, limitado a `instagram`, `tiktok`, `whatsapp`, `discord`, `email` u `other`; `contact_value` opcional de hasta 200 caracteres; `notes` opcional de hasta 4000; `created_at` y `updated_at` con fecha de creación y actualización automática.                                                                                                                                                                                                                                                                                                                                                        |
| `licenses`  | `id` UUID; `key_hash` único, obligatorio, SHA-256/HMAC-SHA-256 hexadecimal minúsculo de 64 caracteres; `key_hint` obligatorio, cuatro caracteres `[A-Z0-9]`; `customer_id` opcional con borrado restringido; `plan_id` obligatorio con borrado restringido; `status` `active`, `suspended` o `revoked`; `duration_days` positivo o `NULL`; `issued_at` obligatorio; `activated_at` de primera activación; `expires_at` opcional no anterior a `issued_at`; `max_devices` de 1 a 10, por defecto 1; `notes` de hasta 4000; `revoked_at` y `revoked_reason` (hasta 500); `created_by` opcional vinculado a Auth; `created_at` y `updated_at` con actualización automática. `revoked_at` existe exactamente cuando `status = 'revoked'`. |
| `devices`   | `id` UUID; `license_id` obligatorio con borrado en cascada; `fingerprint_hash` obligatorio, hexadecimal minúsculo de 64 caracteres; `device_name` y `os_version` opcionales de hasta 120 caracteres; `app_version` opcional de hasta 40; `status` `active` o `revoked`; `first_seen_at` y `last_seen_at` obligatorios; `created_at` y `updated_at` con actualización automática. `(license_id, fingerprint_hash)` es único.                                                                                                                                                                                                                                                                                                           |

Las tres tablas usan `set_updated_at()` en cada actualización. Solo `devices` tiene un índice adicional por `last_seen_at`; `customers` indexa `lower(display_name)` y `licenses` indexa `customer_id`, `plan_id`, `status` y `expires_at`.

### Ajustes de Auth remoto

`supabase/config.toml` solo rige el entorno local y no cambia la configuración del proyecto alojado. En el Dashboard del proyecto, en **Authentication → Sign In / Providers**, deshabilitá el registro de nuevos usuarios y dejá deshabilitados los proveedores OAuth. En **Authentication → Multi-Factor Authentication**, habilitá TOTP para enrollment y verification. La política `is_admin()` exige una sesión `aal2`, por lo que la verificación TOTP debe permanecer habilitada.

### Matriz de permisos

| Tabla           | `anon`          | `authenticated`                                                                                                                                                                                              | `service_role` / Edge Functions                       |
| --------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------- |
| `admins`        | Sin privilegios | `SELECT` solo con `is_admin()`; sin escrituras                                                                                                                                                               | Administración del usuario desde SQL/Dashboard        |
| `features`      | Sin privilegios | `SELECT`, `INSERT`, `UPDATE`, `DELETE` solo con `is_admin()`                                                                                                                                                 | Acceso del servidor según los privilegios de Supabase |
| `plans`         | Sin privilegios | `SELECT`, `INSERT`, `UPDATE`, `DELETE` solo con `is_admin()`                                                                                                                                                 | Acceso del servidor según los privilegios de Supabase |
| `plan_features` | Sin privilegios | `SELECT`, `INSERT`, `UPDATE`, `DELETE` solo con `is_admin()`                                                                                                                                                 | Acceso del servidor según los privilegios de Supabase |
| `audit_log`     | Sin privilegios | `SELECT` solo con `is_admin()`; sin escrituras                                                                                                                                                               | Solo `INSERT`; sin `UPDATE`, `DELETE` ni `TRUNCATE`   |
| `customers`     | Sin privilegios | `SELECT`, `INSERT`, `UPDATE`, `DELETE` sobre todas las columnas, solo con `is_admin()`                                                                                                                       | `SELECT`, `INSERT`, `UPDATE`, `DELETE`                |
| `licenses`      | Sin privilegios | `SELECT` y `DELETE` de filas solo con `is_admin()`; `UPDATE` solo en `customer_id`, `plan_id`, `status`, `duration_days`, `expires_at`, `max_devices`, `notes`, `revoked_at`, `revoked_reason`; sin `INSERT` | `SELECT`, `INSERT`, `UPDATE`, `DELETE`                |
| `devices`       | Sin privilegios | `SELECT` y `DELETE` de filas solo con `is_admin()`; `UPDATE` solo en `status`, `device_name`; sin `INSERT`                                                                                                   | `SELECT`, `INSERT`, `UPDATE`, `DELETE`                |

En `licenses`, `id`, `key_hash`, `key_hint`, `issued_at`, `activated_at`, `created_by`, `created_at` y `updated_at` no se pueden modificar desde la API con una sesión `authenticated`. El panel no inserta licencias ni dispositivos: la creación de licencias requiere calcular el hash con el pepper exclusivamente servidor, y el alta de dispositivos pertenece al flujo de activación en la Edge Function. La API solo permite los cambios administrativos especificados.

`license_is_valid(text, timestamptz)` solo tiene `EXECUTE` para `service_role`; `anon` y `authenticated` no pueden invocarla. Las tablas nuevas revocan permisos de `PUBLIC`, `anon`, `authenticated` y `service_role` antes de otorgar los mínimos explícitos indicados.

Las migraciones y las Edge Functions son código de servidor confiable; no se distribuye `service_role` a los clientes.

## Datos de referencia

El seed inicial crea estos códigos de feature: `monitor.basic`, `pc-profile.export`, `tweaks.office`, `tweaks.gaming`, `tweaks.advanced`, `packs.premium`, `tools.extras` y `before-after.report`.

Los planes iniciales, todos de duración ilimitada, son `free`, `office`, `gaming` y `gaming-plus`. Cada plan incluye las features acumulativas indicadas en el seed. Estos registros son valores iniciales editables desde el panel admin; volver a aplicar el seed no sobrescribe ediciones existentes.

## Prueba de humo RLS

`pnpm db:smoke` usa solo `SUPABASE_URL` y `SUPABASE_PUBLISHABLE_KEY` desde el entorno de la terminal. Acepta claves publishable `sb_publishable_` o la clave pública `anon` legacy; rechaza claves secret/service role. Sin sesión de usuario verifica lecturas y operaciones de escritura sobre las ocho tablas, además de las RPC `is_admin` y `license_is_valid`.

Obtené el Project URL y la clave publishable (o anon) desde el Dashboard de Supabase, **Project Settings → API / API Keys**. En PowerShell, cargalas solo para esa sesión:

```powershell
$env:SUPABASE_URL = "https://<project-ref>.supabase.co"
$env:SUPABASE_PUBLISHABLE_KEY = "<publishable-key>"
pnpm db:smoke
```

No uses ni compartas una clave `secret` o `service_role`.

### Verificación de constraints de licencias

`supabase/tests/licensing-constraints.sql` comprueba constraints, unicidad, validez derivada y cupo del trigger. Inserta datos temporales dentro de `BEGIN` y termina explícitamente en `ROLLBACK`; corrélo contra el proyecto vinculado con la CLI autenticada:

```powershell
supabase db query --linked --file supabase/tests/licensing-constraints.sql
```

La CLI puede requerir `SUPABASE_DB_PASSWORD` en el entorno de la terminal para esta consulta. No la pongas en archivos versionados ni la compartas por chat.

Después de una ejecución correcta, verificá que no persista el cliente de prueba:

```powershell
supabase db query --linked "select count(*) from public.customers where display_name = '__licensing_constraints_test__';"
```

El resultado esperado es `0`. No se necesita ni se debe copiar ninguna clave al script o al chat.
