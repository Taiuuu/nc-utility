# Licenciamiento

## Activación y validación

1. La app calcula una huella de la PC y la hashea.
2. Envía la key y la huella a la Edge Function `activate-license`.
3. La función valida el hash de la key, el estado, el vencimiento y el cupo de dispositivos; luego registra el dispositivo.
4. Devuelve un token Ed25519 con plan, features, vencimiento y huella.
5. La app verifica el token offline con la clave pública embebida y lo guarda cifrado con DPAPI.
6. La app renueva periódicamente el token mediante `validate-license`. Si no puede conectarse, dispone de una gracia offline de 7 días.

La app recibe la key solo para activación; en el servidor se conserva hasheada como `key_hash`. El token firmado permite validar offline sus datos. El licenciamiento del cliente es una barrera de disuasión: por eso, el contenido premium viaja en packs firmados y se descarga solo después de validar la licencia; no se incluye en el instalador.

## Modelo de datos

- `customers` guarda el nombre visible, canal y valor de contacto opcional, y notas administrativas acotadas. Se conserva solo la información mínima necesaria.
- `licenses` referencia un plan y opcionalmente un cliente. Guarda `key_hash` (64 caracteres hexadecimales) y `key_hint` (últimos cuatro caracteres); el texto completo de la key nunca se persiste. La Edge Function calcula el hash con un pepper almacenado en sus secretos (E3).
- `duration_days` copia la duración del plan al emitir la licencia. `NULL` indica duración ilimitada; `expires_at` se fija durante la primera activación cuando corresponde.
- Los estados almacenados son `active`, `suspended` y `revoked`. **Vencida** es un estado derivado: `license_is_valid(status, expires_at)` devuelve verdadero solo para `active` sin vencimiento o con vencimiento futuro. No se persiste un estado `expired`.
- `devices` registra la huella hasheada, estado y metadatos de versión; no guarda direcciones IP. La huella es única por licencia.
- Un trigger bloquea la licencia al cambiar un dispositivo activo y comprueba su `max_devices`, incluidos los intentos de reactivación. Así serializa activaciones simultáneas.

El panel no puede insertar licencias ni dispositivos directamente. La creación de licencias debe pasar por la Edge Function porque allí se calcula el hash con el pepper; los dispositivos se registran en la activación. `authenticated` solo puede actualizar las columnas administrativas autorizadas por RLS y los GRANT por columna.

## Packs premium firmados

Cada pack premium es un manifest declarativo que la app aplica únicamente mediante operaciones locales de una lista blanca; el servidor no envía comandos arbitrarios.

- La firma Ed25519 de packs usa una clave privada distinta de la que firma tokens de licencia. La clave privada de packs se conserva exclusivamente en la PC del dueño, offline; nunca se carga en Supabase ni en una Edge Function.
- Supabase almacena y sirve packs ya firmados. Una Edge Function valida la licencia y la feature requerida antes de entregarlos; la app no consulta las tablas directamente.
- La app contiene la clave pública de verificación, valida la firma Ed25519 y calcula `manifest_sha256` antes de aceptar el contenido.
- `signing_key_id` identifica la clave pública correspondiente y permite rotar claves sin confundir packs firmados por distintas claves.
- Una vez publicado, el contenido y la firma son inmutables: el pack se ejecuta en las PCs de clientes y no puede cambiar en silencio. Para corregirlo, se publica una versión nueva y se retira la anterior (`withdrawn`).
- Las transiciones permitidas son `draft → published → withdrawn`. Un borrador se puede editar o eliminar; los packs publicados o retirados no se pueden borrar.

## Contratos y claves de licencias

### Formato de la key

Las keys visibles usan `NC-XXXX-XXXX-XXXX-XXXX`. El alfabeto de Crockford es `0123456789ABCDEFGHJKMNPQRSTVWXYZ` y excluye I, L, O y U. Los primeros 15 símbolos forman el payload y el último es el checksum. El checksum se calcula como la suma de `(índice del símbolo + 1) * (posición + 1)`, sobre las posiciones de 1 a 15, módulo 32; el resto se mapea al alfabeto.

La normalización pasa a mayúsculas, elimina todo lo que no sea alfanumérico, reemplaza `O` por `0`, e `I`/`L` por `1`, y elimina el prefijo `NC` si queda una cadena de 18 caracteres que comienza con ese prefijo. El valor normalizado tiene exactamente 16 símbolos Crockford. Es este valor el que se usa para hashes y hints.

`key_hint` guarda los últimos 4 símbolos normalizados. La clave completa nunca se almacena en la base.

### Hash y pepper

El servidor calcula `HMAC-SHA256(pepper, key_normalizada)`. El resultado se guarda como `key_hash` hexadecimal minúscula de 64 caracteres. El pepper debe tener al menos 32 bytes aleatorios y vive exclusivamente en los secretos de Supabase. No se debe compartir con clientes ni commitearlo.

### Tokens Ed25519

El token compacto usa `EdDSA` con header `{ "alg": "EdDSA", "typ": "JWT", "kid": "<id de clave>" }`. Los claims son:

- `iss: "nc-utility"` y `aud: "nc-utility-desktop"`.
- `sub` con el UUID de licencia y `jti` con el UUID único del token.
- `iat` y `exp` en epoch; validez de 604800 segundos (7 días).
- `dev` con el hash hexadecimal de 64 caracteres de la huella del dispositivo.
- `plan` con el código del plan y `features` con los códigos de feature.
- `lexp` con el vencimiento de la licencia en epoch o `null`.
- `v: 1`.

Los tokens quedan atados a la PC y no contienen datos personales. La app renueva con el token, no con la key. La renovación se sugiere a partir de las 24 horas y el período sin internet es de 7 días. La app verifica el token con una clave pública embebida derivada de la privada del servidor.

### Códigos de error

| Código                 | HTTP |
| ---------------------- | ---- |
| `INVALID_REQUEST`      | 400  |
| `METHOD_NOT_ALLOWED`   | 405  |
| `PAYLOAD_TOO_LARGE`    | 413  |
| `INVALID_KEY`          | 401  |
| `LICENSE_SUSPENDED`    | 403  |
| `LICENSE_REVOKED`      | 403  |
| `LICENSE_EXPIRED`      | 403  |
| `DEVICE_LIMIT_REACHED` | 409  |
| `DEVICE_REVOKED`       | 403  |
| `TOKEN_INVALID`        | 401  |
| `RATE_LIMITED`         | 429  |
| `UNAUTHORIZED`         | 401  |
| `FORBIDDEN`            | 403  |
| `INTERNAL`             | 500  |

Los mensajes de error son genéricos y en español; no incluyen datos internos ni valores recibidos.

### Respaldo y rotación

Respaldá la clave privada Ed25519 y el pepper en un gestor de contraseñas y en un respaldo seguro. Si se pierde la privada o el pepper, hay que rotar y reemitir las licencias.

Para rotar la firma de tokens, asigná un nuevo `kid`, mantené temporalmente las claves públicas anteriores en la app y cambiá a la nueva clave privada en Supabase. Los tokens antiguos siguen siendo válidos solo hasta que expiren y solo si la app conoce también su clave pública. Nunca publiques la clave privada.

La clave privada usada para firmar packs en E10 es independiente de la clave de tokens: vive offline en la PC del dueño y no se carga en Supabase.

## Estados, planes y features

Estados de licencia: **activa**, **vencida**, **revocada** y **suspendida**.

Los planes iniciales editables en la base son `free` (**Gratuito**), `office` (**Oficina**), `gaming` (**Gaming**) y `gaming-plus` (**Gaming Plus**). En esta etapa todos tienen duración ilimitada; el modo gratuito incluye monitor básico y ficha de PC/exportación.

Las features iniciales son `monitor.basic`, `pc-profile.export`, `tweaks.office`, `tweaks.gaming`, `tweaks.advanced`, `packs.premium`, `tools.extras` y `before-after.report`. Los planes de pago acumulan las funciones del nivel anterior y suman las de su categoría; `gaming-plus` incluye todas. Los planes y las relaciones con features son editables desde el panel admin.
