# Contexto del proyecto

## Qué es

NC Utility es un software de optimización de PC Windows para Nico Opti (@nicooptimizaciones). Incluye una app de escritorio para monitor de rendimiento, aplicar y revertir tweaks, ficha de PC y herramientas; un panel privado de administración de licencias, clientes, turnos e historial; una landing pública con turnos y descargas; y un backend para identidad, datos y operaciones. Las funciones de la app dependen de la licencia o el plan.

## Stack

- **Desktop:** Tauri 2, Rust, React, TypeScript y Vite.
- **Admin:** React, Vite y TypeScript.
- **Landing:** Astro.
- **Backend:** Supabase (Postgres, Auth + MFA, Edge Functions en TypeScript y RLS).
- **Hosting:** Cloudflare Pages.
- **Releases:** GitHub Releases + updater de Tauri.
- **Antibots:** Cloudflare Turnstile.
- **Monorepo:** pnpm workspaces.

## Estructura del repositorio

`E0` deja implementados los cimientos y los documentos. La app de escritorio y el paquete compartido de UI avanzaron hasta E1.3; el shell E1.4 está pendiente. El resto de aplicaciones y el backend todavía no contienen implementación.

```text
nc-utility/
├─ .github/
│  ├─ copilot-instructions.md       # implementado
│  └─ workflows/ci.yml              # implementado
├─ apps/
│  ├─ desktop/                      # scaffold, design system, branding y shell E1.4
│  ├─ admin/.gitkeep                # vacío; sin código
│  └─ landing/.gitkeep              # vacío; sin código
├─ packages/
│  ├─ shared/
│  │  ├─ package.json               # implementado
│  │  ├─ tsconfig.json              # implementado
│  │  └─ src/index.ts               # scaffold implementado; sin lógica
│  └─ ui/
│     ├─ package.json               # exports de código fuente y estilos
│     ├─ tsconfig.json               # implementado
│     └─ src/                       # design system glassmorphism E1.2
├─ assets/
│  └─ branding/                     # originales de marca e ícono fuente
├─ supabase/
│  ├─ config.toml                   # configuración local; registro deshabilitado y TOTP habilitado
│  └─ migrations/                  # esquema E2.1 y E2.2: admins, planes/features, auditoría y licencias
├─ docs/
│  ├─ architecture.md               # implementado
│  ├─ licensing.md                  # implementado
│  ├─ security.md                   # implementado
│  └─ roadmap.md                    # implementado
├─ .editorconfig                    # implementado
├─ .gitattributes                   # implementado
├─ .gitignore                       # implementado
├─ .env.example                     # implementado; sin variables ni valores
├─ .nvmrc                           # implementado
├─ .prettierrc.json                 # implementado
├─ .prettierignore                  # implementado
├─ eslint.config.mjs                # implementado
├─ tsconfig.base.json               # implementado
├─ package.json                     # implementado
├─ pnpm-workspace.yaml              # implementado
├─ pnpm-lock.yaml                   # generado por pnpm
├─ context.md                       # implementado
└─ README.md                        # implementado
```

## Principios de arquitectura

1. Separación de responsabilidades: UI / lógica / acceso a sistema / datos.
2. Seguridad primero: RLS en todas las tablas, secretos solo en servidor, validación con Zod (TypeScript) y Serde (Rust).
3. Los tweaks son declarativos, tienen `riskLevel` (verde/amarillo/rojo), `requiresAdmin`, detección de estado actual, backup previo y reversión.
4. El servidor NUNCA envía comandos arbitrarios a la app: solo datos con operaciones de una lista blanca local.
5. Licencias: la key se guarda hasheada; la app recibe un token firmado Ed25519, lo verifica offline con una clave pública embebida y lo guarda cifrado (DPAPI); período de gracia offline de 7 días.
6. Los tweaks premium se descargan como packs firmados solo tras validar la licencia; no van en el instalador.
7. Los clientes de la app NUNCA leen tablas directamente: solo hablan con Edge Functions.
8. UI glassmorphism: fondo oscuro con tintes azules, paneles translúcidos con blur.
9. Sin dependencias ni archivos innecesarios. Sin duplicación.

## Modelo de datos previsto

`admins`, `plans`, `plan_features`, `customers`, `licenses` (con `key_hash`), `devices`, `pc_specs`, `bookings`, `service_records`, `tweak_packs` y `audit_log`.

## Seguridad del panel admin

Registro público desactivado en Supabase Auth; un único usuario admin; MFA TOTP obligatorio (AAL2); `is_admin()` en cada política RLS; `audit_log`; Cloudflare Access opcional.

## Límites del plan gratuito de Supabase

- El proyecto se pausa tras 7 días de inactividad. Se resolverá en E17 con keepalive en GitHub Actions.
- 500 MB de base.
- 500.000 invocaciones de Edge Functions por mes.
- Sin backups automáticos. Se resolverá en E17 con backup cifrado semanal.

## Convenciones

- TypeScript estricto.
- Rust sin `unwrap()` ni `expect()` en producción.
- Commits con Conventional Commits en inglés (`feat:`, `fix:`, `chore:`, `docs:`).
- Código en inglés; documentación en español.

## Estado actual

Etapa actual: E3.4 completada; E3.3 conserva pendiente la prueba manual de punta a punta del dueño. E2 (base de datos) sigue completa.

E1 se dividió en E1.1 (scaffold), E1.2 (design system), E1.3 (branding) y E1.4 (shell con navegación y links sociales). E2.1 agrega la configuración local de Supabase, las migraciones de admins, planes/features, auditoría y seed; E2.2 agrega customers, licenses y devices con RLS, permisos por columna y cupo transaccional; E2.3 agrega pc_specs, bookings, service_records y tweak_packs con sus constraints, RLS y permisos mínimos. Los originales de marca viven en `assets/branding/`, los derivados de UI en `packages/ui/src/assets/` y los íconos nativos en `apps/desktop/src-tauri/icons/`. La navegación vive en `apps/desktop/src/config/navigation.ts`; la apertura externa centralizada está en `apps/desktop/src/lib/external.ts`.

### Decisiones tomadas

Formato para registrar decisiones: `- AAAA-MM-DD: decisión`.

- 2026-12-17: Escaneo de secretos en CI con CLI de gitleaks (no la action, que exige licencia).
- 2026-12-17: App de escritorio identificada como `com.nicoopti.ncutility`, con CSP estricta y solo la capability `core:default`.
- 2026-12-17: Rust usa Clippy con `unwrap_used` y `expect_used` prohibidos; el paquete usa Tauri 2 y el frontend React/TypeScript.
- 2026-12-17: TypeScript 6.0.3 fijado para mantener compatibilidad con `typescript-eslint` 8.76.0.
- 2026-12-17: `@nc/ui` usa CSS Modules y custom properties, se consume desde TypeScript fuente sin build y respeta accesibilidad, movimiento reducido y transparencia reducida.
- 2026-12-17: El shell usa `react-router` con `createMemoryRouter`, `lucide-react` para íconos y `tauri-plugin-opener` con un scope que permite solo las URLs exactas de TikTok e Instagram; YouTube queda deshabilitado hasta que exista el canal.
- 2026-12-17: E2.1 usa permisos deny-by-default en `public`; `is_admin()` exige AAL2; `audit_log` es append-only.
- 2026-12-17: E2.1 deshabilita el registro público y habilita TOTP en configuración local; Auth remoto se configura desde el Dashboard. No se usa Docker ni Supabase local.
- 2026-12-17: E2.2 calcula el hash de las keys solo en el servidor con pepper; `authenticated` no inserta licencias ni dispositivos y actualiza licencias solo por columnas permitidas.
- 2026-12-17: El estado vencido de una licencia se deriva de `expires_at` mediante `license_is_valid()` y no se almacena.
- 2026-12-17: El trigger de dispositivos bloquea la licencia para serializar altas activas y hacer cumplir `max_devices`; no se guardan direcciones IP.
- 2026-12-18: E2.3 hace cumplir en la base la no superposición de turnos `requested` y `confirmed`; los horarios se guardan en UTC y los turnos solicitados también reservan el espacio.
- 2026-12-18: Las specs de PC son snapshots inmutables; la app solo las envía con consentimiento explícito y al borrar un cliente sus snapshots se eliminan en cascada.
- 2026-12-18: La firma de packs usa una clave Ed25519 privada offline, separada de la clave de tokens; el contenido publicado es inmutable y se corrige con una versión nueva más el retiro de la anterior.
- 2026-12-18: E3.1 agregó contratos compartidos de licencias, HMAC-SHA256 con pepper, keys Crockford con checksum y tokens Ed25519 de 7 días atados a la huella. La clave pública se deriva de la privada y los secretos permanecen fuera del repo.
- 2026-12-18: Los contratos compartidos usan imports `.ts`; Deno se usa para comprobar y probar Edge Functions en local y CI, no para iniciar Supabase local ni usar Docker.
- 2026-12-18: E3.2 versiona la clave pública Ed25519 vigente `lic-26-12`; la función pública `license-health` valida configuración sin devolver secretos ni detalles internos.
- 2026-12-18: Los secretos de licencias se respaldan en dos lugares: un gestor de contraseñas y una copia offline cifrada.
- 2026-12-18: E3.3 implementa `activate_license_device` como operación SQL atómica y registra auditoría sin hashes ni huellas.
- 2026-12-18: El vencimiento `exp` del token se limita al vencimiento real de la licencia; el reloj de duración comienza en la primera activación exitosa.
- 2026-12-18: `scripts/dev/create-license.ts` es un generador temporal de SQL de licencias; su lectura del pepper se limita a una carpeta externa indicada por el operador.
- 2026-12-18: E3.4 acepta tokens vencidos hasta 30 días para renovar o desactivar; la firma se verifica antes de aplicar la gracia.
- 2026-12-18: E3.4 borra la fila del dispositivo al desactivar y limita a 3 desactivaciones exitosas por licencia en una ventana móvil de 30 días.
- 2026-12-18: E3.4 no audita renovaciones; solo actualiza `last_seen_at` y, si llega, `app_version`.
- 2026-12-18: La revocación y suspensión se aplican en la próxima renovación online; el token offline vigente puede durar hasta 7 días.

## Acciones manuales del dueño previstas

- Crear y configurar el repositorio remoto.
- Crear la cuenta y el proyecto de Supabase.
- Generar las claves Ed25519.
- Crear el usuario admin y configurar MFA.
- Configurar Cloudflare.
- Cargar secretos en GitHub Actions.
