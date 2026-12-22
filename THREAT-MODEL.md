# Repository Threat Model

This document describes the security-relevant product surfaces and trust assumptions for the
`yunielacosta.com` monorepo. It is repository-wide threat-model context for future reviews, not a
report of confirmed vulnerabilities. `SECURITY.md` remains the separate vulnerability disclosure
policy.

## 1. Repository at a Glance

This pnpm monorepo contains two Astro sites and a Hono API deployed on Cloudflare. The portfolio
and blog are built as static sites and published through Cloudflare Pages. The blog imports
published articles from Notion during build; the API is a Cloudflare Worker that accepts public
contact and newsletter submissions and forwards them to n8n integrations. The portfolio also
contains a Sveltia CMS admin page configured to edit repository content through GitHub.

Primary shipped surfaces:

- **Portfolio:** public Astro site and `/admin` CMS entry point (`apps/portfolio/`,
  `apps/portfolio/src/pages/admin.astro`).
- **Blog:** public static Astro site whose Notion loader selects published, ready-to-publish
  articles (`apps/blog/astro.config.mjs`, `apps/blog/src/lib/notion/notion-config.ts`).
- **API:** public Worker endpoints `POST /api/contact` and `POST /api/newsletter`
  (`apps/api/src/index.ts`).
- **Publishing path:** GitHub Actions builds and deploys sites and Worker to Cloudflare using
  environment secrets (`.github/workflows/deploy-portfolio.yml`,
  `.github/workflows/deploy-blog.yml`, `.github/workflows/deploy-api.yml`).

There is no repository evidence of end-user accounts, tenant data, or a product database. Test and
fixture code, documentation, generated type declarations, and local-only developer utilities are
not standalone runtime surfaces. Build scripts, generated CSP hashes, and CI configuration remain
in scope when they affect shipped output or handle deployment credentials.

## 2. Assets and Privileges

- **Deployment authority:** GitHub repository write/merge permissions, GitHub Actions repository- or
  environment-level secrets, Cloudflare account/API tokens, and the ability to publish Pages sites
  or update the API.
- **Content publishing authority:** the Notion token and database/platform identifiers used for
  blog builds, plus GitHub access used by the CMS to edit repository content.
- **Integration credentials:** `HCAPTCHA_SECRET_KEY`, `WEBHOOK_AUTH_TOKEN`, and
  `WEBHOOK_FORM_TOKEN_ID` used by the Worker (`apps/api/src/types.ts`,
  `apps/api/wrangler.jsonc`).
- **Visitor-submitted information:** contact name, email, subject, and message; newsletter email.
  The Worker forwards these fields to configured n8n integrations
  (`apps/api/src/endpoints/contact-handler.ts`,
  `apps/api/src/endpoints/newsletter-handler.ts`).
- **Published content and site integrity:** portfolio data and media, Notion articles and taxonomy,
  generated static pages, client-side scripts, CSP hashes, and deployment artifacts.
- **Service availability and reputation:** public site availability, API capacity, and the ability
  to prevent form endpoints from being used for spam or unauthorized downstream submissions.

## 3. Trust Boundaries

- `public_web: internet visitor → Cloudflare Pages sites` — visitors can request public content and
  load browser scripts; the portfolio and blog set CSP and other response headers
  (`apps/portfolio/functions/_middleware.ts`, `apps/blog/functions/_middleware.ts`,
  `apps/portfolio/public/_headers`).
- `public_api: internet client → Cloudflare Worker` — requests reach the public contact and
  newsletter routes. CORS uses `ALLOWED_ORIGINS`; it controls browser cross-origin access and is
  not caller authentication (`apps/api/src/index.ts:135-211`).
- `form_abuse: public form request → hCaptcha verification and rate limiter` — request fields,
  client IP, and hCaptcha token are untrusted until checked by server-side validation, hCaptcha,
  and endpoint rate limiting (`apps/api/src/index.ts:11-43,213-298`,
  `apps/api/src/utils/hcaptcha.ts`).
- `api_to_captcha: Worker → hCaptcha service` — the Worker sends the visitor token and server-side
  secret to `https://hcaptcha.com/siteverify` (`apps/api/src/utils/hcaptcha.ts:81-100`).
- `api_to_contact_workflow: Worker → n8n contact service` — contact data crosses to the configured
  Cloudflare VPC service using webhook credentials (`apps/api/src/endpoints/contact-handler.ts:94-107`,
  `apps/api/wrangler.jsonc:33-37`).
- `api_to_newsletter_workflow: Worker → configured newsletter webhook` — newsletter data and
  webhook credentials are sent to `NEWSLETTER_WEBHOOK_URL` (`apps/api/src/endpoints/newsletter-handler.ts:90-102`,
  `apps/api/wrangler.jsonc:45-52`).
- `notion_to_build: Notion workspace/API → trusted build → public blog` — Notion records and linked
  media become static public pages. The loader filters for the configured platform, Article type,
  Ready status, published flag, and schedule date; the content pipeline applies HTML sanitization
  (`apps/blog/src/lib/notion/notion-config.ts:47-72`,
  `apps/blog/src/content.config.ts:44-110`,
  `packages/shared/src/utils/markdown.ts:86-120`).
- `cms_to_repository: CMS editor/browser → Sveltia auth service → GitHub repository` — CMS users
  with effective GitHub permissions can create or change content on the configured repository and
  branch (`apps/portfolio/src/pages/admin.astro:81-84`,
  `apps/portfolio/public/admin/config.yml:6-12`). Authentication and authorization are provided in
  part by external GitHub and Sveltia services and must be verified in their deployment settings.
- `source_to_release: GitHub refs and Actions → Cloudflare deployment` — workflow code, dependency
  inputs, build outputs, and privileged deployment credentials determine what is published
  (`.github/workflows/deploy-portfolio.yml`, `.github/workflows/deploy-blog.yml`,
  `.github/workflows/deploy-api.yml`).
- `operator_to_runtime: maintainer configuration → build and deployed bindings` — Notion,
  hCaptcha, webhook, CORS, rate-limit, and Cloudflare settings are trusted operator inputs; they
  must not be derived from visitor-controlled values.

## 4. Attacker-Controlled Inputs

- **Contact JSON body** (`POST /api/contact`): `name`, `email`, `subject`, `message`,
  `hcaptchaToken`, and honeypot `_gotcha`. The route schema checks required strings and email
  format; the handler verifies hCaptcha, checks the honeypot, rate-limits by client IP, then sends
  only the contact fields to the configured integration (`apps/api/src/index.ts:11-29,213-298`,
  `apps/api/src/endpoints/contact-handler.ts:27-40,69-107`).
- **Newsletter JSON body** (`POST /api/newsletter`): `email`, `hcaptchaToken`, and `_gotcha`.
  The route validates the email and required fields; server-side hCaptcha verification and the
  endpoint rate limiter guard the downstream subscription (`apps/api/src/index.ts:31-43,213-298`,
  `apps/api/src/endpoints/newsletter-handler.ts:30-42,65-102`).
- **HTTP headers and request metadata:** `Origin`, method, content type, `CF-Connecting-IP`, and
  `X-Forwarded-For`. The origin allowlist controls CORS response headers; only `CF-Connecting-IP`
  keys rate-limit entries, and `X-Forwarded-For` is ignored. The Cloudflare edge must supply the
  trusted client IP (`apps/api/src/index.ts:126-129,135-211,223-298`).
- **hCaptcha tokens and verification responses:** tokens arrive from browsers; the Worker submits
  them to hCaptcha and checks the response. When expected hostnames are configured, the returned
  hostname is also checked (`apps/api/src/utils/hcaptcha.ts:60-65,113-139`).
- **Notion article content and metadata:** titles, body blocks, links, images, identifiers,
  taxonomy, and publication fields can affect generated public pages. The loader filters records,
  the content schema validates structured fields, the rehype sanitizer removes event attributes
  and dangerous URL schemes, and CSP is applied at request time
  (`apps/blog/src/lib/notion/notion-config.ts:47-72`,
  `apps/blog/src/content.config.ts`, `packages/shared/src/utils/markdown.ts:91-120`,
  `apps/blog/functions/_middleware.ts:12-30,60-69`). Notion editors are therefore privileged
  content publishers, not anonymous visitors.
- **CMS content and media fields:** CMS edits can change structured data, article content, URLs,
  and media committed to the repository. The configuration targets GitHub repository
  `yacosta738/yacosta738.github.io`, branch `main`, and uses editorial workflow; effective access
  depends on the external authentication service and GitHub permissions
  (`apps/portfolio/public/admin/config.yml:6-12,20-22`).
- **Remote image URLs:** content can refer to remote images that the Astro build processes. The
  blog config lists permitted remote image host patterns; changes to those patterns are trusted
  build configuration (`apps/blog/astro.config.mjs:47-71`).
- **Source changes and deployment selections:** pull-request code, dependency versions, workflow
  changes, Git refs, and `workflow_dispatch` environment choices influence build/deploy behavior.
  The current local guards and hosted GitHub settings are recorded in Section 8
  (`.github/workflows/deploy-portfolio.yml`, `.github/workflows/deploy-blog.yml`,
  `.github/workflows/deploy-api.yml`).
- **Operator-managed configuration:** Worker destination URLs, allowed origins, secrets, Notion
  database IDs, CMS auth-service URL, and Cloudflare bindings are privileged inputs. They require
  controlled access outside the request path (`apps/api/wrangler.jsonc`,
  `apps/portfolio/public/admin/config.yml:6-12`, `.github/workflows/deploy-blog.yml:51-68`).

## 5. Security Invariants

The repository and its deployment process MUST preserve these properties:

- Visitor-controlled form values cannot select webhook destinations, set integration credentials,
  or add privileged headers. Only trusted deployment configuration selects these values.
- Contact and newsletter requests cannot trigger downstream side effects unless server-side
  schema validation and hCaptcha verification succeed; rate limiting remains an abuse control,
  not an authorization mechanism.
- CORS and honeypot behavior are not treated as authentication. Direct clients that do not enforce
  browser CORS remain part of the threat model.
- hCaptcha, webhook, Notion, GitHub, and Cloudflare credentials never enter public HTML, static
  artifacts, client bundles, request-controlled responses, or logs.
- Contact and newsletter payloads contain only the fields required by their integrations; failures
  and third-party responses do not disclose secrets or unrelated visitor data.
- Notion and CMS content cannot introduce executable script, event handlers, or dangerous URL
  schemes into public pages. Changes to content rendering, sanitizer behavior, CSP, or generated
  hashes preserve this invariant.
- Only users authorized by GitHub/CMS access controls can publish repository content. Only
  approved source and workflow changes can access production deployment credentials or update
  production artifacts.
- External API responses, Notion data, image URLs, and CI artifacts are treated as untrusted until
  validated for their intended use.
- Rate limiting and input handling bound the cost and side effects of public endpoint requests.

## 6. Repository-Wide Failure Modes

- **Public form abuse:** bypassed or ineffective hCaptcha/rate limiting could produce spam,
  unauthorized downstream actions, excessive third-party calls, or loss of API availability.
- **Credential exposure:** leakage of Cloudflare, GitHub, Notion, hCaptcha, or webhook credentials
  could permit site/API modification, content access, or unauthorized integration use.
- **Content-to-script injection:** unsafe Notion or CMS content, a sanitizer regression, or an
  overly permissive CSP could execute script for site visitors and expose visitor data or
  compromise site integrity.
- **Unauthorized publishing:** compromise or misconfiguration of CMS/GitHub permissions,
  protected branches, workflow approvals, or deployment environments could alter public content
  or publish attacker-controlled code.
- **Build and dependency supply-chain compromise:** malicious source, workflow, action, package,
  or generated artifact changes could exfiltrate build secrets or alter production sites and the
  Worker.
- **Integration misuse or data disclosure:** incorrect destination configuration, weak webhook
  authorization, unsafe logging, or untrusted response handling could expose visitor submissions
  or misuse the n8n workflows.
- **Server-side request and content-fetch risks:** changes that let untrusted form or content data
  control outbound URLs could expose internal services or build infrastructure; current webhook
  destinations are operator-configured and the blog image hosts are configured in Astro.
- **Availability and integrity loss:** abuse of public endpoints, compromised content sources,
  invalid build inputs, or deployment misconfiguration could disrupt sites, remove expected blog
  content, or publish incorrect assets.

## 7. Out-of-Scope Surfaces

- Tests, fixtures, and mock services are excluded as runtime surfaces unless a build or deployment
  workflow consumes them in a privileged way.
- Generated type declarations and local development servers are not production services. Generated
  CSP hash files are in scope as inputs to the deployed middleware and must be reviewed with their
  generator.
- Documentation, screenshots, and examples are not product runtime surfaces unless copied into a
  shipped page or executable workflow.
- The internal security of GitHub, Cloudflare, Notion, hCaptcha, Sveltia CMS/auth, n8n, and their
  hosting providers is outside this repository's control. Their integration boundaries, credentials,
  and configuration remain in scope.
- Social engineering and physical access are outside the technical scope of this repository model.

## 8. Estado de verificación y preguntas abiertas (2026-12-22)

- **API y Cloudflare — verificación parcial:** Wrangler confirma que existe el namespace
  `RATE_LIMIT_KV` con ID `03a6fcbd155e4cf2a34fa31d49a6f290`, igual al de `apps/api/wrangler.jsonc`.
  La lista de secretos del Worker muestra los nombres esperados, pero no se leyeron valores. La
  lista de despliegues muestra una versión activa el 22 de diciembre de 2026, pero no expone sus
  bindings ni rutas. Las consultas DNS a `api.yacosta.dev` desde esta sesión no devolvieron una
  dirección; por eso no se pudo comprobar el estado público de `/` ni `/doc`, ni la asociación del
  KV en cada ambiente. Las pruebas locales sí confirman que `APP_ENV=production` oculta Swagger y
  que el API responde `503` si falta KV; estos cambios no se desplegaron.
- **IP de cliente — parcialmente mitigado, origen pendiente:** el rate limiter ahora usa únicamente
  `CF-Connecting-IP`; si falta, agrupa la solicitud bajo `unknown` y no confía en
  `X-Forwarded-For`. La procedencia del encabezado y la existencia de rutas directas al Worker aún
  requieren verificación en Cloudflare.
- **GitHub Actions — configuración externa confirmada:** el permiso predeterminado del `GITHUB_TOKEN`
  es `write` y puede aprobar revisiones; el repositorio permite todas las acciones. Los workflows
  actuales declaran permisos a nivel de workflow o job, y las acciones externas auditadas están
  fijadas por SHA. Los secretos de Notion, Cloudflare y las integraciones aparecen a nivel de
  repositorio; no se consultaron sus valores ni el alcance de los tokens.
- **`main` — protegida con bypass:** el ruleset activo `Main Branch` exige una aprobación, revisión
  de CODEOWNERS, aprobación del último push, resolución de hilos, commits lineales y firmados, y el
  check estricto `📋 Final Report`. También permite bypass por un rol del repositorio. La protección
  de rama heredada no aplica enforcement a administradores.
- **Ambientes de despliegue — brecha confirmada:** `production`, `preview` y
  `yap-portfolio (Production)` no tienen revisores, reglas de protección ni política de ramas; sus
  listas de secretos de ambiente están vacías. El ambiente `staging` no existe; se retiró la opción
  falsa del workflow API porque siempre desplegaba el Worker de producción. Todos los dispatches de
  despliegue ahora requieren `main`; los deploys de blog y portfolio dirigen `preview` a una rama de
  Pages explícita, no a la ref de origen. Esto bloquea previews desde refs no principales. Producción
  no añade una aprobación separada y los tokens Cloudflare continúan a nivel del repositorio; su
  alcance no se pudo comprobar.
- **Notion, Sveltia, hCaptcha y n8n — pendientes de acceso operativo:** el repositorio confirma los
  nombres de credenciales, los destinos configurados y la lista de orígenes, pero no permite
  comprobar el alcance del token de Notion, los permisos efectivos del OAuth de Sveltia, los
  dominios autorizados en hCaptcha ni la autenticación y retención de n8n. La documentación oficial
  de Sveltia indica que [`local_backend`](https://sveltiacms.app/docs/migration/netlify-decap-cms) se
  ignora; se retiró esa opción heredada de la configuración del CMS.
- **Imágenes del blog — allowlist acotada, cobertura parcial:** los fixtures locales contienen
  ejemplos de Notion S3 en `us-west-2` y `eu-central-1`, que se mantienen como hosts exactos. Se
  eliminó `**.amazonaws.com`; el build de validación no cargó artículos Notion, así que los medios
  usados en producción requieren una comprobación con contenido real.
- **Acción pendiente del responsable del repositorio:** revisar el permiso predeterminado de Actions,
  la aprobación de revisiones por `GITHUB_TOKEN`, el bypass del ruleset, los checks obligatorios, las
  aprobaciones de `production`, el traslado de credenciales a ambientes protegidos y los scopes
  separados para los despliegues de preview. No se cambiaron estos settings remotos ni se desplegó
  el Worker.
