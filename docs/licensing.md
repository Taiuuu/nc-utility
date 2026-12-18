# Licenciamiento

## Activación y validación

1. La app calcula una huella de la PC y la hashea.
2. Envía la key y la huella a la Edge Function `activate-license`.
3. La función valida el hash de la key, el estado, el vencimiento y el cupo de dispositivos; luego registra el dispositivo.
4. Devuelve un token Ed25519 con plan, features, vencimiento y huella.
5. La app verifica el token offline con la clave pública embebida y lo guarda cifrado con DPAPI.
6. La app renueva periódicamente el token mediante `renew-license`, aproximadamente cada 24 horas. Si no puede conectarse, dispone de hasta 7 días offline.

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

### Clave pública y diagnóstico

`packages/shared/src/licensing/public-keys.ts` versiona el registro `keyId → clave pública SPKI Ed25519` y el `keyId` vigente. La clave pública es material público; la privada nunca se incorpora al repo.

`GET /functions/v1/license-health` comprueba la configuración de Supabase, firma y verifica un token sintético efímero, compara la pública derivada con el registro del repo y ejecuta un HMAC de prueba. Responde `200` con `ok`, versión de contratos y `kid`, o `503` con una categoría genérica. No devuelve secretos, tokens ni mensajes internos. La función es pública (`verify_jwt = false`) porque solo expone el resultado acotado del diagnóstico y no permite firmar datos arbitrarios.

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
| `DEVICE_NOT_ACTIVATED` | 403  |
| `TOKEN_INVALID`        | 401  |
| `TOKEN_EXPIRED`        | 401  |
| `RATE_LIMITED`         | 429  |
| `UNAUTHORIZED`         | 401  |
| `FORBIDDEN`            | 403  |
| `INTERNAL`             | 500  |

Los mensajes de error son genéricos y en español; no incluyen datos internos ni valores recibidos.

### Endpoint `activate-license`

`POST /functions/v1/activate-license` es público (`verify_jwt = false`): la key es la credencial de activación. La función valida el formato y checksum antes de consultar la base, calcula el HMAC con el pepper del servidor y delega la operación atómica en `public.activate_license_device`.

El cuerpo JSON es estricto; no admite campos desconocidos:

```json
{
  "licenseKey": "NC-XXXX-XXXX-XXXX-XXXX",
  "fingerprintHash": "64 caracteres hexadecimales minúsculos",
  "deviceName": "PC opcional",
  "osVersion": "versión opcional",
  "appVersion": "versión opcional"
}
```

`licenseKey` admite hasta 64 caracteres; `fingerprintHash` debe ser exactamente 64 hexadecimales minúsculos. Los metadatos son opcionales: `deviceName` y `osVersion` admiten hasta 120 caracteres; `appVersion`, hasta 40. Se recortan, se eliminan caracteres de control y un valor vacío se convierte en `null`. El cuerpo completo está limitado a 4 KiB y requiere `Content-Type: application/json`.

Una respuesta `200` cumple este contrato:

```json
{
  "token": "<JWT EdDSA>",
  "expiresAt": "2026-12-25T18:00:00.000Z",
  "renewAfter": "2026-12-19T18:00:00.000Z",
  "plan": { "code": "gaming", "name": "Gaming" },
  "features": ["monitor.basic", "tweaks.gaming"],
  "licenseExpiresAt": null
}
```

`licenseExpiresAt` es el vencimiento de la licencia o `null`. El vencimiento efectivo del token es `min(iat + 7 días, licenseExpiresAt)` cuando la licencia tiene fecha de vencimiento; `expiresAt` representa ese límite y `renewAfter` no puede superarlo. El JWT incluye `sub` (licencia), `jti` nuevo, `iat`, `exp`, `dev` (huella hasheada), plan, features ordenadas, `lexp` y versión de contrato.

| Resultado interno                      | Código HTTP / error        |
| -------------------------------------- | -------------------------- |
| Key inexistente                        | `401 INVALID_KEY`          |
| Key con checksum o formato inválido    | `401 INVALID_KEY`          |
| Licencia revocada                      | `403 LICENSE_REVOKED`      |
| Licencia suspendida                    | `403 LICENSE_SUSPENDED`    |
| Licencia vencida                       | `403 LICENSE_EXPIRED`      |
| Dispositivo revocado                   | `403 DEVICE_REVOKED`       |
| Cupo de dispositivos agotado           | `409 DEVICE_LIMIT_REACHED` |
| Entrada inválida                       | `400 INVALID_REQUEST`      |
| Método distinto de POST                | `405 METHOD_NOT_ALLOWED`   |
| Cuerpo mayor a 4 KiB                   | `413 PAYLOAD_TOO_LARGE`    |
| Error interno o respuesta RPC inválida | `500 INTERNAL`             |

Los errores no contienen datos de licencia, keys, hashes, huellas, tokens ni detalles internos.

#### Flujo y política de dispositivos

```mermaid
flowchart TD
  A[POST: validar JSON, key y huella] --> B[HMAC de la key normalizada]
  B --> C[RPC: bloquear la licencia y validar estado/vencimiento]
  C --> D{Dispositivo con la misma huella}
  D -->|Activo| E[Actualizar last_seen y metadatos presentes]
  D -->|Revocado| X[DEVICE_REVOKED]
  D -->|No existe| F{Hay cupo}
  F -->|No| Y[DEVICE_LIMIT_REACHED]
  F -->|Sí| G[Crear dispositivo]
  E --> H[Iniciar duración solo en primera activación exitosa]
  G --> H
  H --> I[Auditar y devolver licencia/features]
  I --> J[Firmar JWT con exp acotado al vencimiento]
```

La función SQL bloquea la fila de licencia para serializar altas concurrentes. La duración empieza después de resolver el dispositivo con éxito: fija `activated_at` una sola vez y calcula `expires_at` solo si hay `duration_days` y todavía no existe vencimiento. Si una activación falla por cupo, no se crea dispositivo, no se inicia el reloj y no se genera auditoría. Una reinstalación con la misma huella activa reutiliza el dispositivo y no consume cupo adicional; una huella revocada nunca se reactiva. `max_devices` cuenta solo dispositivos activos y el trigger de la tabla sigue siendo una protección adicional.

### Ciclo de vida y renovación del token (E3.4)

| Momento                               | Comportamiento                                                                                                                                                                                                                              |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Activación                            | `activate-license` valida la key y emite un token Ed25519 ligado a la huella. `exp` no supera 7 días ni el vencimiento de la licencia.                                                                                                      |
| Renovación, aproximadamente cada 24 h | `renew-license` verifica firma y claims, revalida licencia y dispositivo en la base y emite un token con `jti` nuevo, plan/features actuales y `exp = min(ahora + 7 días, vencimiento de licencia)`.                                        |
| Token vencido                         | Se puede renovar hasta 30 días después de `exp`, pero solo si la licencia sigue vigente y el dispositivo continúa activo. La gracia permite renovar; no extiende la licencia ni la validez offline del token.                               |
| Más de 30 días desde `exp`            | El servidor responde `401 TOKEN_EXPIRED`; la app debe pedir que se vuelva a ingresar la key para activar otra vez. Si la licencia también venció, fue revocada o está suspendida, primero hace falta resolver esa condición administrativa. |

| Acción                                  | Cuerpo JSON estricto                                                            | Respuesta exitosa                                                                                               |
| --------------------------------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `POST /functions/v1/renew-license`      | `{ "token": "<JWT>", "fingerprintHash": "<64 hex>", "appVersion": "opcional" }` | El mismo contrato `LicenseGrantResponseSchema` de la activación: token nuevo, fechas, plan y features vigentes. |
| `POST /functions/v1/deactivate-license` | `{ "token": "<JWT>", "fingerprintHash": "<64 hex>" }`                           | `{ "deactivated": true }`; si ya no existía el dispositivo, `{ "deactivated": false }`.                         |

Ambos endpoints son públicos con `verify_jwt = false`: el token firmado es la autenticación. Aceptan solo `POST`, `Content-Type: application/json`, JSON estricto y cuerpos de hasta 4 KiB. No devuelven detalles internos ni registran token, key, huella o hashes.

| Error                                                       | HTTP | Renovación                                                                         | Desactivación                                       |
| ----------------------------------------------------------- | ---- | ---------------------------------------------------------------------------------- | --------------------------------------------------- |
| `INVALID_REQUEST`                                           | 400  | Cuerpo o campos inválidos                                                          | Cuerpo o campos inválidos                           |
| `METHOD_NOT_ALLOWED`                                        | 405  | Método distinto de POST                                                            | Método distinto de POST                             |
| `PAYLOAD_TOO_LARGE`                                         | 413  | Cuerpo mayor a 4 KiB                                                               | Cuerpo mayor a 4 KiB                                |
| `TOKEN_INVALID`                                             | 401  | Firma, formato, claims, emisor, audiencia o huella inválidos; licencia inexistente | Igual; licencia inexistente                         |
| `TOKEN_EXPIRED`                                             | 401  | Superó la gracia de 30 días                                                        | Superó la gracia de 30 días                         |
| `LICENSE_REVOKED` / `LICENSE_SUSPENDED` / `LICENSE_EXPIRED` | 403  | La base rechaza la licencia                                                        | No bloquea la baja del dispositivo                  |
| `DEVICE_NOT_ACTIVATED`                                      | 403  | No existe ese dispositivo activo                                                   | No aplica                                           |
| `DEVICE_REVOKED`                                            | 403  | El dispositivo fue revocado                                                        | No aplica                                           |
| `RATE_LIMITED`                                              | 429  | No aplica                                                                          | Se alcanzaron 3 desactivaciones exitosas en 30 días |
| `INTERNAL`                                                  | 500  | Error interno o respuesta RPC inválida                                             | Error interno o respuesta RPC inválida              |

La revocación o suspensión se hacen efectivas en la próxima renovación online. Como los tokens duran hasta 7 días, una PC desconectada puede seguir usando los claims firmados hasta que venza ese token; al volver a conectarse, el rechazo es inmediato. La renovación actualiza `last_seen_at` y, si llega, `app_version`, pero no agrega auditoría: evita una fila diaria por cliente y el crecimiento innecesario de la base gratuita.

Desactivar borra la fila de `devices` y libera el cupo para una activación posterior con la key. Se permiten como máximo 3 desactivaciones por licencia en cualquier ventana móvil de 30 días. La cuarta devuelve `429 RATE_LIMITED` sin borrar el dispositivo. Para liberar un cupo administrativamente, el dueño puede borrar el dispositivo desde el panel; la desactivación también funciona para licencias vencidas, suspendidas o revocadas.

### Prueba manual de punta a punta (sección 7.3)

Hacé esta prueba después de desplegar la función. No pegues ni compartas la key completa ni el token. El comando de creación muestra la key una sola vez por `stderr`; guardala fuera del historial y del repositorio. Requiere `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, la CLI vinculada y una carpeta externa al repositorio que contenga `license-key-pepper.hex`.

#### 1. Crear una licencia de prueba

En PowerShell, cambiá la ruta por tu carpeta real de secretos. El permiso de Deno se limita a lectura de esa carpeta; el script no tiene permisos de red ni escritura. `--silent` evita que la salida de pnpm contamine el archivo SQL temporal:

```powershell
$secretsDir = Join-Path $env:USERPROFILE 'NC-Secrets\licensing'
$sqlFile = Join-Path $env:TEMP ("nc-utility-e2e-" + [guid]::NewGuid().ToString('N') + '.sql')
try {
  pnpm --silent dev:create-license -- --secrets-dir "$secretsDir" --plan gaming --days 7 --max-devices 1 --note e2e-test 1> $sqlFile
  if ($LASTEXITCODE -ne 0) { throw 'No se pudo generar el SQL de prueba.' }
  supabase db query --linked --file $sqlFile
  if ($LASTEXITCODE -ne 0) { throw 'No se pudo insertar la licencia de prueba.' }
}
finally {
  Remove-Item -LiteralPath $sqlFile -ErrorAction SilentlyContinue
}
```

Revisá que Supabase devuelva un `id` y un `key_hint`. Copiá la key que se mostró por `stderr` únicamente al portapapeles seguro de la prueba; el archivo temporal contiene solo el SQL con el hash y se borra al terminar. Si la CLI solicita la contraseña de la base, ingresala en la terminal; nunca la pegues en el chat.

#### 2. Activar y decodificar solo los claims

El siguiente bloque pide la key como entrada segura, genera una huella ficticia aleatoria y muestra el estado HTTP y los claims decodificados, nunca el JWT completo:

```powershell
$secureKey = Read-Host 'Pegá la key de prueba' -AsSecureString
$keyPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureKey)
try {
  $licenseKey = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($keyPointer)
}
finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($keyPointer)
}
$rng = [Security.Cryptography.RandomNumberGenerator]::Create()
$fingerprintBytes = New-Object byte[] 32
$rng.GetBytes($fingerprintBytes)
$fingerprint = -join ($fingerprintBytes | ForEach-Object { $_.ToString('x2') })
$requestBody = @{ licenseKey = $licenseKey; fingerprintHash = $fingerprint; appVersion = 'e2e-test' } | ConvertTo-Json -Compress
$grant = Invoke-RestMethod -Method Post -Uri "$env:SUPABASE_URL/functions/v1/activate-license" -Headers @{ apikey = $env:SUPABASE_PUBLISHABLE_KEY } -ContentType 'application/json' -Body $requestBody
$parts = $grant.token.Split('.')
$payload = $parts[1].Replace('-', '+').Replace('_', '/')
switch ($payload.Length % 4) { 2 { $payload += '==' } 3 { $payload += '=' } }
$claims = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($payload)) | ConvertFrom-Json
Write-Output 'HTTP 200'
$claims | ConvertTo-Json
```

Comprobá `sub`, `plan`, `features`, `dev`, `iat`, `exp` y `lexp`: `dev` debe coincidir con la huella ficticia y, para esta licencia de siete días, `exp` no puede exceder `lexp`. El token se decodifica para inspección, pero no se verifica su firma en este bloque.

Definí esta ayuda para las llamadas posteriores: solo muestra el estado HTTP y el código, nunca el cuerpo exitoso ni el token:

```powershell
function Test-LicenseActivation {
  param([string]$Key, [string]$DeviceFingerprint)
  $json = @{ licenseKey = $Key; fingerprintHash = $DeviceFingerprint; appVersion = 'e2e-test' } | ConvertTo-Json -Compress
  try {
    $null = Invoke-RestMethod -Method Post -Uri "$env:SUPABASE_URL/functions/v1/activate-license" -Headers @{ apikey = $env:SUPABASE_PUBLISHABLE_KEY } -ContentType 'application/json' -Body $json
    [pscustomobject]@{ HttpStatus = 200; Code = 'OK' }
  }
  catch {
    $status = if ($_.Exception.Response) { [int]$_.Exception.Response.StatusCode } else { 0 }
    $code = 'UNKNOWN'
    try { $code = ($_.ErrorDetails.Message | ConvertFrom-Json).error.code } catch {}
    [pscustomobject]@{ HttpStatus = $status; Code = $code }
  }
}
```

#### 3. Reinstalación con la misma huella y cupo

Repetí la solicitud con el mismo `$licenseKey` y `$fingerprint` del paso anterior; el resultado esperado es HTTP `200`:

```powershell
Test-LicenseActivation -Key $licenseKey -DeviceFingerprint $fingerprint
```

Consultá que siga habiendo un único dispositivo activo para la licencia:

```powershell
supabase db query --linked "select count(*) as active_devices from public.devices d join public.licenses l on l.id = d.license_id where l.notes = 'dev:e2e-test' and d.status = 'active';"
```

El conteo esperado es `1`.

#### 4. Segunda huella y keys inválidas

Generá otra huella aleatoria, actualizá `$fingerprint2` y probá el cupo. Se espera HTTP `409 DEVICE_LIMIT_REACHED`:

```powershell
$fingerprintBytes2 = New-Object byte[] 32
$rng.GetBytes($fingerprintBytes2)
$fingerprint2 = -join ($fingerprintBytes2 | ForEach-Object { $_.ToString('x2') })
Test-LicenseActivation -Key $licenseKey -DeviceFingerprint $fingerprint2
```

Probá luego una key inventada con checksum válido y una mal escrita; ambas deben responder `401 INVALID_KEY`. Esta key de formato válido sirve para la primera llamada:

```powershell
$validUnknownKey = 'NC-0123-4567-89AB-CDE0'
Test-LicenseActivation -Key $validUnknownKey -DeviceFingerprint $fingerprint
Test-LicenseActivation -Key 'NC-0123-4567-89AB-CDE1' -DeviceFingerprint $fingerprint
```

Para la key mal escrita, cambiá el último carácter (checksum) de esa cadena. No se debe crear otro registro ni aparecer una key o huella en logs.

#### 5. Revocación y limpieza

Revocá la licencia de prueba y volvé a enviar la key original con la primera huella; se espera HTTP `403 LICENSE_REVOKED`:

```powershell
supabase db query --linked "update public.licenses set status = 'revoked', revoked_at = now() where notes = 'dev:e2e-test';"
Test-LicenseActivation -Key $licenseKey -DeviceFingerprint $fingerprint
```

Después de verificar el rechazo, eliminá la licencia de prueba. Los dispositivos se borran en cascada; las filas append-only de auditoría permanecen:

```powershell
supabase db query --linked "delete from public.licenses where notes = 'dev:e2e-test';"
$licenseKey = $null
$requestBody = $null
$grant = $null
$claims = $null
$secureKey = $null
```

En cada paso revisá el HTTP y el código de error, sin imprimir JWT ni key. Si el primer paso falla, verificá el despliegue, las variables públicas de la terminal y los nombres de secretos de Edge Functions; ante un `500`, revisá logs estructurados de la función sin copiar valores. Si difieren el vencimiento, el cupo, la reutilización o la revocación, frená la prueba y reportá el paso y el resultado sin incluir key, token, hashes ni huellas.

### Generación inicial, carga y respaldo

La clave privada Ed25519, el pepper y el `keyId` se generan una sola vez por proyecto, fuera del repo y de carpetas sincronizadas. Desde la raíz del repo, indicá una carpeta local protegida y no sincronizada:

```powershell
$secretDir = Join-Path $env:USERPROFILE 'NC-Secrets\licensing-AAAA-MM'
New-Item -ItemType Directory -Path $secretDir -Force | Out-Null
pnpm licensing:keygen "$secretDir"
```

El generador crea `license-signing-private-key.b64`, `license-key-pepper.hex` y `license-signing-key-id.txt`; no sobrescribe archivos. Solo imprime el `keyId` y la clave pública SPKI en base64. Copiá únicamente esos datos públicos al repo. Nunca abras, pegues ni envíes el contenido de los archivos privados.

Antes de cargar los secretos, respaldá los tres archivos en dos lugares independientes: una nota segura o adjuntos de un gestor de contraseñas y una copia offline cifrada (por ejemplo, un archivo 7-Zip con AES-256 en un pendrive). Verificá que ambos respaldos se puedan recuperar. Conservá la carpeta original hasta verificar los respaldos; nunca la agregues a Git.

Para cargarlos, la CLI acepta `--env-file`. Este bloque crea temporalmente un archivo fuera del repo y lo elimina al terminar; no pongas valores secretos en argumentos ni los pegues en la terminal:

```powershell
$uploadEnv = Join-Path $secretDir 'supabase-upload.env'
& {
  $ErrorActionPreference = 'Stop'
  try {
    @(
      "LICENSE_SIGNING_PRIVATE_KEY=$((Get-Content -LiteralPath (Join-Path $secretDir 'license-signing-private-key.b64') -Raw).Trim())"
      "LICENSE_KEY_PEPPER=$((Get-Content -LiteralPath (Join-Path $secretDir 'license-key-pepper.hex') -Raw).Trim())"
      "LICENSE_SIGNING_KEY_ID=$((Get-Content -LiteralPath (Join-Path $secretDir 'license-signing-key-id.txt') -Raw).Trim())"
    ) | Set-Content -LiteralPath $uploadEnv -Encoding ascii
    supabase secrets set --env-file "$uploadEnv"
    if ($LASTEXITCODE -ne 0) { throw 'La carga de secretos falló.' }
  }
  finally {
    if (Test-Path -LiteralPath $uploadEnv) {
      Remove-Item -LiteralPath $uploadEnv -ErrorAction Stop
    }
  }
}
```

Verificá la carga con `supabase secrets list`, comprobando solo los nombres de las tres variables; no compartas la salida. Si una carga falla, corregí la sesión/proyecto antes de continuar.

### Rotación y pérdida o filtración

Para rotar la firma, generá una nueva clave privada y un nuevo `keyId`, agregá la nueva pública a `LICENSE_PUBLIC_KEYS` y mantené las públicas anteriores mientras puedan existir tokens válidos. Actualizá juntos `LICENSE_SIGNING_PRIVATE_KEY` y `LICENSE_SIGNING_KEY_ID` en Supabase. La app debe incluir las públicas necesarias para verificar tokens emitidos durante la transición. La rotación de firma por sí sola no requiere cambiar el pepper; si ya hay licencias emitidas, conservá el pepper existente.

Si se pierde el pepper, primero intentá restaurarlo desde un respaldo verificado. Sin el pepper original, los `key_hash` existentes no se pueden validar y hay que reemitir las keys. Si el pepper se filtra, rotalo y planificá la reemisión de las keys existentes.

Si se pierde la clave privada, restaurala desde un respaldo verificado o generá otra, incorporá su pública y publicá una versión nueva de la app. Si se filtra, tratala como comprometida: detené su uso, rotá la firma y publicá una versión nueva con la clave pública confiable. Los tokens firmados por una clave filtrada no deben seguir considerándose confiables. No reutilices el mismo `keyId` para una clave distinta si ya se emitieron tokens con la anterior.

La carga de secretos y el diagnóstico no crean licencias para clientes. La creación administrativa corresponde al panel de administración (E3.5 y E6).

La clave privada usada para firmar packs en E10 es independiente de la clave de tokens: vive offline en la PC del dueño y no se carga en Supabase.

## Estados, planes y features

Estados de licencia: **activa**, **vencida**, **revocada** y **suspendida**.

Los planes iniciales editables en la base son `free` (**Gratuito**), `office` (**Oficina**), `gaming` (**Gaming**) y `gaming-plus` (**Gaming Plus**). En esta etapa todos tienen duración ilimitada; el modo gratuito incluye monitor básico y ficha de PC/exportación.

Las features iniciales son `monitor.basic`, `pc-profile.export`, `tweaks.office`, `tweaks.gaming`, `tweaks.advanced`, `packs.premium`, `tools.extras` y `before-after.report`. Los planes de pago acumulan las funciones del nivel anterior y suman las de su categoría; `gaming-plus` incluye todas. Los planes y las relaciones con features son editables desde el panel admin.

### Prueba E2E de renovación y desactivación

Después de aplicar la migración y desplegar `renew-license` y `deactivate-license`, creá una licencia temporal con `pnpm dev:create-license -- --secrets-dir <carpeta-externa> --plan gaming --days 7 --max-devices 1 --note e2e-test`, siguiendo el procedimiento seguro de la sección anterior. El script aplica `dev:` a la nota (`dev:e2e-test`). No ejecutes el generador con secretos reales en una sesión automatizada ni guardes la key en el repositorio.

En una terminal PowerShell, cargá `SUPABASE_URL` y `SUPABASE_PUBLISHABLE_KEY` y pedí la key sin escribirla en el historial:

```powershell
$secureKey = Read-Host 'Key de la licencia temporal' -AsSecureString
$keyPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureKey)
try {
  $env:NC_TEST_LICENSE_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($keyPointer)
}
finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($keyPointer)
}
pnpm dev:e2e-licensing
$env:NC_TEST_LICENSE_KEY = $null
```

El script usa solo `fetch` y `readline` de Node, no escribe archivos ni ejecuta solicitudes fuera de Supabase. Verifica activación, renovación, firma y huella, cupo, desactivación idempotente, liberación del dispositivo, límite de desactivaciones y revocación. Imprime resultados HTTP/códigos y claims no sensibles; nunca muestra la key, tokens completos ni huellas. Se detiene en el primer fallo.

En la pausa interactiva, ejecutá la sentencia de revocación que imprime el script desde otra terminal vinculada y confirmá con Enter. Luego el script comprueba `LICENSE_REVOKED` e imprime la sentencia de limpieza. Ejecutala manualmente:

```powershell
supabase db query --linked "delete from public.licenses where notes like 'dev:e2e%';"
```

El E2E no debe ejecutarse contra licencias reales. Si se interrumpe antes de la limpieza, eliminá manualmente únicamente la licencia de prueba `dev:e2e%` una vez terminado el diagnóstico.
