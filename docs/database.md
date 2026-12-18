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

## Esquema E2.3

| Tabla             | Columnas, restricciones e integridad                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pc_specs`        | Columnas: `id`, `customer_id`, `device_id`, `source`, `schema_version`, `specs`, `cpu_model`, `gpu_model`, `ram_gb`, `os_version`, `consent_at`, `captured_at`, `created_at`. Cliente nullable con `ON DELETE CASCADE`; dispositivo nullable con `ON DELETE SET NULL`. `source` admite `app`/`booking`/`manual`; `schema_version` default 1; `specs` debe ser objeto JSON de hasta 65536 bytes; `cpu_model`, `gpu_model`, `os_version` admiten hasta 200 caracteres; `ram_gb` no puede ser negativa. `source = 'app'` requiere `consent_at`. Snapshot inmutable: no tiene `updated_at` ni permisos de `UPDATE`; cada cambio crea otra fila. Índices por cliente, dispositivo y `captured_at DESC`; no requiere trigger.                                                                                                                                                                                                                                                                                                                                                                                     |
| `bookings`        | Columnas: `id`, `customer_id`, `contact_name`, `contact_channel`, `contact_value`, `plan_id`, `scheduled_at`, `ends_at`, `status`, `source`, `message`, `admin_notes`, `cancelled_reason`, `pc_specs_id`, `created_at`, `updated_at`. Cliente y specs son nullable con `ON DELETE SET NULL`; plan nullable con `ON DELETE RESTRICT`. `contact_name` exige 1–120 caracteres tras `btrim`; `contact_value`, 1–200; `contact_channel` admite `instagram`, `tiktok`, `whatsapp`, `discord`, `email`, `other`. `status` default `requested`, limitado a `requested`/`confirmed`/`completed`/`cancelled`/`no_show`; `source` default `landing`, limitado a `landing`/`manual`; `message` hasta 2000, `admin_notes` hasta 4000 y `cancelled_reason` hasta 500 caracteres. El fin debe ser posterior al inicio y la duración de 15 minutos a 8 horas. Una exclusión GiST sobre `tstzrange` impide superposición para `requested` y `confirmed`; el rango semiabierto permite turnos consecutivos y no requiere `btree_gist`. `set_updated_at()` mantiene `updated_at`. Índices por horario, estado, cliente y plan. |
| `service_records` | Columnas: `id`, `customer_id`, `booking_id`, `license_id`, `plan_id`, `service_type`, `performed_at`, `summary`, `tweaks_applied`, `metrics_before`, `metrics_after`, `outcome`, `price_amount`, `price_currency`, `notes`, `created_at`, `updated_at`. Cliente obligatorio con `ON DELETE RESTRICT`; turno/licencia/plan opcionales con `ON DELETE SET NULL`. `service_type` admite `remote_optimization`, `tweak_session`, `consultation`, `support`, `other`; `outcome` admite `success`, `partial`, `failed`, `pending_followup`. `summary` exige 1–4000 caracteres; `tweaks_applied` es array JSON por defecto vacío y de hasta 65536 bytes; métricas opcionales deben ser objetos JSON de hasta 65536 bytes. `price_amount` es nullable y no negativo; `price_currency` default `ARS` y debe tener tres letras mayúsculas; notas hasta 4000 caracteres. `set_updated_at()` mantiene `updated_at`. Índices por cliente, `performed_at DESC` y turno.                                                                                                                                                   |
| `tweak_packs`     | Columnas: `id`, `code`, `version`, `required_feature`, `manifest`, `manifest_sha256`, `signature`, `signing_key_id`, `min_app_version`, `changelog`, `status`, `published_at`, `withdrawn_at`, `created_by`, `created_at`, `updated_at`. `code` usa el formato de `features.code`; la versión y `min_app_version` usan `^\d+\.\d+\.\d+$`; `(code, version)` es único. `required_feature` referencia `features`; `manifest` es objeto JSON de hasta 262144 bytes; `manifest_sha256` son 64 hexadecimales minúsculos; `signature` admite 80–100 caracteres base64; `signing_key_id` admite 1–64 caracteres; changelog hasta 4000. Estados: `draft`, `published`, `withdrawn`; `published_at` es obligatorio para publicados/retirados y `withdrawn_at` para `withdrawn`. Índices por estado y feature. `set_updated_at()` mantiene `updated_at`; `enforce_tweak_pack_immutability()` permite borrar solo borradores, impide cambiar contenido publicado y limita transiciones a `draft → published → withdrawn`.                                                                                              |

Los horarios de turnos se guardan como `timestamptz` en UTC; la interfaz los presenta en hora de Argentina. Los turnos `requested` también reservan el horario. La disponibilidad horaria se definirá en E13/E15; el formulario público aplicará Turnstile y rate limit desde la Edge Function de E15. Las specs enviadas desde la app requieren consentimiento explícito registrado; son snapshots y se eliminan en cascada al borrar el cliente.

### Diagrama del esquema público completo

El diagrama incluye las 12 tablas públicas. Las referencias a `auth.users` se omiten del dibujo para mantenerlo enfocado en el esquema de negocio.

```mermaid
erDiagram
  admins
  features
  plans
  plan_features
  audit_log
  customers
  licenses
  devices
  pc_specs
  bookings
  service_records
  tweak_packs

  plans ||--o{ plan_features : includes
  features ||--o{ plan_features : assigned
  customers ||--o{ licenses : owns
  plans ||--o{ licenses : grants
  licenses ||--o{ devices : activates
  customers o|--o{ pc_specs : has
  devices o|--o{ pc_specs : describes
  customers o|--o{ bookings : books
  plans o|--o{ bookings : selects
  pc_specs o|--o{ bookings : attaches
  customers ||--o{ service_records : receives
  bookings o|--o{ service_records : documents
  licenses o|--o{ service_records : relates
  plans o|--o{ service_records : records
  features ||--o{ tweak_packs : requires
```

### Ajustes de Auth remoto

`supabase/config.toml` solo rige el entorno local y no cambia la configuración del proyecto alojado. En el Dashboard del proyecto, en **Authentication → Sign In / Providers**, deshabilitá el registro de nuevos usuarios y dejá deshabilitados los proveedores OAuth. En **Authentication → Multi-Factor Authentication**, habilitá TOTP para enrollment y verification. La política `is_admin()` exige una sesión `aal2`, por lo que la verificación TOTP debe permanecer habilitada.

### Matriz de permisos

| Tabla             | `anon`          | `authenticated`                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `service_role` / Edge Functions                          |
| ----------------- | --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `admins`          | Sin privilegios | `SELECT` solo con `is_admin()`; sin escrituras                                                                                                                                                                                                                                                                                                                                                                                                                        | Privilegios de base de datos; CRUD y `TRUNCATE`          |
| `features`        | Sin privilegios | CRUD sobre todas las columnas solo con `is_admin()`                                                                                                                                                                                                                                                                                                                                                                                                                   | CRUD y `TRUNCATE`                                        |
| `plans`           | Sin privilegios | CRUD sobre todas las columnas solo con `is_admin()`                                                                                                                                                                                                                                                                                                                                                                                                                   | CRUD                                                     |
| `plan_features`   | Sin privilegios | CRUD sobre todas las columnas solo con `is_admin()`                                                                                                                                                                                                                                                                                                                                                                                                                   | CRUD y `TRUNCATE`                                        |
| `audit_log`       | Sin privilegios | `SELECT` solo con `is_admin()`; sin escrituras                                                                                                                                                                                                                                                                                                                                                                                                                        | `SELECT`, `INSERT`; sin `UPDATE`, `DELETE` ni `TRUNCATE` |
| `customers`       | Sin privilegios | CRUD sobre todas las columnas, solo con `is_admin()`                                                                                                                                                                                                                                                                                                                                                                                                                  | CRUD                                                     |
| `licenses`        | Sin privilegios | `SELECT` y `DELETE` de filas solo con `is_admin()`; `UPDATE` solo en `customer_id`, `plan_id`, `status`, `duration_days`, `expires_at`, `max_devices`, `notes`, `revoked_at`, `revoked_reason`; sin `INSERT`                                                                                                                                                                                                                                                          | CRUD                                                     |
| `devices`         | Sin privilegios | `SELECT` y `DELETE` de filas solo con `is_admin()`; `UPDATE` solo en `status`, `device_name`; sin `INSERT`                                                                                                                                                                                                                                                                                                                                                            | CRUD                                                     |
| `pc_specs`        | Sin privilegios | `SELECT`/`DELETE` solo con `is_admin()`; `INSERT` solo con `is_admin()` y `source = 'manual'`, en `customer_id`, `source`, `schema_version`, `specs`, `cpu_model`, `gpu_model`, `ram_gb`, `os_version`; sin `UPDATE`                                                                                                                                                                                                                                                  | `SELECT`, `INSERT`, `DELETE`; sin `UPDATE`               |
| `bookings`        | Sin privilegios | `SELECT`/`INSERT`/`UPDATE`/`DELETE` solo con `is_admin()`; `INSERT` sin `id` ni timestamps y `UPDATE` solo en `customer_id`, `contact_name`, `contact_channel`, `contact_value`, `plan_id`, `scheduled_at`, `ends_at`, `status`, `message`, `admin_notes`, `cancelled_reason`, `pc_specs_id`                                                                                                                                                                          | CRUD                                                     |
| `service_records` | Sin privilegios | CRUD sobre todas las columnas, solo con `is_admin()`                                                                                                                                                                                                                                                                                                                                                                                                                  | CRUD                                                     |
| `tweak_packs`     | Sin privilegios | `SELECT`/`DELETE` solo con `is_admin()`; `INSERT` solo en `draft` y en `code`, `version`, `required_feature`, `manifest`, `manifest_sha256`, `signature`, `signing_key_id`, `min_app_version`, `changelog`, `created_by`, `status`; `UPDATE` solo en `required_feature`, `manifest`, `manifest_sha256`, `signature`, `signing_key_id`, `min_app_version`, `changelog`, `status`, `published_at`, `withdrawn_at`; el trigger agrega las restricciones de inmutabilidad | CRUD, sujeto al trigger de inmutabilidad                 |

`CRUD` significa `SELECT`, `INSERT`, `UPDATE` y `DELETE`. `service_role` omite RLS, pero conserva los privilegios SQL; las funciones Edge deben usarlo solo del lado servidor. `anon` no tiene privilegios en ninguna tabla. Las tablas nuevas revocan permisos de `PUBLIC`, `anon`, `authenticated` y `service_role` antes de otorgar lo mínimo explícito; no se otorga `TRUNCATE`.

En `licenses`, `id`, `key_hash`, `key_hint`, `issued_at`, `activated_at`, `created_by`, `created_at` y `updated_at` no se pueden modificar desde la API con una sesión `authenticated`. El panel no inserta licencias ni dispositivos: la creación de licencias requiere calcular el hash con el pepper exclusivamente servidor, y el alta de dispositivos pertenece al flujo de activación en la Edge Function. La API solo permite los cambios administrativos especificados.

`license_is_valid(text, timestamptz)` solo tiene `EXECUTE` para `service_role`; `anon` y `authenticated` no pueden invocarla. Las tablas nuevas revocan permisos de `PUBLIC`, `anon`, `authenticated` y `service_role` antes de otorgar los mínimos explícitos indicados.

Las migraciones y las Edge Functions son código de servidor confiable; no se distribuye `service_role` a los clientes.

### Activación atómica de licencias (E3.3)

La migración `20261218211511_activate_license_device.sql` agrega únicamente `public.activate_license_device(p_key_hash, p_fingerprint_hash, p_device_name, p_os_version, p_app_version)`, que devuelve `jsonb`. Es `SECURITY INVOKER`, usa `search_path` vacío y valida los dos hashes hexadecimales antes de buscar la licencia. Bloquea la licencia con `FOR UPDATE`, aplica estados y vencimiento, reutiliza o inserta el dispositivo respetando `max_devices`, inicia `activated_at`/`expires_at` solo después de una activación exitosa y agrega auditoría sin key ni huella.

Los resultados son `ok`, `invalid_key`, `revoked`, `suspended`, `expired`, `device_revoked` o `device_limit`. Solo `ok` devuelve el objeto de licencia (id, plan, nombre, features ordenadas y vencimiento) y los datos del dispositivo. `PUBLIC`, `anon` y `authenticated` no tienen `EXECUTE`; únicamente `service_role` puede invocarla. El endpoint de aplicación está documentado en [licensing.md](./licensing.md#endpoint-activate-license).

`supabase/tests/activate-license-fn.sql` cubre 11 grupos de casos dentro de una transacción con `ROLLBACK`, incluyendo la fecha de primera activación, la reutilización de huella, límites, auditoría, hashes inválidos y permisos. Ejecutalo solo después de aplicar la migración.

### Renovación y desactivación de dispositivos (E3.4)

La migración `20261218220757_renew_and_deactivate_license_device.sql` agrega dos RPC atómicas, ambas `LANGUAGE plpgsql`, `SECURITY INVOKER` y `SET search_path = ''`. Validan `p_fingerprint_hash` como 64 caracteres hexadecimales minúsculos y levantan SQLSTATE `22023` si el valor es inválido. Se revoca `EXECUTE` a `PUBLIC`, `anon` y `authenticated`; solo `service_role` puede ejecutarlas.

| Función                                                                                       | Parámetros                                           | Resultados                                                                                                                                                          |
| --------------------------------------------------------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `public.renew_license_device(p_license_id uuid, p_fingerprint_hash text, p_app_version text)` | UUID de licencia, huella hasheada y versión opcional | `invalid_license`, `revoked`, `suspended`, `expired`, `device_not_found`, `device_revoked`; `ok` devuelve licencia, plan/features actuales ordenados y `device_id`. |
| `public.deactivate_license_device(p_license_id uuid, p_fingerprint_hash text)`                | UUID de licencia y huella hasheada                   | `invalid_license`, `too_many_deactivations`; `ok` devuelve `deactivated: false` si no había fila o `true` si la borró.                                              |

La renovación bloquea la licencia y el dispositivo, actualiza `last_seen_at` y `app_version` solo cuando se envía, y no escribe auditoría. La desactivación también bloquea la licencia, permite operar aunque esté vencida, suspendida o revocada, borra la fila del dispositivo y registra `license.deactivate` con solo el `device_id` en metadata. La tercera desactivación exitosa en 30 días se permite; una siguiente dentro de la ventana devuelve `too_many_deactivations` y conserva el dispositivo.

`supabase/tests/renew-deactivate-fn.sql` cubre resultados, actualización de plan/features, auditoría, idempotencia, liberación del cupo, ventana móvil, permisos y huellas inválidas dentro de `BEGIN`/`ROLLBACK`. Al terminar, verificá que no persistan filas con `notes = '__renew_deactivate_test__'`.

## Datos de referencia

El seed inicial crea estos códigos de feature: `monitor.basic`, `pc-profile.export`, `tweaks.office`, `tweaks.gaming`, `tweaks.advanced`, `packs.premium`, `tools.extras` y `before-after.report`.

Los planes iniciales, todos de duración ilimitada, son `free`, `office`, `gaming` y `gaming-plus`. Cada plan incluye las features acumulativas indicadas en el seed. Estos registros son valores iniciales editables desde el panel admin; volver a aplicar el seed no sobrescribe ediciones existentes.

## Prueba de humo RLS

`pnpm db:smoke` usa solo `SUPABASE_URL` y `SUPABASE_PUBLISHABLE_KEY` desde el entorno de la terminal. Acepta claves publishable `sb_publishable_` o la clave pública `anon` legacy; rechaza claves secret/service role. Sin sesión de usuario verifica lecturas y operaciones de escritura sobre las doce tablas, además de las RPC `is_admin`, `license_is_valid`, `activate_license_device`, `renew_license_device` y `deactivate_license_device` (53 casos).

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

### Verificación de constraints de E2.3

`supabase/tests/schema-constraints-e23.sql` ejecuta las comprobaciones de E2.2 y E2.3 dentro de una transacción y termina con `ROLLBACK`. Corrélo contra el proyecto vinculado con la CLI autenticada:

```powershell
supabase db query --linked --file supabase/tests/schema-constraints-e23.sql
```

El comando puede requerir `SUPABASE_DB_PASSWORD` en el entorno de la terminal; ingresala allí si la CLI la solicita, nunca en el chat ni en archivos versionados. El script informa cada caso `PASS` y emite un resumen final tras el `ROLLBACK`. Luego verificá que no haya filas de prueba:

```powershell
supabase db query --linked "select (select count(*) from public.customers where display_name = '__e23_schema_constraints__') as customers, (select count(*) from public.bookings where contact_name = '__e23_schema_constraints__') as bookings, (select count(*) from public.pc_specs s join public.customers c on c.id = s.customer_id where c.display_name = '__e23_schema_constraints__') as pc_specs, (select count(*) from public.service_records s join public.customers c on c.id = s.customer_id where c.display_name = '__e23_schema_constraints__') as service_records, (select count(*) from public.tweak_packs where code like 'e23.%') as tweak_packs, (select count(*) from public.licenses where key_hash = repeat('e', 64)) as licenses, (select count(*) from public.devices d join public.licenses l on l.id = d.license_id where l.key_hash = repeat('e', 64)) as devices;"
```

Todos los conteos deben ser `0`. El script también cubre la regresión `max_devices = 11` de E2.2; no se crean filas de `devices` en esta prueba.
