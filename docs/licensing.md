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

## Estados, planes y features

Estados de licencia: **activa**, **vencida**, **revocada** y **suspendida**.

Los planes iniciales editables en la base son `free` (**Gratuito**), `office` (**Oficina**), `gaming` (**Gaming**) y `gaming-plus` (**Gaming Plus**). En esta etapa todos tienen duración ilimitada; el modo gratuito incluye monitor básico y ficha de PC/exportación.

Las features iniciales son `monitor.basic`, `pc-profile.export`, `tweaks.office`, `tweaks.gaming`, `tweaks.advanced`, `packs.premium`, `tools.extras` y `before-after.report`. Los planes de pago acumulan las funciones del nivel anterior y suman las de su categoría; `gaming-plus` incluye todas. Los planes y las relaciones con features son editables desde el panel admin.
