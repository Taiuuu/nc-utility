# Seguridad

## Capas del panel de administración

1. El registro público está desactivado en Supabase Auth.
2. Existe un único usuario administrador.
3. MFA TOTP es obligatorio y las operaciones requieren AAL2.
4. Cada política RLS valida el acceso con `is_admin()`.
5. Las acciones administrativas quedan registradas en `audit_log`.

Cloudflare Access puede agregarse como protección opcional delante del panel.

## Reglas globales

- Los secretos se guardan solo en el servidor; `service_role` se usa únicamente en Edge Functions.
- Los secretos de licencias se generan fuera del repo y de carpetas sincronizadas, se respaldan en un gestor de contraseñas y en una copia offline cifrada, y se cargan a Supabase desde archivo. Nunca se escriben como valores en argumentos de CLI, en Git o en logs.
- RLS se activa en todas las tablas y no se crean políticas permisivas por defecto.
- Turnstile protege los formularios públicos y se aplica rate limit a las operaciones expuestas.
- El envío de especificaciones de PC requiere consentimiento.
- Los tweaks declaran su nivel de riesgo y requieren backup previo y reversión.
- El servidor nunca envía comandos arbitrarios a la app; solo operaciones de una lista blanca local.
- El panel y la landing publican headers de seguridad, incluida una política CSP.
- El escaneo de secretos en CI usa directamente el CLI de Gitleaks (MIT), con versión fijada y checksum SHA-256 verificado; se evita `gitleaks-action` porque exige licencia.

## Base de datos

- Todas las tablas del esquema `public` tienen RLS; los permisos por defecto para `anon` y `authenticated` se revocan y se otorgan explícitamente solo cuando hacen falta. Esto es necesario porque Supabase expone `public` mediante la API de datos.
- El `EXECUTE` por defecto heredado de `PUBLIC` para funciones se revoca a nivel global de PostgreSQL y también para `anon` y `authenticated` en `public`; las funciones que necesiten ejecución reciben `GRANT` explícito.
- `is_admin()` es `SECURITY DEFINER`, usa `search_path` vacío y solo autoriza al usuario registrado en `admins` cuando el JWT contiene `aal = aal2`. Las políticas administrativas usan esta función.
- `audit_log` es append-only: `authenticated` puede leerlo con AAL2; las Edge Functions pueden insertar con `service_role`; no hay permisos de actualización, borrado ni truncado para los roles de API.
- La clave publishable (o anon legacy) puede estar en clientes y se considera pública. La clave `secret`/`service_role` nunca sale de Edge Functions ni se configura en clientes, `.env.example` o el smoke test.
- `config.toml` controla el entorno local. El registro y MFA del proyecto remoto se configuran en el Dashboard de Supabase.
- En el proyecto remoto, deshabilitá el registro público y los proveedores OAuth; habilitá TOTP para enrollment y verification desde los ajustes de Auth del Dashboard. Mantener verification activa es necesario para obtener sesiones `aal2`.
- `customers` solo admite las cuatro operaciones para `authenticated` con AAL2 (`is_admin()`); sus campos de contacto son mínimos y acotados.
- `licenses` no admite `INSERT` para `authenticated`. El rol puede leer y borrar filas con AAL2, pero solo actualizar `customer_id`, `plan_id`, `status`, `duration_days`, `expires_at`, `max_devices`, `notes`, `revoked_at` y `revoked_reason`. No puede modificar `key_hash`, `key_hint`, identidad, fecha de emisión/activación, creador ni timestamps.
- `devices` no admite `INSERT` para `authenticated`; puede leer/borrar filas con AAL2 y actualizar únicamente `status` y `device_name`. Las Edge Functions hacen las altas desde el servidor.
- `license_is_valid()` solo otorga `EXECUTE` a `service_role`, nunca a `anon` ni `authenticated`. El alta de licencias se reserva a Edge Functions porque generar `key_hash` requiere un pepper secreto del servidor; esto también limita el impacto de una sesión administrativa comprometida.
- `devices` almacena huellas hasheadas y metadatos mínimos, pero no direcciones IP.
- `pc_specs` conserva solo los datos de hardware y sistema necesarios para soporte y optimización; no se guardan IPs. Las specs enviadas desde la app requieren consentimiento explícito y su fecha queda registrada. Son snapshots inmutables; al borrar un cliente, sus snapshots se eliminan en cascada.
- `bookings` guarda los datos mínimos de contacto y el horario solicitado. Los turnos `requested` reservan el horario igual que los confirmados; Turnstile y rate limit del formulario público se implementan en la Edge Function de E15. La disponibilidad se definirá en E13/E15.
- `service_records` conserva el historial necesario del servicio y limita el tamaño de JSON y textos.
- `tweak_packs` almacena contenido declarativo firmado, no comandos. La clave privada Ed25519 de packs es distinta de la clave de firma de tokens y permanece offline en la PC del dueño. La app verifica la firma y `manifest_sha256` con claves públicas embebidas/identificadas por `signing_key_id`. El contenido publicado es inmutable; se corrige publicando una versión nueva y retirando la anterior.

## Criptografía de licencias

- Las utilidades criptográficas de Edge Functions usan únicamente Web Crypto (`crypto.subtle` y `crypto.getRandomValues`). No se agregaron primitivas propias ni librerías criptográficas de terceros.
- Los tests usan pares Ed25519 y peppers efímeros generados en memoria. No contienen claves reales, privadas ni peppers.
- `LICENSE_KEY_PEPPER`, `LICENSE_SIGNING_PRIVATE_KEY` y `LICENSE_SIGNING_KEY_ID` son secretos de Supabase. La clave privada y el pepper no se escriben en el repositorio ni en logs.
- Ante configuración inválida o ausente, las utilidades fallan cerradas y no incluyen valores secretos en los mensajes.
- El generador local escribe secretos solamente en una carpeta externa al repositorio y jamás sobrescribe archivos existentes.
- `LICENSE_PUBLIC_KEYS` contiene únicamente claves públicas SPKI y `LICENSE_CURRENT_KEY_ID`; son material público versionado para validar tokens. Las rotaciones agregan claves públicas sin borrar las anteriores mientras puedan existir tokens válidos.
- Los tokens se verifican por firma Ed25519 antes de confiar en sus claims; algoritmo, `kid`, vencimiento, emisor, audiencia, huella y esquema se validan estrictamente.
- `license-health` permanece pública (`verify_jwt = false`) porque solo informa el estado de configuración, la versión de contratos, el `kid` vigente o una categoría de fallo. Nunca devuelve secretos, tokens de prueba, valores HMAC ni detalles de error; todas las respuestas usan `Cache-Control: no-store`.
- `activate-license` también usa `verify_jwt = false`: es un endpoint público cuyo dato de autenticación es la key de licencia, que se valida localmente y nunca se registra. Las keys tienen 15 símbolos aleatorios Crockford, aproximadamente 75 bits de espacio, más un checksum. El límite de intentos se incorpora en E3.5; hasta entonces se devuelven errores genéricos y no se registran keys, hashes, huellas ni tokens.
- El cliente de servicio de Edge Functions lee las claves actuales `SUPABASE_SECRET_KEYS` (JSON, usa `default`) y conserva compatibilidad con `SUPABASE_SERVICE_ROLE_KEY`; nunca se usa una clave privilegiada fuera de Edge Functions. `SUPABASE_URL` es la URL inyectada por Supabase.
- Una activación exitosa agrega `license.activate` a `audit_log` con el id de licencia, el id de dispositivo, `new_device` y la versión de la app. Las activaciones fallidas no agregan auditoría. Ni la key, ni su HMAC ni la huella se incluyen en la auditoría. Los logs de la Edge Function son estructurados y solo registran evento, resultado y el id de licencia en éxito.
- `renew-license` y `deactivate-license` autentican con el token Ed25519 ligado a la huella; `_shared/license-session.ts` deriva la clave pública desde la privada vigente y mantiene la verificación de firma antes de aplicar la gracia de expiración. Los tokens vencidos pueden usarse para renovar o desactivar hasta 30 días después de `exp`; esta gracia no extiende la licencia ni la validez offline.
- Revocar o suspender una licencia bloquea la próxima renovación online. Un dispositivo desconectado puede conservar acceso a los claims del token hasta 7 días; cuando vuelve a conectarse, la renovación revalida el estado y lo rechaza inmediatamente.
- Un token copiado a otra PC es inútil porque `dev` debe coincidir con la huella enviada. Un token de una PC cuyo dispositivo fue desactivado puede seguir validándose offline hasta 7 días, pero ya no puede renovarse: la base responde `DEVICE_NOT_ACTIVATED`.
- La desactivación borra el dispositivo para liberar el cupo, registra únicamente `device_id` y limita a 3 desactivaciones por licencia cada 30 días. La cuarta falla sin borrar el dispositivo; un administrador puede liberar el cupo borrando el dispositivo desde el panel.
- Las renovaciones no se auditan para evitar una fila por día y un crecimiento innecesario de la base gratuita; solo actualizan `last_seen_at` y, si llega, `app_version`. No se registran tokens, keys, hashes ni huellas en logs, respuestas de error o metadata de auditoría.

## Seguridad de Tauri

- La app usa una CSP estricta y la capability `core:default` solamente en la ventana `main`.
- Las DevTools están disponibles únicamente en builds de debug.
- Cada plugin nuevo o permiso adicional requiere justificación, revisión de alcance y actualización de la documentación antes de agregarse.

### Plugin opener

`tauri-plugin-opener` es el primer plugin de la app y se usa solo para abrir los perfiles sociales habilitados en el navegador predeterminado. `apps/desktop/src-tauri/capabilities/default.json` conserva `core:default` y suma únicamente `opener:allow-open-url`, limitado a estas URLs exactas:

- `https://www.tiktok.com/@nicooptimizaciones`
- `https://www.instagram.com/nicooptimizaciones/`

No se habilitan `open-path`, `reveal-item-in-dir`, `opener:default` ni comodines. Sin el permiso, Tauri bloquea el comando del plugin; la CSP no se modifica. Además, `src/lib/external.ts` vuelve a validar el protocolo HTTPS y que la URL completa esté habilitada en `src/config/links.ts`. YouTube permanece deshabilitado hasta que exista el canal.

Para sumar un destino, agregá su URL HTTPS exacta al scope de `capabilities/default.json`, configurá su estado en `src/config/links.ts`, cubrí la validación y la llamada en tests, y actualizá esta documentación. No amplíes el permiso a dominios completos ni a otros comandos del plugin.
