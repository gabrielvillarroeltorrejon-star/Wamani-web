---
name: wamani-wellness-design
description: Sistema de diseño editorial "Wamani Editorial Wellness" (Quiet Luxury Wellness para Chile). Define la paleta orgánica luminosa, tipografía Cormorant Garamond + Plus Jakarta Sans, ritmo cromático, motion con GSAP + Lenis, y reglas estrictas de no-regresión sobre textos, imágenes, flujos de reserva y contraste.
---

# Wamani Editorial Wellness — Design System & Guardrails

Este skill rige la dirección de arte, arquitectura visual y estándares de ingeniería de interfaz para **Wamani Experience**, trabajando en conjunto con `gemini-frontend-design` (`.agents/skills/gemini-frontend-design/SKILL.md`): `wamani-wellness-design` gobierna la identidad de marca y las reglas de no-regresión de negocio, mientras `gemini-frontend-design` gobierna la disciplina de composición, jerarquía tipográfica, eliminación de ornamentos innecesarios y verificación visual.

---

## 1. Principios Inquebrantables (No-Regression)

1. **Textos e imágenes intocables**: Nunca reemplazar textos de negocio, títulos de tours, precios ni URLs de imágenes existentes por placeholders o contenido inventado. Usar siempre los bindings dinámicos de `contentStore` (`src/shared/stores/contentStore.ts`) y sus valores por defecto oficiales.
2. **Funcionalidades intactas**: Preservar íntegros los flujos de Supabase, `/api/availability`, `AvailabilityDatePicker`, `CartDrawer`, Transbank Webpay (`/checkout`), WhatsApp + registro CRM, Google Translate (6 idiomas), widget Elfsight TripAdvisor, cotizador de transporte con paradas intermedias, modales (`ServiceDetailModal`, `ExperienceModal`, modal de paquetes) y toda la lógica operativa de `/admin`.
3. **Blindaje de contraste**:
   - Las vistas públicas migradas (`home`, `listing`, `detail`) viven bajo `.wamani-theme-light` en `App.vue`.
   - Las vistas aún oscuras (`about`, `checkout`, `quote`, legales, `not-found`) mantienen el fondo verde profundo en `body` hasta su futura migración, evitando texto blanco sobre fondos claros.
   - El panel administrativo (`/admin`) vive aislado dentro de `.admin-workspace-shell` con superficie oscura propia y reglas `@media print` intactas para `#quote-preview-paper`.

---

## 2. Paleta Oficial Wamani (Base Suave #147E79)

| Token / Variable | Valor | Uso |
| :--- | :--- | :--- |
| `--wamani-canvas` / `$canvas-ivory` | `#E3F0EE` | Lienzo principal: tono suave y ligero derivado de `#147E79` |
| `--wamani-sand` / `$canvas-sand` | `#D5E8E5` | Capítulos alternados: matiz continuo fundido en degradado sin bordes duros |
| `--wamani-surface` / `$surface-pure` | `#FFFFFF` | Tarjetas editoriales elevadas y buscador |
| `--wamani-accent` / `$beige-tierra` | `#CFE6E3` | Menta glaciar clara sobre verde eucalipto/profundo (cero tonos crema/beige residuales) |
| `--wamani-ink` / `$ink-primary` | `#0B2423` | Títulos y lectura principal |
| `--wamani-ink-secondary` / `$ink-secondary` | `#2C4644` | Resúmenes, descripciones y cuerpo |
| `--wamani-ink-muted` / `$ink-muted` | `#4F6A68` | Metadatos y etiquetas auxiliares |
| `--wamani-brand` / `$verde-wamani` | `#147E79` | Verde Wamani oficial, enlaces, hover e indicadores |
| `--wamani-brand-deep` / `$verde-wamani-dark` | `#0D5B57` | Botones primarios, tarjeta sticky de reserva y banners CTA |
| `--wamani-brand-abyss` / `$verde-wamani-abyss` | `#083432` | Hero scrim base y Footer Andino |
| `--wamani-border-sand` / `$border-sand` | `rgba(20, 126, 121, 0.16)` | Divisores hair-line y bordes de tarjetas |

---

## 3. Tipografía Editorial Luxury

- **Títulos y Display (`H1`, `H2`, títulos de tarjetas editoriales)**: `'Cormorant Garamond', Georgia, serif` (`var(--font-display)`) con tracking ligeramente ceñido (`-0.02em` a `-0.03em`), pesos `500–700`, calibración óptica (`1.45rem–1.75rem` en tarjetas, `clamp(3.8rem, 8.8vw, 7.4rem)` en Hero).
- **UI, Navegación y Cuerpo**: `'Plus Jakarta Sans', system-ui, sans-serif` (`var(--font-sans)`) con `line-height: 1.65` en párrafos, `font-variant-numeric: tabular-nums` en tarifas (sin agregar una 3ª familia monospace en vistas públicas) y **sentence case** en etiquetas y botones de UI.
- **Disciplina editorial (alineada con `gemini-frontend-design`)**:
  - Iniciar cada sección directamente con su `<h1>` o `<h2>`, evitando kickers/eyebrows `ALL CAPS` decorativos encima de los títulos.
  - Evitar chips, pills o badges decorativos no interactivos sobre fotografías o dentro de tarjetas; comunicar ubicación, duración o cantidad de expediciones mediante jerarquía tipográfica limpia.
  - Mantener texto `>= 0.875rem` (`14px`) sobre el pliegue y evitar tarjetas anidadas dentro de tarjetas (usar espacio en blanco y divisores `1px`).
  - Omitir pistas sintéticas tipo `"SCROLL"` / `"Descubrir"` con indicadores animados y limitar cada sección de contenido a **máximo 1 CTA primario**.
- **Prohibición de fuentes manuscritas o heredadas**: No usar fuente manuscrita (`font-brush` / heredadas) en `H1`, `H2` ni títulos de tarjetas bajo `.wamani-theme-light`.

---

## 4. Composición y Ritmo

1. **Hero Cinematográfico (`HomeHero.vue`)**:
   - Altura `100svh` (`min-height: 640px; max-height: 980px`).
   - Composición **asimétrica inferior-izquierda**, dejando el volcán y el lago despejados en el centro/arriba.
   - Sin tinte verde sobre el cielo: el degradado botánico se concentra únicamente en la zona inferior e izquierda para asegurar lectura WCAG.
   - Soporta tanto `hero-poster.jpg` (con Ken Burns lento + parallax GSAP) como video MP4/WebM en `home.hero.videoUrl` con manejo limpio `@error` para no mostrar pantalla negra si un archivo local aún no existe.
2. **Orden Comercial en Home (`HomeView.vue`)**:
   `Hero` -> `Vitrina Directa del Catálogo (6 tours + filtros por territorio)` -> `Destinos Emblemáticos (Bento)` -> `Paquetes & Combos` -> `Nuestros Servicios` -> `Transporte Exclusivo` -> `Galería Visual` -> `Opiniones` -> `MountainDivider` -> `Footer`.
3. **Tarjetas de Experiencia (`4:3` Limpias)**:
   - Fotografía despejada (`aspect-ratio: 4 / 3`, `border-radius: 16px`), máximo 1 etiqueta discreta de territorio en la foto.
   - Bloque inferior limpio con metadatos (duración, idiomas con iconos `Lucide` de `1.5px`), título `Cormorant Garamond`, resumen de 2 líneas, precio CLP claro en `Plus Jakarta Sans` tabular y CTA `"Ver Tour Completo"`.
4. **Detalle de Tour (`DetailView.vue`)**:
   - Cuerpo de lectura sobre `#FAF8F4` y `#F4EFE4`.
   - Tarjeta lateral *sticky* de reserva en contraste **Verde Wamani Profundo (`#0D5B57`)** para anclar visualmente la conversión.

---

## 5. Motion & Interacción (`GSAP` + `Lenis` + `Lucide`)

- **Scroll Inercial (`useSmoothScroll.ts`)**: `Lenis` sincronizado con `gsap.ticker` y `ScrollTrigger.update()`.
  - Desactivado automáticamente en `prefers-reduced-motion: reduce` y en la ruta `admin`.
  - Pausado automáticamente (`lenis.stop()`) cuando `document.body.style.overflow === 'hidden'` (modales, cart drawer, menú móvil).
- **Revelaciones (`useEditorialReveal.ts`)**: Usar `gsap.context()` dentro de `onMounted` y limpiar con `ctx.revert()` en `onUnmounted`. No ocultar contenido de forma permanente si `prefers-reduced-motion` está activo.
- **Micro-interacciones**: Transiciones bajo `250ms–350ms` con `cubic-bezier(0.22, 1, 0.36, 1)`, feedback táctil `:active { transform: scale(0.97) }` y *touch targets* `>= 44px` (`>= 48px` en móvil).
- **Iconografía**: Preferir `lucide-vue-next` con `:stroke-width="1.5"` en nuevos componentes y vistas rediseñadas.
