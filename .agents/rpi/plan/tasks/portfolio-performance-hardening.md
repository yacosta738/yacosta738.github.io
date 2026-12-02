# Portfolio Performance Hardening

## Ruta

Delegated direct. El trabajo cubre medición, workflows, componentes compartidos y
verificación en portfolio y blog; no requiere SDD adicional porque el alcance
y las decisiones principales ya están aprobados en
`.junie/plans/portfolio-performance-hardening.md`.

## Criterios de aceptación

- Seguir los seis pasos del plan de ejecución, en orden y con mediciones antes y después.
- Reutilizar el artefacto existente de CI para Lighthouse en PR y medir producción después del despliegue.
- Preservar el contenido y diseño del portfolio, la analítica activa, el formulario anti-bot, el tema, la navegación y `prefers-reduced-motion`.
- Verificar builds y pruebas de portfolio y blog cuando los cambios compartidos lo requieran.

## Tareas

- [x] RPI-001 — Establecer baseline y preparar Lighthouse CI.
- [x] RPI-002 — Optimizar imágenes y recursos externos.
- [x] RPI-003 — Reducir CSS bloqueante y estabilizar Hero.
- [x] RPI-004 — Diferir JavaScript y ordenar el ciclo de navegación.
- [x] RPI-005 — Reducir DOM decorativo y trabajo fuera del viewport.
- [x] RPI-006 — Cerrar presupuestos, métricas reales y no regresión.

## Evidencia

- El job Lighthouse de PR descarga el artefacto existente `portfolio-dist-${{ github.sha }}` y guarda reportes como artefactos del workflow.
- `deploy-portfolio.yml` incluye `packages/shared/**` en el filtro y audita la URL devuelta por Cloudflare en `post-deploy`.
- El informe recibido referencia `1e32437`; las mediciones del checkout actual se hicieron sobre el build y `https://yunielacosta.com/`.
- LHCI `0.15.1` completó 40 mediciones: cinco por ruta (`/` y `/es/`), perfil (móvil y escritorio) y entorno (build estático y producción).
- Producción móvil registró CLS de 0,045–0,069, LCP aproximado de 1.860 ms y transferencia de 169 KiB; escritorio registró CLS de 0,011–0,019 y transferencia de 169 KiB. Best Practices se mantuvo en 0,96.
- En el build estático, CLS móvil fue 0,062 en `/` y 0,105 en `/es/`; LCP estuvo cerca de 2.030 ms y la transferencia entre 169–170 KiB. Escritorio tuvo CLS de 0,014–0,019 en `/es/` y transferencia de 169–170 KiB.
- `NOTION_LOADER=0 pnpm --filter=portfolio build:fast` pasó y generó 24 páginas. Reportó advertencias existentes de Lightning CSS sobre `:global(...)` y directivas MDX `astro:head-inject`.
- `node --check`, Biome, `actionlint -ignore SC2129` y `git diff --check` pasaron. El `actionlint` sin filtro sigue reportando `SC2129` en un bloque de CI preexistente y sin cambios.
- `package.json`, `pnpm-lock.yaml` y los workflows fijan pnpm `12.21.0`, aunque la guía local menciona pnpm 10; se siguió la versión fijada por el workspace/CI y no se cambió el administrador de paquetes.
- `pnpm build:portfolio` completó con `astro check` sin errores, warnings ni hints y generó 24 páginas. Se añadió una `packageExtension` estrecha para fijar `@emnapi/runtime@1.11.3` en `@astrojs/astro2tsx@0.1.2`; el lockfile quedó actualizado. LHCI no incluye Agentic Browsing.
- `ProjectImage` ahora genera `srcset` AVIF/WebP de 320–1200 px y `sizes` calibrado con anchos medidos de 343 px en viewport 393 px y 573 px en viewport 1920 px. Se conservan 1200×800, `loading="lazy"` y `decoding="async"`; la primera tarjeta ya no recibe prioridad alta ni atributos `auto` explícitos.
- Se retiraron los dos `preconnect` y el `dns-prefetch` globales de hCaptcha; la carga lazy existente y la validación del backend no se modificaron.
- Tras el cambio, LHCI móvil dejó la transferencia por debajo del umbral de 153.600 bytes y LCP bajó de aproximadamente 2.030 ms a 1.730 ms; CLS permaneció cerca de 0,062 en `/` y 0,105 en `/es/`. Escritorio no generó warnings de transferencia ni LCP; CLS de `/es/` siguió alrededor de 0,0186.
- Una imagen propia de producción devolvió `Cache-Control: public, max-age=31536000, immutable`, `cf-cache-status: HIT` y 40.916 bytes; no se modificó `_headers`.
- En producción siguen apareciendo dos URLs de script de Cloudflare Web Analytics; ambas solicitudes fallaron por `ERR_CERT_AUTHORITY_INVALID` en el entorno de Chrome. El origen y las métricas de visitas requieren revisión autorizada del dashboard; no se cambió la integración ni se afirmó duplicación de visitas.
- `pnpm test:unit:portfolio` pasó con 13 archivos y 66 pruebas. La build posterior a los cambios pasó y la inspección de `dist/index.html` confirmó candidatos, dimensiones, lazy/async y ausencia de prioridad alta/hints hCaptcha.
- `Hero.astro` entrega el lema traducido como texto SSR inmediato; la descripción rotativa mantiene el typewriter decorativo, `aria-hidden="true"`, una lista estable para lectores de pantalla y el espacio reservado. Las pruebas RED→GREEN pasaron (2/2); la suite final del portfolio pasó (14 archivos, 68 pruebas).
- La comparación de cinco corridas entre `auto` y `always` preservó los selectores scoped, pero los resultados variaron por perfil/ruta: móvil `/` LCP 1,806→1,732 s y `/es/` quedó cerca de 1,730 s; la transferencia bajó 2,6–2,8 KB y CLS no cambió. Se mantuvo `auto` porque la mejora de carga inicial no fue uniforme y el CSS inline añade ~161 KB al HTML sin comprimir; la transferencia de navegación SPA no quedó medida. `astro-compress` sigue con `CSS: false` y `CriticalCss.astro` no se activó.
- LHCI final (`auto`, cinco corridas por ruta/perfil): móvil `/` LCP mediano 1.733 ms, CLS 0,0000235, Speed Index 1.580 ms, TBT 0 ms, transferencia 138.099 B y DOM 1.301; `/es/` LCP 1.730 ms, CLS 0,0000231, Speed Index 1.579 ms, transferencia 138.854 B y DOM 1.297. Escritorio `/` LCP 413 ms, CLS 0,00625, Speed Index 407 ms, transferencia 138.099 B y DOM 1.337; `/es/` LCP 407 ms, CLS 0,00665, Speed Index 406 ms, transferencia 138.854 B y DOM 1.333. CSS stylesheet bytes: 29.169 B en todas las rutas.
- Las 20 corridas dieron Accessibility, Best Practices y SEO 1; Performance 0,99 en móvil/1 en escritorio; TBT 0 ms; CLS ≤0,01 y transferencia ≤153.600 B. Quedaron en warning los objetivos todavía incumplidos: LCP móvil ≤1 s, Speed Index ≤1,5 s, CSS ≤15.360 B y DOM escritorio ≤1.000.
- `lighthouserc.cjs` bloquea categorías estables, CLS, TBT y transferencia en PR; los límites no estables o aún incumplidos de producción permanecen en warning. Los reportes se separan por perfil dentro de `.lighthouseci/reports/` y se suben como artefactos.
- El MCP no ofrece un informe Coverage dedicado; se usaron las auditorías Lighthouse de recursos bloqueantes y CSS no usado. No se afirma que exista cobertura completa de reglas.
- `Contact.astro` difiere `contact-form.ts` hasta que el formulario se aproxima y conserva envíos durante la carga del módulo. Si el chunk falla, el live region indica que se recargue la página, ya que el navegador cachea el rechazo de `import()`. En `astro:before-swap` aborta listeners/solicitudes y limpia temporizadores; `api-client.ts` y `contact.service.ts` propagan `AbortSignal` conservando el timeout. hCaptcha y la validación del backend permanecen intactos.
- `notion-image.ts` valida los segmentos crudos/codificados antes de que `URL` normalice `..`; la imagen no confiable ahora se rechaza antes del `fetch`. El test del loader simula las dos solicitudes S3 que inspecciona el HTML, sin salir a la red.
- `TypedText` ahora cancela timers y ciclos, llama `destroy()` al navegar y elimina referencias desconectadas del mapa global. `TextAnimation` y `AnimatedCard` esperan `astro:page-load`, desconectan observers en `astro:before-swap` y cargan/ejecutan efectos al acercarse contenido visible; movimiento reducido deja el contenido estático y no solicita el helper.
- `AnimatedCard` observaba antes wrappers `display: contents` de tamaño 0×0; ahora observa el artículo hijo y aplica el preset configurado con Web Animations. La nueva prueba confirma duración/easing y que movimiento reducido no anima.
- El A/B controlado en Chromium dio, con `ClientRouter`, una carga, tema operativo y `astro:page-load`; al bloquear el módulo hubo dos cargas, ningún evento y el tema no cambió. El test bloqueado fue diagnóstico y se retiró; la prueba del contrato activo permanece. Firefox usa la recarga completa de su fallback.
- El preconnect propio a `cloudflareinsights.com` no se usó en la traza y se retiró; el script activo de Cloudflare Analytics no se modificó. Su origen/contador siguen pendientes de revisión autorizada del dashboard.
- Build móvil final, 393×852, Slow 4G/CPU 4×: LCP 937 ms (TTFB 563 ms, render delay 374 ms), CLS 0,00; el lema SSR fue el LCP. La cadena de `text-animations` en la traza incluye una carga posterior a la restauración/scroll, no una dependencia previa al LCP; el E2E en frío verifica cero requests iniciales y uno tras scroll.
- `Email.astro` y `LocaleSuggest.astro` usan nombres accesibles que incluyen el texto visible; las tabs conservan `aria-controls`/`aria-labelledby`, estado inicial SSR y no desplazan al cargar. La auditoría E2E activa movimiento reducido para evitar medir fotogramas transitorios.
- Builds finales: portfolio normal (`astro check` + build, 24 páginas) y blog rápido (489 páginas). Unit tests: 314 pasaron; E2E: portfolio 152 pasaron/23 skips y blog 80 pasaron/20 skips. `actionlint -ignore SC2129`, Biome (dos warnings preexistentes en `FeaturedProjectCard.astro`), `node --check` y `git diff --check` pasaron.
- `Technologies.astro` ahora contiene una plantilla SVG inerte deduplicada de 12 iconos y solo la monta en escritorio cuando el movimiento, Save-Data y la pestaña lo permiten. Reutiliza nodos, pausa/reanuda intervalo y animaciones al ocultar/mostrar la pestaña, y limpia callbacks, intervalo y pool antes de navegar; el wrapper sigue `aria-hidden="true"`.
- `moving-background` en `packages/shared/src/styles/global.css` y `apps/blog/src/styles/global.css` usa `transform` con coordenadas CSS, sin escribir `top/left`. Las pruebas cubren pool inicial, breakpoint móvil, movimiento reducido, Save-Data, visibilidad y transición de Astro.
- Chrome confirma 1.378 nodos de escritorio con 12 iconos activos y 1.342 en móvil con 0 iconos activos, frente a 1.475 nodos/49 SVG del baseline interactivo. El subárbol de iconos aportaba 134 nodos; la meta de 1.000 sigue sin alcanzarse, y no se recortó contenido editorial ni del CV.
- No se añadió `content-visibility`: el fondo es fijo/visible en escritorio y las secciones grandes tienen tamaños intrínsecos variables; no se justificó el riesgo de CLS/accesibilidad. Biome no revisa los CSS globales según la configuración del repo; los builds de portfolio y blog validaron ambos keyframes.
- E2E de fondo decorativo: 5/5; unit tests de portfolio: 68/68; unit tests de blog: 221/221; build fast de portfolio: 24 páginas; build fast de blog: 489 páginas. Una traza local no throttled midió LCP 113 ms y CLS 0,00, y marcó 41 ms de forced reflow en `ClientRouter`; no se cambió el router. La evidencia de blog no cubre artículos Notion de producción porque las credenciales están vacías.
- El usuario pidió retirar el botón de pausa visible por considerarlo no solicitado; se mantuvo el diseño sin ese control. El fondo sigue automático, pero respeta `prefers-reduced-motion` y se detiene cuando la pestaña queda oculta; queda documentado el riesgo WCAG 2.2.2 para movimiento persistente.
- Cloudflare Web Analytics aparece como dos URLs de script en el HTML y ambas solicitudes fallaron por certificado en Chrome; no se pudo verificar el dashboard, INP p75 ni CrUX. La categoría Agentic Browsing fue 100 en las auditorías Chrome DevTools de móvil/escritorio, aunque LHCI no la expone.
- La modificación separada y autorizada de `image-actions.yml` requiere configurar y verificar el GitHub Environment `image-optimization` con reviewers/branch protection antes de habilitar o fusionar su ejecución.

## Estado

Completado — RPI-006. Pendientes externos documentados: acceso a Cloudflare/CrUX/INP y configuración del Environment `image-optimization`.
