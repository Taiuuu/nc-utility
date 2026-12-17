# Licenciamiento

## Activación y validación

1. La app calcula una huella de la PC y la hashea.
2. Envía la key y la huella a la Edge Function `activate-license`.
3. La función valida el hash de la key, el estado, el vencimiento y el cupo de dispositivos; luego registra el dispositivo.
4. Devuelve un token Ed25519 con plan, features, vencimiento y huella.
5. La app verifica el token offline con la clave pública embebida y lo guarda cifrado con DPAPI.
6. La app renueva periódicamente el token mediante `validate-license`. Si no puede conectarse, dispone de una gracia offline de 7 días.

La app recibe la key solo para activación; en el servidor se conserva hasheada como `key_hash`. El token firmado permite validar offline sus datos. El licenciamiento del cliente es una barrera de disuasión: por eso, el contenido premium viaja en packs firmados y se descarga solo después de validar la licencia; no se incluye en el instalador.

## Estados y planes

Estados de licencia: **activa**, **vencida**, **revocada** y **suspendida**.

Los planes iniciales editables son **Oficina**, **Gaming** y **Gaming Plus**. También habrá un modo gratuito limitado a monitor y ficha de PC.
