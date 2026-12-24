# PaqWing

- Keep one TanStack Start application on Cloudflare Workers, D1 and private R2.
  Read [the implementation notes](docs/implementation.md) before changing the architecture.
- Keep the Worker name `paqwing`, binding names (`DB`, `FILES`, `REQUEST_LIMIT`),
  the principal secret `PAQWING_API_KEY`, and wire/database fields in `snake_case`.
- Support English and Simplified Chinese, keyboard navigation, narrow screens,
  system/light/dark themes and reduced motion. Keep product copy and docs bilingual.
- Use pnpm, strict TypeScript, Drizzle migrations and local Cloudflare bindings.
  Leave generated route trees, Drizzle snapshots and `pnpm-lock.yaml` to their generators.
- Keep personal data, resource IDs and credentials out of the repository, fixtures and CI artifacts.
- Deployments, remote migrations, Git pushes and domain changes require explicit authorization.

## Styling

- Prefer Tailwind utilities in JSX for layout, spacing, typography, states and responsive behavior.
  Reuse [theme tokens](src/styles/theme.css) and [base variables](src/styles/base.css) for colors,
  fonts, radii, shadows and motion timings.
- Use BEM for custom component classes (`block`, `block__element`, `block--modifier`) in
  [controls.css](src/styles/controls.css) and [workbench.css](src/styles/workbench.css).
- Opt into spatial/keyframe motion inside `@media (prefers-reduced-motion: no-preference)` and
  never use `transition: all` or animate layout dimensions.

## Rolling updates

- Keep every commit on `main` deployable. A push can trigger Workers Builds and remote D1 migrations.
- Run `pnpm verify` and `pnpm test:e2e` before integrating code changes. For documentation-only
  changes check formatting and links.
- Identify builds by Git commit (`WORKERS_CI_COMMIT_SHA`). Skip manual version bumps and GitHub Releases;
  record user-visible changes by date in both changelogs.
- Append new migrations without editing applied SQL or snapshots, keep comments on every table,
  column and index, avoid database foreign keys or triggers, and keep the previous Worker compatible
  with migrated tables.

## Documentation

- When changing an interface, configuration or behavior, update the affected README,
  implementation notes, `/openapi.json`, `/llms.txt` and both languages in the same change.
  Link to the source of changing values instead of duplicating tables of constants.
