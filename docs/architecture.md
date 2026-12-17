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
apps/desktop/   App de escritorio (vacía en E0)
apps/admin/     Panel de administración (vacío en E0)
apps/landing/   Landing pública (vacía en E0)
packages/shared Tipos, esquemas y constantes compartidas (solo scaffold en E0)
packages/ui     Design system compartido (solo scaffold en E0)
supabase/       Configuración y migraciones futuras (vacía en E0)
docs/           Documentación del proyecto
```

## App de escritorio

La app de escritorio vive en `apps/desktop` como paquete `@nc/desktop`. El flujo de datos para operaciones locales es `React -> src/lib/tauri.ts -> validación AppInfoSchema (Zod) -> comando Rust`. El frontend no llama a `invoke` fuera del wrapper de Tauri y Rust expone comandos registrados mediante `tauri::generate_handler!`.
