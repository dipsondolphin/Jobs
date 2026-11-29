# Decision log

| ID | Date | Decision | Rationale | Consequences |
| --- | --- | --- | --- | --- |
| D-001 | 2026-11-29 | TypeScript services on Node 24, not Go | No Go toolchain in the environment; one language across contracts, services and web | Boundaries are enforced by process and schema, not language |
| D-002 | 2026-11-29 | Schema-per-service on one cluster | True ownership with a small operational footprint | Extraction to separate clusters later is configuration |
| D-003 | 2026-11-29 | PGlite for development, PostgreSQL 17 for production | Genuine PostgreSQL semantics with zero local install | Single connection locally; tests run serially |
| D-004 | 2026-11-29 | Migration-first SQL, checksum enforced | No ORM drift; explicit DDL; editing history fails loudly | Schema changes are additive files |
| D-005 | 2026-11-29 | Transactional outbox + HTTP bus | No broker to operate on a 4 GB host; bus outage cannot block requests | At-least-once delivery requires idempotent consumers |
| D-006 | 2026-11-29 | RS256 access tokens with JWKS | Services verify without holding the signing key; survives identity downtime | JWKS cache needs a sensible max-age |
| D-007 | 2026-11-29 | Opaque refresh tokens, hashed at rest, rotated | Reuse detection limits stolen-token damage | One extra round trip on refresh |
| D-008 | 2026-11-29 | PostgreSQL FTS before Meilisearch | Meets search needs at launch with zero extra services | Ranking quality is bounded; swap behind the same contract |
| D-009 | 2026-11-29 | httpOnly cookie + server-side action proxy in Next.js | Access tokens never reach JavaScript | Mutations route through Next.js route handlers |
| D-010 | 2026-11-29 | Generated `tsvector` column, not trigger-maintained | One less moving part, always consistent | Requires recomputation on upsert |
| D-011 | 2026-11-29 | AI disabled by default | No provider key; the platform must work without AI | Recommendation features are deferred |
| D-012 | 2026-11-29 | PGlite per service locally, one schema each in production | Local isolation mirrors production ownership | Two code paths in the database factory, tested together |
