# Assets de marca

- `LOGO_NC.png`: original cuadrado con fondo azul marino.
- `LOGO_NC_sin_fondo.png`: original cuadrado con transparencia.
- `app-icon-1024.png`: ícono generado para Tauri, con el logo centrado sobre el fondo del original.

Para regenerar el logo de UI recortado y este ícono, ejecutá el comando Python documentado en la sección **Marca** de [design-system.md](../../docs/design-system.md), desde la raíz del repositorio. Después regenerá los íconos nativos con:

```powershell
pnpm --filter @nc/desktop tauri icon ..\..\assets\branding\app-icon-1024.png
```
