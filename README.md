# NC Utility

Software de optimización de PC Windows para Nico Opti. El proyecto contempla una app de escritorio, un panel privado de administración, una landing pública y un backend Supabase.

**Estado:** E3.4 completada; activación, renovación y desactivación de licencias listas para la prueba manual E2E. E3.5 sigue pendiente.

## Requisitos

- Node.js 20 o superior (LTS recomendado).
- Deno 2.x para verificar y probar Edge Functions.
- pnpm 12.29.0, fijado en `packageManager`.
- Git.
- Rust stable con target `x86_64-pc-windows-msvc`.
- Microsoft C++ Build Tools con "Desarrollo para el escritorio con C++" y Windows SDK.
- Microsoft Edge WebView2 Runtime.

## Comandos

```powershell
pnpm install
pnpm lint
pnpm typecheck
pnpm test
pnpm format:check
pnpm dev:e2e-licensing
```

## Edge Functions

```powershell
deno check supabase/functions/_shared/*.ts supabase/functions/license-health/*.ts
deno test supabase/functions
```

El generador de secretos solo acepta una carpeta externa al repositorio y no se debe ejecutar con una carpeta real durante el desarrollo:

```powershell
node scripts/gen-licensing-secrets.mjs --test
```

Para crear una licencia temporal de desarrollo, usá una carpeta de secretos externa al repo. El comando pide permiso de lectura solo para esa carpeta, no tiene permisos de red ni escritura, muestra la key una sola vez por stderr y escribe únicamente SQL por stdout:

```powershell
pnpm dev:create-license -- --secrets-dir "$env:USERPROFILE\NC-Secrets\licensing" --plan gaming --days 7 --max-devices 1 --note e2e-test
```

No ejecutes este comando contra secretos reales fuera de una prueba manual controlada. La guía completa de activación, verificación y limpieza está en [docs/licensing.md](./docs/licensing.md#prueba-manual-de-punta-a-punta-seccion-73).

La prueba E2E de renovación y desactivación se ejecuta con `pnpm dev:e2e-licensing` después de cargar `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` y `NC_TEST_LICENSE_KEY` en la terminal. Solo debe usarse con una licencia temporal; el procedimiento y la limpieza están en [docs/licensing.md](./docs/licensing.md#prueba-e2e-de-renovacion-y-desactivacion).

## App de escritorio

```powershell
pnpm --filter @nc/desktop tauri dev
pnpm --filter @nc/desktop tauri build
pnpm --filter @nc/desktop tauri build --debug --no-bundle
```

El shell incluye Inicio, Monitor, Tweaks, Mi PC, Herramientas y Licencia. Inicio está disponible; las otras cinco secciones son placeholders. TikTok e Instagram se abren en el navegador del sistema; YouTube queda deshabilitado hasta que exista el canal.

## Galería de desarrollo

En PowerShell, habilitá la galería para la sesión y ejecutá la app:

```powershell
$env:VITE_SHOW_GALLERY='true'; pnpm --filter @nc/desktop tauri dev
```

También podés usar `pnpm --filter @nc/desktop dev` y abrir `http://localhost:1420`. La galería solo está disponible en desarrollo. Más detalles en [docs/design-system.md](./docs/design-system.md).

## Documentación

- [Contexto del proyecto](./context.md)
- [Documentación](./docs/)

Redes de Nico Opti: TikTok e Instagram **@nicooptimizaciones**.
