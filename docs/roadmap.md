# Hoja de ruta

| Etapa  | Contenido                                                                                                | Acción manual                     |
| ------ | -------------------------------------------------------------------------------------------------------- | --------------------------------- |
| E0     | Fundaciones: repo, monorepo, context, instrucciones, lint, CI                                            | Crear repo remoto                 |
| E1.1   | Scaffold Tauri 2 + React + TypeScript; configuración segura y CI Rust                                    | —                                 |
| E1.2   | ✅ Completada: design system compartido (tokens, estilos y componentes glassmorphism)                    | —                                 |
| E1.3   | ✅ Completada: branding (assets, íconos y componente `BrandLogo`)                                        | —                                 |
| E1.4   | ✅ Completada: shell de escritorio con navegación, páginas placeholder y links sociales                  | —                                 |
| E2.1   | ✅ Completada: admins, planes, features, auditoría, RLS y seed inicial                                   | Proyecto Supabase y CLI vinculada |
| E2.2   | ✅ Completada: customers, licenses, devices, permisos por columna y cupo transaccional                   | —                                 |
| E2.3   | ✅ Completada: pc_specs, bookings, service_records, tweak_packs y RLS                                    | —                                 |
| E2     | ✅ Completada: base de datos E2.1–E2.3                                                                   | —                                 |
| E3.1   | ✅ Completada: contratos compartidos, Web Crypto, generador de secretos y spike de empaquetado           | Cargar secretos reales en E3.2    |
| E3.2   | Próxima: carga local segura de secretos y verificación de configuración                                  | Cargar secretos                   |
| E3.3   | Activación de licencias y registro de dispositivos                                                       | —                                 |
| E3.4   | Renovación y desactivación de licencias                                                                  | —                                 |
| E3.5   | Licencia de creación administrativa y protección de intentos                                             | Configurar panel admin            |
| E4     | Licencias (cliente): huella, almacenamiento seguro, verificación offline, pantalla de activación, gating | —                                 |
| E5     | Admin: acceso (login, MFA, guardas de ruta, shell)                                                       | Crear usuario admin y MFA         |
| E6     | Admin: licencias (generar, listar, revocar, extender, reset de dispositivos)                             | —                                 |
| Hito 1 | Ya se pueden vender keys                                                                                 | —                                 |
| E7     | Monitor de rendimiento                                                                                   | —                                 |
| E8     | Motor de tweaks                                                                                          | —                                 |
| E9     | Catálogo de tweaks por categoría + perfiles automáticos                                                  | —                                 |
| E10    | Packs firmados premium                                                                                   | —                                 |
| E11    | Ficha de PC + antes/después                                                                              | —                                 |
| E12    | Herramientas (drivers, DNS, limpieza, inicio)                                                            | —                                 |
| E13    | Admin: clientes y turnos con calendario                                                                  | —                                 |
| E14    | Admin: historial de servicio, dashboard, auditoría                                                       | —                                 |
| E15    | Landing nueva + formulario de turnos + descargas                                                         | Cloudflare Pages, dominio         |
| E16    | Release: updater, GitHub Releases, instalador                                                            | Repo público de releases          |
| E17    | Hardening: keepalive, backups cifrados, QA                                                               | Secretos en GitHub Actions        |
