# Design system

## Principios visuales

NC Utility usa una interfaz oscura con tintes azules, acento eléctrico y paneles translúcidos. La tipografía usa el stack local `"Segoe UI Variable", "Segoe UI", system-ui, sans-serif`; no se descargan fuentes ni otros recursos remotos. Si hiciera falta una identidad tipográfica más específica, se podría empaquetar una fuente local en una etapa futura.

El paquete `@nc/ui` ofrece tokens CSS, estilos globales y componentes de presentación. Se consume desde el código fuente, sin paso de build, con CSS plano y CSS Modules; no incorpora lógica de negocio ni dependencias de UI.

## Tokens

Todos los tokens tienen el prefijo `--nc-` y están definidos en `packages/ui/src/styles/tokens.css`.

| Grupo      | Tokens                                                                                                                              | Uso                                                     |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Fondos     | `--nc-bg-base`, `--nc-bg-deep`, `--nc-bg-elevated`                                                                                  | Base oscura, superficies profundas y elementos elevados |
| Vidrio     | `--nc-glass-bg`, `--nc-glass-bg-strong`, `--nc-glass-border`, `--nc-glass-border-strong`, `--nc-glass-blur`, `--nc-glass-highlight` | Superficies translúcidas, bordes y blur                 |
| Acento     | `--nc-accent`, `--nc-accent-hover`, `--nc-accent-soft`, `--nc-accent-glow`, `--nc-accent-2`                                         | Acciones primarias, estados y degradés                  |
| Texto      | `--nc-text`, `--nc-text-secondary`, `--nc-text-muted`, `--nc-text-on-accent`                                                        | Jerarquía y contraste del texto                         |
| Semánticos | `--nc-success` / `-soft`, `--nc-warning` / `-soft`, `--nc-danger` / `-soft`                                                         | Estados y niveles de riesgo                             |
| Radios     | `--nc-radius-sm`, `--nc-radius-md`, `--nc-radius-lg`, `--nc-radius-xl`, `--nc-radius-pill`                                          | Esquinas y controles redondeados                        |
| Espaciado  | `--nc-space-1` a `--nc-space-8`                                                                                                     | Escala de 4 a 32 px, en pasos de 4 px                   |
| Sombras    | `--nc-shadow-sm`, `--nc-shadow-md`, `--nc-shadow-lg`, `--nc-shadow-glow`                                                            | Elevación y resplandor de acento                        |
| Tipografía | `--nc-font-family`, `--nc-font-size-xs` a `--nc-font-size-2xl`, `--nc-font-weight-*`, `--nc-line-height-*`                          | Familias, escalas y pesos tipográficos                  |
| Movimiento | `--nc-duration-fast`, `--nc-duration-base`, `--nc-ease`                                                                             | Duración y curva de transiciones                        |

### Contraste

Se calculó la relación de contraste WCAG usando luminancia relativa sRGB y la composición alfa de blanco sobre `--nc-bg-base` (`#0B0F17`): el vidrio normal (`5%`, color resultante `#171B23`) da **14.81:1** para `--nc-text` (`#E8EEF9`); el vidrio fuerte (`9%`, `#21252C`) da **13.20:1**. Ambos superan el mínimo AA de **4.5:1** para texto normal.

## Uso del vidrio

- `GlassPanel` `default`: superficie de contenido habitual.
- `GlassPanel` `elevated`: tarjetas que necesitan más jerarquía.
- `GlassPanel` `interactive`: superficies clickeables; con `onClick` se exponen como botón y responden a Enter y Espacio. Sin `onClick`, conserva semántica de contenedor.
- No anidar más de **dos niveles** de elementos con `backdrop-filter`; evitá poner paneles dentro de paneles elevados si no aportan jerarquía.
- El blur se aplica al panel, no al fondo completo ni a cada control. `AppBackground` usa gradientes CSS estáticos.
- Con `prefers-reduced-transparency: reduce`, los fondos de vidrio pasan a colores sólidos y el blur queda en `0px`.
- Con `prefers-reduced-motion: reduce`, se reducen las transiciones y animaciones; el spinner conserva un indicador estático.

## Componentes

Importá componentes y tipos desde `@nc/ui`; importá una sola vez `@nc/ui/styles.css` en la entrada de la app.

### `AppBackground`

Fondo oscuro de pantalla completa con gradientes radiales CSS.

```tsx
<AppBackground className="app">
  <main>Contenido</main>
</AppBackground>
```

Acepta los atributos nativos de `div`, `children` y `className`.

### `GlassPanel`

Contenedor translúcido. Props adicionales: `variant` (`default` | `elevated` | `interactive`), `padding` (`none` | `sm` | `md` | `lg`) y `as` (`div` | `section` | `article` | `aside`). También acepta atributos HTML del contenedor.

```tsx
<GlassPanel as="section" variant="elevated" padding="lg">
  <h2>Rendimiento</h2>
</GlassPanel>
```

La variante interactiva con `onClick` adopta `role="button"`, foco por teclado y activación con Enter/Espacio; no cambia el elemento semántico solicitado por `as`.

### `Button`

Props: `variant` (`primary` | `secondary` | `ghost` | `danger`), `size` (`sm` | `md` | `lg`), `loading`, `leadingIcon`, `trailingIcon` y atributos nativos de `button`. `type` vale `button` por defecto. En carga se deshabilita y expone `aria-busy`.

```tsx
<Button variant="primary" loading>
  Aplicando
</Button>
```

### `Badge`

Props: `tone` (`neutral` | `info` | `success` | `warning` | `danger`) y atributos nativos de `span`.

```tsx
<Badge tone="warning">Riesgo medio</Badge>
```

### `Switch`

Props: `checked`, `onCheckedChange`, `label`, `disabled`, `id` opcional y atributos nativos de `button`. Es controlado; al no pasar `id`, genera uno con `useId`. El control responde a click, Espacio y Enter.

```tsx
<Switch checked={enabled} onCheckedChange={setEnabled} label="Optimización activa" />
```

### `ProgressBar`

Props: `value` (limitado a 0–100), `tone` (`accent` | `success` | `warning` | `danger`), `label`, `showValue` y atributos ARIA/HTML del elemento. La variable CSS de ancho se establece dinámicamente en línea; es el único estilo dinámico imprescindible.

```tsx
<ProgressBar value={65} tone="accent" label="CPU" showValue />
```

### `Spinner`

Props: `size` (`sm` | `md` | `lg`), `aria-label` (por defecto `"Cargando"`) y atributos nativos de `span`.

```tsx
<Spinner size="md" aria-label="Actualizando" />
```

### `BrandLogo`

Logo de NC Utility con alturas de 20, 28 y 44 px (`sm`, `md`, `lg`), proporción preservada y nombre accesible `"NC Utility"` por defecto. Acepta `className`, `alt` y `decorative`; la variante decorativa queda oculta para tecnologías de asistencia.

```tsx
<BrandLogo size="md" />
<BrandLogo size="sm" decorative />
```

## Marca

- Los originales se conservan una sola vez en `assets/branding/`: `LOGO_NC.png` (con fondo) y `LOGO_NC_sin_fondo.png` (transparente).
- El logo recortado y optimizado para UI vive en `packages/ui/src/assets/logo-nc.png`; el ícono cuadrado fuente está en `assets/branding/app-icon-1024.png`.
- Los íconos nativos de Windows están en `apps/desktop/src-tauri/icons/`.
- Usá el logo sobre fondos oscuros; no lo deformes ni alteres su proporción. El tamaño mínimo recomendado es 20 px de alto.
- Para regenerar los derivados desde la raíz del repositorio, con Python y Pillow disponibles:

```powershell
python -c "from pathlib import Path; from PIL import Image; s=Image.open('assets/branding/LOGO_NC_sin_fondo.png').convert('RGBA'); b=s.getchannel('A').getbbox(); l=s.crop(b); p=Image.new('RGBA',(l.width+16,l.height+16),(0,0,0,0)); p.alpha_composite(l,(8,8)); u=p.resize((512,round(p.height*512/p.width)),Image.Resampling.LANCZOS); Path('packages/ui/src/assets').mkdir(parents=True,exist_ok=True); u.save('packages/ui/src/assets/logo-nc.png',optimize=True,compress_level=9); c=Image.open('assets/branding/LOGO_NC.png').convert('RGB').getpixel((0,0)); i=Image.new('RGBA',(1024,1024),(*c,255)); w=round(1024*.72); h=round(l.height*w/l.width); i.alpha_composite(l.resize((w,h),Image.Resampling.LANCZOS),((1024-w)//2,(1024-h)//2)); i.convert('RGB').save('assets/branding/app-icon-1024.png',optimize=True,compress_level=9)"
pnpm --filter @nc/desktop tauri icon ..\..\assets\branding\app-icon-1024.png
```

La CLI de Tauri genera íconos para varias plataformas; en este repositorio se conservan solo `32x32.png`, `128x128.png`, `128x128@2x.png` e `icon.ico`, referenciados por la configuración de Windows.

## Galería de desarrollo

La galería se carga solo cuando Vite está en desarrollo y `VITE_SHOW_GALLERY` vale exactamente `true`. En PowerShell:

```powershell
$env:VITE_SHOW_GALLERY='true'; pnpm --filter @nc/desktop tauri dev
```

Para iterar desde un navegador:

```powershell
$env:VITE_SHOW_GALLERY='true'; pnpm --filter @nc/desktop dev
```

Abrí `http://localhost:1420`. La galería evita llamar a `get_app_info`; la app normal mantiene el flujo de E1.1. El código de la galería se separa mediante importación dinámica y no se incluye en el bundle de producción.

## Composición del shell

El shell de escritorio combina `AppBackground` con una barra lateral de vidrio `GlassPanel` y un área principal independiente. La navegación usa links accesibles y las tarjetas de Inicio usan `GlassPanel` interactivos; los destinos todavía no implementados se identifican con `Badge`. Se mantienen como máximo dos niveles de blur simultáneos (barra lateral y superficie de contenido), sin incorporar componentes genéricos nuevos a `@nc/ui`.

## Ventana nativa

El efecto Mica/Acrylic nativo de Windows queda como mejora opcional futura. El efecto actual es CSS dentro de la webview; esta etapa no modifica la transparencia de la ventana ni la CSP de Tauri.
