# PaqWing

- Keep one TanStack Start app on Cloudflare Workers with D1 and private R2.
- Keep the Worker name `paqwing`, the principal secret `PAQWING_API_KEY`, and wire fields in `snake_case`.
- Keep English and Simplified Chinese product copy and repository docs in sync.
- Use pnpm and strict TypeScript. Commit generated route trees, migrations and lockfiles through their generators.
- Use local bindings and isolated fixtures for verification. Keep personal data and credentials out of the repository.
- Run `pnpm verify` before integration. Cloudflare deployments and production migrations require authorization.
