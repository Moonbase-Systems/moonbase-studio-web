# Moonbase Studio Web

## Nuxt Moonbase Studio Web application

## Public site

The public site is a second Nuxt root in `landing/`. It extends only `moonbase-core` and is generated to static files.

- `pnpm landing:dev` starts it on port 3001 (add `--port <n>` to change it).
- `pnpm landing:generate` writes the site to `landing/.output/public`.
- `pnpm landing:preview` serves the generated site.
- `pnpm landing:typecheck` checks its types. `pnpm typecheck` does not cover `landing/`.

The `.env` from the repository root is passed to the site with `--dotenv ../.env`.
