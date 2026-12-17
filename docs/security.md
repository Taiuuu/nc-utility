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
- RLS se activa en todas las tablas y no se crean políticas permisivas por defecto.
- Turnstile protege los formularios públicos y se aplica rate limit a las operaciones expuestas.
- El envío de especificaciones de PC requiere consentimiento.
- Los tweaks declaran su nivel de riesgo y requieren backup previo y reversión.
- El servidor nunca envía comandos arbitrarios a la app; solo operaciones de una lista blanca local.
- El panel y la landing publican headers de seguridad, incluida una política CSP.
- El escaneo de secretos en CI usa directamente el CLI de Gitleaks (MIT), con versión fijada y checksum SHA-256 verificado; se evita `gitleaks-action` porque exige licencia.

## Seguridad de Tauri

- La app usa una CSP estricta y la capability `core:default` solamente en la ventana `main`.
- Las DevTools están disponibles únicamente en builds de debug.
- Cada plugin nuevo o permiso adicional requiere justificación, revisión de alcance y actualización de la documentación antes de agregarse.
