# Changelog

## [0.1.0] — 2026-11-29

### Added

- Twelve independently deployable services: gateway, identity, employers, jobs, search, candidates, ATS,
  universities, career, notifications, billing, bus.
- Transactional outbox, signed event relay, retries, dead letters and idempotent consumers.
- Schema-per-service PostgreSQL migrations with checksum enforcement.
- Authentication with Argon2id, rotating refresh tokens, RS256 + JWKS and TOTP MFA.
- RBAC with 18 roles and a 35-permission catalogue.
- Job lifecycle with validation, publishing, expiry and version history.
- PostgreSQL full-text search read model with facets, autocomplete and trending queries.
- Candidate profiles, document upload with magic-byte validation, completeness scoring.
- ATS with guarded pipeline transitions, interviews and offers.
- University directory, cohorts and privacy-thresholded analytics.
- Career passport with weighted readiness milestones and share links.
- Notifications (in-app + email outbox) and preferences.
- Versioned pricing, quotes, subscriptions, invoices and payment webhook.
- Next.js web application with design tokens, dark mode, public site, candidate and employer workspaces.
- Documentation control plane, Docker artefacts, CI workflow, 22 unit tests and 29 end-to-end checks.

### Security

- Append-only audit logs, request correlation, rate limiting and secret redaction.
