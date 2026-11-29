# Dexxa Jobs OS

**Global employment, recruitment, talent and career-development platform.**

Dexxa Jobs OS is a multi-tenant, event-driven, microservice platform covering job discovery, employer
recruitment operations, student career passports, university employability, salary and company
intelligence, billing and the DexxaByte ecosystem boundary.

This repository is a **running, tested vertical slice** of the full programme plus the complete Agile
control plane that tracks every remaining requirement. Nothing is silently dropped: every capability in
the master brief is recorded in [docs/FEATURE_REGISTER.md](docs/FEATURE_REGISTER.md) with a sprint, a
status and evidence.

---

## 1. What runs today

| Layer | Implementation | Status |
| --- | --- | --- |
| 14 independent processes (12 gateway services + gateway + bus) | Node 24 + TypeScript + Fastify 5 | Running, health-monitored |
| API gateway | Path routing, rate limiting, health aggregation, failure isolation | Running |
| Event backbone | Transactional outbox → signed bus → idempotent inbox, retries, dead letters | Running |
| Database | PostgreSQL per service (embedded PGlite in development) | Running, migration-managed |
| Auth | Argon2id, rotating refresh tokens, RS256 access tokens + JWKS, TOTP MFA, RBAC | Running |
| Web app | Next.js 15 App Router, server-rendered, design-token driven | Running |
| Candidate experience | Search, job detail, applications, career passport, notifications | Running |
| Employer experience | Organisation, verification, job posting, publishing, ATS pipeline | Running |
| Universities | Institution directory, programmes, cohorts, privacy-thresholded analytics | Running |
| Billing | Versioned pricing rules, tax, quotes, subscriptions, invoices, payment webhooks | Running |

### Verification

```bash
npm test            # 22 kernel unit/integration tests (node:test)
npm run smoke       # 29 end-to-end checks across the platform
```

Last recorded run: **22/22 unit tests**, **29/29 smoke checks**, **138/138 adversarial checks**.

---

## 2. Architecture in one paragraph

Each domain (identity, employers, jobs, search, candidates, ATS, universities, career, notifications,
billing) is a **separate OS process with its own database schema and its own migration history**. Services
never read each other's tables. State changes publish domain events through a **transactional outbox**;
the bus delivers them **at least once** with exponential backoff and dead-lettering; consumers deduplicate
through a per-service ledger. The gateway routes by path and returns `503 dependency_unavailable` only for
the affected service — everything else keeps serving. A supervisor restarts a crashed service in
isolation. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

```
Browser
  │
  ▼
Next.js web (3000) ──── server-side fetch ────┐
                                              ▼
                                   Gateway (4000) ── path router + health
     ┌────────┬────────┬────────┬────────┬────────┬────────┬────────┬────────┬────────┐
  identity employers  jobs   search candidates  ats  universities career notifications billing
   (4001)   (4002)   (4003)   (4004)   (4005)  (4006)   (4007)    (4008)    (4009)   (4010)
     └────────┴────────┴────────┴────────┴────────┴────────┴────────┴────────┴────────┘
                                   transactional outbox
                                              │
                                        Bus (4011) ── signed delivery, retries, DLQ
```

---

## 3. Quick start

Requirements: **Node.js 24+** (native TypeScript execution). No Docker, Postgres or Go required locally —
each service boots its own embedded PostgreSQL (PGlite) under `var/data/<service>`.

```bash
npm install
npm run dev                 # starts all 12 services + gateway under a supervisor
npm run dev:web             # in a second terminal: Next.js on http://localhost:3000
```

- Web: <http://localhost:3000>
- API index: <http://localhost:4000/api/v1/>
- OpenAPI (merged): <http://localhost:4000/api/v1/openapi.json>
- Health: <http://localhost:4000/api/v1/status>
- Design system: <http://localhost:3000/design-system>

First run: register an employer at `/register?kind=employer`. The organisation is provisioned
asynchronously by the employers service consuming `user.registered` — sign in again after a second to
receive the organisation claim in your access token.

### Production

```bash
docker compose --profile prod up -d --build
```

Set `DATABASE_URL` to PostgreSQL 17 and the services share the cluster but **never** the schema. See
[docs/DEPLOYMENT_GUIDE.md](docs/DEPLOYMENT_GUIDE.md).

---

## 4. Repository layout

```
packages/
  contracts/   Shared Zod schemas, enums, event names, DTOs
  kernel/      Config, IDs, errors, crypto, TOTP, DB, migrations, outbox, auth, RBAC,
               HTTP helpers, service factory, event consumer, storage
services/
  gateway/     Edge routing and health aggregation
  identity/    Accounts, sessions, MFA, tokens, tenancy, roles
  employers/   Organisations, verification, branding, company reviews
  jobs/        Requisitions, postings, lifecycle, versioning, expiry
  search/      Read model, full-text index, facets, autocomplete
  candidates/  Profiles, experience, education, skills, documents, discoverability
  ats/         Applications, pipeline transitions, interviews, offers
  universities/Institutions, programmes, cohorts, employability analytics
  career/      Career passport, readiness milestones, plans, sharing
  notifications/ In-app inbox, email outbox, preferences
  billing/     Pricing rules, quotes, subscriptions, invoices, payments
  bus/         Event relay, subscriptions, retries, dead letters
apps/web/      Next.js 15 public site + candidate and employer workspaces
scripts/       dev supervisor, end-to-end smoke test
infra/         Docker, Coolify, Cloudflare, backup, monitoring
docs/          Agile control plane and engineering documentation
```

---

## 5. Engineering standards

- TypeScript strict mode; no `any` in domain paths except at explicit boundaries.
- Zod validation on every request body, query and parameter set.
- RFC 9457 problem+json errors with a correlation id on every response.
- Append-only audit log per service; no application code updates or deletes it.
- Forward-only, checksum-verified migrations; editing an applied migration fails startup.
- Secrets via environment only; the repository ships development defaults and refuses to boot in
  production without keys (see SECURITY.md).
- WCAG 2.2 AA targets, keyboard navigation, reduced-motion support, light/dark/system themes.

## 6. Documentation map

| Document | Purpose |
| --- | --- |
| [CLAUDE.md](CLAUDE.md) | Agent operating contract for this repository |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Service map, data ownership, event catalogue, scaling |
| [docs/SPRINT_PLAN.md](docs/SPRINT_PLAN.md) | 45 sprints, objectives, exit criteria, status |
| [docs/FEATURE_REGISTER.md](docs/FEATURE_REGISTER.md) | Sprint-oriented capability tracking |
| [docs/MASTER_FEATURE_REGISTER.md](docs/MASTER_FEATURE_REGISTER.md) | **Audited 69-module verdicts (YES/PARTIAL/NO)** |
| [docs/feature-register.json](docs/feature-register.json) | Machine-readable audit register |
| [docs/FEATURE_GAP_ANALYSIS.md](docs/FEATURE_GAP_ANALYSIS.md) | Missing modules and build order |
| [docs/RELEASE_READINESS.md](docs/RELEASE_READINESS.md) | **Certification: NOT RELEASE READY** |
| [docs/DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md) | Tables per service schema |
| [docs/API_CONTRACTS.md](docs/API_CONTRACTS.md) | Endpoint catalogue and conventions |
| [docs/SECURITY_CONTROLS.md](docs/SECURITY_CONTROLS.md) | OWASP/ASVS mapping and controls |
| [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) | Tokens, components, accessibility rules |
| [docs/DEPLOYMENT_GUIDE.md](docs/DEPLOYMENT_GUIDE.md) | Install, upgrade, rollback, recovery |
| [docs/PROJECT_STATE.md](docs/PROJECT_STATE.md) | What is done, what is next, known gaps |
| [docs/TEST_REGISTER.md](docs/TEST_REGISTER.md) | Test inventory and last results |
| [docs/KNOWN_ISSUES.md](docs/KNOWN_ISSUES.md) | Honest gap list |
| [docs/DECISION_LOG.md](docs/DECISION_LOG.md) | Architecture decisions and rationale |
