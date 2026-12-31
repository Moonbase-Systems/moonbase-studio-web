# Project Context — moonbase-studio-web

For the folder map, feature index and data flows see [README.md](./README.md).

## Overview

`moonbase-studio-web` is the editor of a Moonbase project. It is a **Nuxt 4** SSR application written in **TypeScript**, using **Tailwind CSS** for styling and a custom **moonbase-core** Nuxt layer for shared UI components and design tokens.

The editor owns the document: scenes, sources, layers, and save/load. A separate local app, Moonbase Bridge (complete on Windows, partial on Linux), renders Program Output and publishes RTMP. The automatic director runs in Bridge; Studio edits the virtual studio it reads (ADR-013). Domain rules are in [architecture/decisions.md](./architecture/decisions.md) (ADR-010). Do not implement FFmpeg, device capture, or the director inside this repository.

The app is deployed at https://app.moonbasestudio.pl from `main`. The default locale is **Polish (pl)**, with English (en) support as well.

---

## Tech Stack

| Area                 | Technology                                                                 |
| -------------------- | -------------------------------------------------------------------------- |
| Framework            | Nuxt 4 (`nuxt ^4.3.1`)                                                     |
| Language             | TypeScript (strict mode)                                                   |
| Styling              | Tailwind CSS + custom design tokens                                        |
| Component library    | Custom (via `moonbase-core`) + `reka-ui`                                   |
| State management     | Pinia; `pinia-plugin-persistedstate` keeps only the login in cookies       |
| Editor canvas        | PixiJS 8 (`infrastructure/pixi/`)                                          |
| Studio plan          | Three.js, pinned to an exact version (`infrastructure/three/`)             |
| Tests                | Vitest, node environment                                                   |
| Form handling        | VeeValidate + Zod                                                          |
| Routing              | `vue-router` + `nuxt-typed-router`                                         |
| Internationalisation | `@nuxtjs/i18n` (strategy: `no_prefix`, `pl` and `en`)                      |
| HTTP client          | `$fetch` (via custom `$api` plugin)                                        |
| Icons                | `@nuxt/icon` with `@iconify-json/material-symbols` and `@iconify-json/mdi` |
| Images               | `@nuxt/image`                                                              |
| Security             | `nuxt-security` (enabled in non-dev environments)                          |
| Package manager      | pnpm                                                                       |
| Linting              | ESLint + Stylelint + Prettier                                              |
| Git hooks            | Husky + lint-staged + commitlint (Conventional Commits)                    |

---

## Project Structure

```
moonbase-studio-web/
├── app/                        # Main application code
│   ├── assets/                 # Static assets
│   ├── components/
│   │   └── layout/
│   │       └── DefaultLayout.vue
│   ├── composables/
│   │   └── useResponsiveI18n.ts
│   ├── constants/
│   │   └── ssr-width.ts        # SSR width hint (1920px)
│   ├── layouts/
│   │   ├── default.vue         # Wraps DefaultLayout (used by the dev pages)
│   │   └── studio.vue          # Full-height shell of the editor
│   ├── pages/
│   │   └── index.vue           # Studio workspace; the old /app redirects here
│   ├── utils/
│   │   └── index.ts            # Re-exports cn() from core layer
│   └── app.vue                 # Root component (provideSSRWidth)
├── config/                     # Build-time config
│   ├── constants.ts            # IS_DEV, CORE_LAYER_PATH, COOKIE_MAX_AGE_DAYS
│   ├── config.utils.ts         # getFilesForLocale() helper
│   ├── security.ts             # CSP and headers (production only)
│   └── index.ts
├── i18n/
│   └── locales/
│       ├── pl/                 # Polish translations (default)
│       └── en/                 # English translations
├── layers/
│   ├── auth/                   # Authentication logic layer (no UI/pages yet)
│   │   ├── app/
│   │   │   ├── composables/    # useLogin.ts, useRegister.ts, useAuthRedirects.ts
│   │   │   ├── middleware/     # auth.global.ts, guest-only.global.ts
│   │   │   ├── models/         # auth-api.domain.ts, user-session.domain.ts, user.domain.ts
│   │   │   ├── schemas/        # Zod schemas (index.ts)
│   │   │   ├── services/       # auth.service.ts
│   │   │   └── store/          # user-session.store.ts (Pinia)
│   │   └── nuxt.config.ts
│   ├── studio/                 # The product. Its folders are described in README.md
│   │   ├── app/
│   │   ├── server/             # GET /bridge-release.json (ADR-014)
│   │   └── nuxt.config.ts
│   └── core/                   # Application-level core layer
│       ├── app/
│       │   ├── composables/    # useApi.ts
│       │   ├── constants/      # async-data-keys.ts, public-site.ts, store-keys.ts
│       │   ├── models/         # base-response.domain.ts
│       │   ├── plugins/        # api.ts ($api plugin)
│       │   └── utils/          # icons.ts (semantic icon mapping)
│       └── server/
│           └── api/
│               └── [...path].ts  # API proxy to backend
├── scripts/                    # Bridge types, audio golden files
├── docs/                       # Overview, requirements and plan in Polish
├── .ai/docs/
│   ├── architecture/           # Studio domain architecture
│   └── requirements/           # User stories
├── nuxt.config.ts
├── tailwind.config.ts
└── package.json
```

Studio domain architecture: see [architecture/overview.md](./architecture/overview.md).

---

## Core Layer (`moonbase-core`)

A separate Nuxt layer (external repo: `github:Moonbase-Systems/moonbase-core`) that provides:

- **Shared UI components**: the `Base*` set of the Orbit design system, for example `BaseFrame`, `BaseTransportControl`, `BaseScrubField`, `BaseLevelMeter` (`app/components/base/` in that repository)
- **Design tokens**: CSS custom properties for colors, two themes, dark and light, picked by `data-theme` on `<html>` (`.theme-dark` / `.theme-light` for one part of a page)
- **Tailwind config extension**: Custom spacing, font sizes, colors, border radii, transition durations
- **Global CSS**: `base.css` (fade transitions), `tailwind.css`, `tokens.css`
- **Utilities**: `cn()` (clsx + tailwind-merge with custom font-size groups), `getSemanticIconName()`

In development, resolved from the local path (`../moonbase-core` or `CORE_LAYER_PATH` env), next to this repository, not inside it. In production and in CI, pulled from GitHub (`NUXT_LAYER_GITHUB_TOKEN`) at the commit named in `config/constants.ts`.

To take a newer Core: set `CORE_LAYER_COMMIT` in `config/constants.ts` to the full SHA of a commit on `main` of `moonbase-core`, in a separate pull request.

---

## API Communication

All HTTP requests go through a **server-side proxy** (`/api/[...path].ts`) that forwards to the backend (`API_BASE_URL` env). On the client, `$api` is a `$fetch` instance pointing at `/api`.

Environment variables:

- `API_BASE_URL` — private, server-side backend URL
- `PUBLIC_API_BASE_URL` — public, defaults to `/api`
- `PUBLIC_SITE_BASE_URL` — public site base URL
- `ENVIRONMENT` — `development` | `production`
- `CORE_LAYER_PATH` — override for core layer path in dev
- `PUBLIC_BRIDGE_URL` — address of Bridge, default `http://127.0.0.1:9473`. Read at build time, because the security headers name it
- `PUBLIC_BRIDGE_DOWNLOAD_URL` — optional https override of the "Download Bridge" link (ADR-014)
- `NUXT_LAYER_GITHUB_TOKEN` — read access to the Core repository for a production build

Bridge is not behind this proxy. The browser talks to it directly over WebSocket and HTTP on the loopback address.

---

## Authentication Flow

1. The `auth.global` middleware runs on routes with `meta.auth === true` or `requiredPermissions`.
2. If the user is **authenticated**, `useAuthRedirects` checks `requiredPermissions` in route meta — aborts if insufficient.
3. If the user is **unauthenticated** and the route requires auth, redirects to `/`.
4. The `guest-only.global` middleware redirects authenticated users away from guest-only routes (`meta.guestOnly === true`).
5. On login, the `useLogin` composable calls `auth.service → /auth/login`, then `/auth/me`, and stores the result in `useUserSessionStore` (persisted in cookies, 30 days).
6. On 401 responses, the `$api` plugin clears the session store and redirects to `/`.

---

## Internationalisation

- All user-facing strings must be in i18n files under `i18n/locales/{locale}/`.
- Files are auto-discovered per locale via `getFilesForLocale()`.
- The language follows the browser: Polish or English, English for any other. A choice in Options → Appearance wins and stays in the cookie `moonbase-language` (`useLanguage()`, `layers/core/app/constants/language.ts`). The server reads both, so the first picture is already in the right language.
- The `useResponsiveI18n` composable provides `tResponsive(key)` — falls back to `{key}.mobile` on small screens.
- Validation error messages in Zod schemas use i18n keys (e.g. `'auth.validation.emailRequired'`), translated at render time in components.
