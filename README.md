# Welcome to my personal monorepo portfolio made with [Astro](https://astro.build)

[![Production deployment](https://img.shields.io/github/actions/workflow/status/yacosta738/yacosta738.github.io/deploy-production.yml?label=production%20deploy&style=flat-square)](https://github.com/yacosta738/yacosta738.github.io/actions)
[![CI pipeline](https://img.shields.io/github/actions/workflow/status/yacosta738/yacosta738.github.io/ci.yml?label=CI&style=flat-square)](https://github.com/yacosta738/yacosta738.github.io/actions/workflows/ci.yml)
[![Playwright E2E tests (manual)](https://img.shields.io/github/actions/workflow/status/yacosta738/yacosta738.github.io/playwright.yml?label=E2E%20manual&style=flat-square)](https://github.com/yacosta738/yacosta738.github.io/actions/workflows/playwright.yml)
![Website status](https://img.shields.io/website?url=https%3A%2F%2Fwww.yunielacosta.com%2F&style=flat-square)

## Production deployments

The [Deploy Production workflow](https://github.com/yacosta738/yacosta738.github.io/actions/workflows/deploy-production.yml) selects affected applications after a push to main (unrelated changes never reach the protected job), then requests one approval for their production build and deployment. Manual runs can select portfolio, blog, API, or all, only from main. Preview-only portfolio and blog workflows remain separate. The first consolidated production run conservatively selects all three applications, and refuses to deploy while an older production workflow is waiting or running. Finish or cancel superseded runs first; approve only the current main SHA. Subsequent push runs compare with the last successful consolidated push, so cancelled pending runs do not lose changes. A partial failure does not advance that baseline.

## Technologies

[![Astro](https://img.shields.io/badge/Astro-BC52EE?style=for-the-badge&logo=astro&logoColor=white)](https://astro.build/)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Hono](https://img.shields.io/badge/Hono-E36002?style=for-the-badge&logo=hono&logoColor=white)](https://hono.dev/)
[![Cloudflare](https://img.shields.io/badge/Cloudflare-F38020?style=for-the-badge&logo=cloudflare&logoColor=white)](https://www.cloudflare.com/)
[![pnpm](https://img.shields.io/badge/pnpm-F69220?style=for-the-badge&logo=pnpm&logoColor=white)](https://pnpm.io/)

[![Open in Gitpod](https://gitpod.io/button/open-in-gitpod.svg)](https://gitpod.io/#https://github.com/yacosta738/yacosta738.github.io)
[![Open with CodeSandbox](https://assets.codesandbox.io/github/button-edit-lime.svg)](https://codesandbox.io/p/github/yacosta738/yacosta738.github.io)
[![Open in Codeflow](https://developer.stackblitz.com/img/open_in_codeflow.svg)](https://pr.new/github.com/yacosta738/yacosta738.github.io)

![Screenshot of Yuniel Acosta's personal portfolio homepage](docs/images/yap-readme.png)
Welcome to my little corner of the internet! This is where I store all my achievements and
experiences after becoming a developer. From the first line of code I wrote to my most recent
projects, this portfolio serves as a record of my journey in this field.

In addition to showcasing my work, I also like to share my thoughts and insights through articles
that I write and publish here. Whether it's about the latest trends in technology or a personal
reflection on my growth as a developer, I hope you find something here that sparks your interest.

Thank you for taking the time to visit my portfolio. Feel free to explore and get in touch if you
have any questions or would like to collaborate on a project.

## :beers: My Social Links

:globe_with_meridians: [LinkedIn](https://www.linkedin.com/in/yacosta738/)
:globe_with_meridians: [Twitter](https://twitter.com/yacosta738)
:globe_with_meridians: [Portfolio & Blog](https://www.yunielacosta.com/)
:globe_with_meridians: [GitHub](https://github.com/yacosta738)
:globe_with_meridians: [Instagram](https://www.instagram.com/yacosta738)

## 🚀 Project Structure

This is a monorepo managed with pnpm workspaces. It contains multiple applications and shared
packages.

```markdown
.
├── apps/
│ ├── portfolio/ # Main portfolio website (Astro)
│ ├── blog/ # Personal blog (Astro)
│ └── api/ # Backend API (Cloudflare Workers + Hono)
├── packages/
│ └── shared/ # Shared logic, components, and types
├── docs/ # Project documentation
├── scripts/ # Helper scripts
├── specs/ # Project specifications
└── package.json # Root package.json
```

## 🧞 Commands

All commands are run from the root of the project using pnpm:

### Global Commands

| Command          | Action                                      |
| :--------------- | :------------------------------------------ |
| `pnpm install`   | Installs dependencies for all projects      |
| `pnpm run dev`   | Starts all applications in development mode |
| `pnpm run build` | Builds all applications                     |
| `pnpm run test`  | Runs all unit and E2E tests                 |
| `pnpm run lint`  | Lints the entire codebase with Biome        |
| `pnpm run check` | Runs type checks and linting for all apps   |

### App-Specific Commands

| App           | Command                | Action                   |
| :------------ | :--------------------- | :----------------------- |
| **Portfolio** | `pnpm dev:portfolio`   | Dev server for portfolio |
|               | `pnpm build:portfolio` | Build portfolio          |
| **Blog**      | `pnpm dev:blog`        | Dev server for blog      |
|               | `pnpm build:blog`      | Build blog               |
| **API**       | `pnpm dev:api`         | Dev server for API       |
|               | `pnpm build:api`       | Build API                |

![Alt](https://repobeats.axiom.co/api/embed/e814d9379628a6c98c24408834f6394ec8ea0c07.svg "Repobeats analytics image")
