# Arquitectura

## Piezas del sistema

```text
┌─────────────────────┐
│ App de escritorio   │──┐
│ Tauri 2 · Rust · TS │  │
└─────────────────────┘  │
                         │
┌─────────────────────┐  │    ┌────────────────────────┐
│ Panel de admin      │──┼───▶│ Supabase               │
│ React · Vite · TS   │  │    │ Postgres · Auth · MFA  │
└─────────────────────┘  │    │ Edge Functions · RLS  │
                         │    └────────────────────────┘
┌─────────────────────┐  │
│ Landing pública     │──┘
│ Astro               │
└─────────────────────┘
```

- **App de escritorio:** monitor, tweaks reversibles, ficha de PC y herramientas. Las funciones dependen del plan.
- **Panel de administración:** gestión exclusiva del dueño de licencias, clientes, turnos e historial de servicio, con MFA.
- **Landing:** información pública, formulario de turnos y descargas.
- **Backend:** Supabase ofrece Postgres, Auth con MFA y Edge Functions; RLS protege los datos.

El panel y la app se comunicarán con el backend. La app no leerá tablas directamente: usará Edge Functions. Cloudflare Pages alojará la web pública y GitHub Releases distribuirá la app.

## Stack y monorepo

El escritorio usa Tauri 2, Rust, React, TypeScript y Vite; el panel usa React, Vite y TypeScript; la landing usa Astro. El backend usa Supabase (Postgres, Auth + MFA, Edge Functions en TypeScript y RLS). El monorepo usa pnpm workspaces y comparte paquetes desde `packages/`.

```text
apps/desktop/   App de escritorio (Tauri 2, React, TypeScript y Vite)
apps/admin/     Panel de administración (vacío en E0)
apps/landing/   Landing pública (vacía en E0)
packages/shared Tipos, esquemas y constantes compartidas (solo scaffold en E0)
packages/ui     Design system de presentación compartido
supabase/       Configuración y migraciones futuras (vacía en E0)
docs/           Documentación del proyecto
```

## App de escritorio

La app de escritorio vive en `apps/desktop` como paquete `@nc/desktop`. El flujo de datos para operaciones locales es `React -> src/lib/tauri.ts -> validación AppInfoSchema (Zod) -> comando Rust`. El frontend no llama a `invoke` fuera del wrapper de Tauri y Rust expone comandos registrados mediante `tauri::generate_handler!`.

### Shell y navegación

El shell (`src/features/shell/`) compone el `AppBackground`, una barra lateral fija y un área principal con scroll propio. `src/config/navigation.ts` define las seis secciones; `src/app/router.tsx` las registra en un `createMemoryRouter`, con Inicio disponible y el resto como páginas de próxima implementación. La galería de desarrollo sigue condicionada por `VITE_SHOW_GALLERY` y no se incluye en el build de producción.

### Enlaces externos

La UI solicita abrir URLs únicamente mediante `src/lib/external.ts` (`openExternal`). El wrapper valida HTTPS y compara la URL completa con los enlaces habilitados en `src/config/links.ts` antes de llamar a `openUrl` de `tauri-plugin-opener`. El plugin y el permiso con scope exacto se registran en la app Tauri; no se habilita acceso a archivos.

## Paquete de UI

`packages/ui` se publica como `@nc/ui` y contiene exclusivamente presentación: tokens CSS custom properties, estilos globales, CSS Modules y componentes reutilizables sin lógica de negocio ni llamadas a Tauri o Supabase. Se consume desde `src/` mediante los exports del paquete, sin paso de build.

`apps/desktop` consume esos componentes y estilos globales. La UI debe respetar foco de teclado, movimiento reducido y transparencia reducida. No sumar navegación, pantallas propias del producto, acceso al sistema ni acceso a datos al paquete compartido.

## Contratos y Edge Functions

`@nc/shared/licensing` contiene constantes, códigos de error, esquemas Zod, helpers puros de keys y claims y el registro público Ed25519 para verificar tokens. Es compartido por aplicaciones TypeScript y Edge Functions, sin APIs de Node ni de Deno y sin dependencias criptográficas externas.

Los archivos de `packages/shared/src/licensing/` usan imports relativos con extensión `.ts` explícita. El paquete habilita `allowImportingTsExtensions`; el monorepo mantiene `noEmit` porque el código fuente se consume directamente.

La estructura de servidor es:

```text
supabase/functions/
├─ _shared/
│  ├─ base64url.ts
│  ├─ env.ts
│  ├─ health.ts
│  ├─ license-key.ts
│  ├─ license-session.ts
│  ├─ supabase.ts
│  ├─ token.ts
│  └─ http.ts
├─ license-health/
│  ├─ index.ts
│  └─ deno.json
├─ activate-license/
│  ├─ index.ts
│  ├─ handler.ts
│  ├─ handler.test.ts
│  └─ deno.json
├─ renew-license/
│  ├─ index.ts
│  ├─ handler.ts
│  ├─ handler.test.ts
│  └─ deno.json
└─ deactivate-license/
   ├─ index.ts
   ├─ handler.ts
   ├─ handler.test.ts
   └─ deno.json
```

Las funciones usan Web Crypto estándar. `_shared` puede resolver `@nc/shared/licensing` mediante imports relativos al paquete y Zod mediante `npm:zod@4.6.7`, fijado a la misma versión que `@nc/shared`.

`license-health` comprueba la carga de secretos, la firma y verificación de un token efímero, la correspondencia con la clave pública versionada y un HMAC de prueba. `activate-license` inyecta la configuración, RPC, reloj y generador de UUID; valida el cuerpo, calcula el HMAC, llama a la función SQL transaccional y firma el grant. `_shared/supabase.ts` crea el cliente de servicio con la clave secreta actual o la variable heredada, solo en funciones Edge.

`_shared/license-session.ts` concentra la verificación de tokens de dispositivo de los dos endpoints: deriva la clave pública vigente desde la privada de configuración, verifica firma/claims/huella y aplica la gracia de renovación de 30 días. `renew-license` vuelve a consultar la licencia/dispositivo mediante `renew_license_device` y firma un grant nuevo con el plan y features actuales; `deactivate-license` llama a `deactivate_license_device` y responde el resultado idempotente. Sus handlers inyectan RPC, reloj y entorno; los índices solo conectan dependencias y sirven la función.

La lógica transaccional y la auditoría viven en SQL: activación usa `public.activate_license_device`, renovación no audita y desactivación borra el dispositivo y registra solo su UUID. Ningún handler accede a tablas directamente. `scripts/dev/create-license.ts` es una utilidad temporal de desarrollo: lee el pepper desde una carpeta externa explícita y emite SQL por stdout, sin red ni escritura; la key se muestra una sola vez por stderr. `scripts/dev/e2e-licensing.mjs` usa `fetch`/`readline` nativos para una prueba manual contra Supabase, sin escribir archivos ni imprimir credenciales. La creación administrativa se reemplaza por el panel admin en E3.5/E6.
