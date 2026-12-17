# NC Utility

Software de optimización de PC Windows para Nico Opti. El proyecto contempla una app de escritorio, un panel privado de administración, una landing pública y un backend Supabase.

**Estado:** E1.1 - scaffold de la app de escritorio preparado.

## Requisitos

- Node.js 20 o superior (LTS recomendado).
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
pnpm format:check
```

## App de escritorio

```powershell
pnpm --filter @nc/desktop tauri dev
pnpm --filter @nc/desktop tauri build
pnpm --filter @nc/desktop tauri build --debug --no-bundle
```

## Documentación

- [Contexto del proyecto](./context.md)
- [Documentación](./docs/)

Redes de Nico Opti: TikTok e Instagram **@nicooptimizaciones**.
