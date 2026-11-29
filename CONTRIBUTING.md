# Contributing

1. Read [CLAUDE.md](CLAUDE.md) and [docs/CURRENT_SPRINT.md](docs/CURRENT_SPRINT.md).
2. Branch from `main`: `feat/<sprint>-<slug>`.
3. Keep services independent: no cross-service imports or cross-schema queries.
4. Add or update tests. Run `npm test` and `npm run smoke` locally.
5. Update the feature register, sprint plan and project state in the same pull request.
6. Use conventional commits: `feat(jobs): publish validation`.
7. A pull request is mergeable only when CI is green and the definition of done in CLAUDE.md is satisfied.

## Code style

- Strict TypeScript, explicit return types on exported functions.
- Zod at boundaries; no unvalidated `req.body`.
- Errors through `AppError`; never leak internal messages.
- Log with structured fields; never log secrets.
- Prefer composition in the kernel over duplication in services.
