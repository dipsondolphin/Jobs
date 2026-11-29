# Architecture

## 1. Principles

1. **Independently deployable services.** A crash, deploy or misconfiguration in one service must not
   take down the platform. The gateway degrades a single path; health aggregation shows which service.
2. **Data ownership.** Each service owns a PostgreSQL schema and its migration history. No cross-schema
   joins, ever.
3. **Eventual consistency where it is safe.** Search, dashboards and notifications are read models fed by
   events. The transactional path (apply, publish, pay) is synchronous and validated.
4. **Extractability.** Every service already has its own process, port, config, schema and Docker target,
   so extraction to a separate host or cluster is configuration, not a rewrite.

## 2. Service catalogue

| Service | Port | Owns | Emits | Consumes |
| --- | --- | --- | --- | --- |
| gateway | 4000 | nothing | — | — |
| identity | 4001 | users, sessions, MFA, tenants, roles, tokens | user.registered, user.password_reset_requested | — |
| employers | 4002 | organisations, verification, reviews | employer.registered, employer.verified, employer.updated | user.registered, job.published/closed/expired |
| jobs | 4003 | jobs, locations, skills, versions, company snapshots | job.created, job.published, job.updated, job.closed, job.expired | employer.verified/updated, application.submitted |
| search | 4004 | job_documents, popular_queries | — | job.published/updated/closed/expired, employer.updated |
| candidates | 4005 | profiles, experience, education, skills, documents | candidate.profile.completed | user.registered |
| ats | 4006 | applications, transitions, interviews, offers | application.submitted/shortlisted/rejected/hired, interview.scheduled, offer.created/accepted, employee.onboarding.requested | job.closed |
| universities | 4007 | institutions, programmes, cohorts, members | university.student.registered | offer.accepted |
| career | 4008 | passports, milestones, plans | student.career_passport.created | user.registered, application.submitted, interview.scheduled, offer.accepted |
| notifications | 4009 | notifications, email outbox, preferences | — | all user-facing events |
| billing | 4010 | pricing rules, quotes, subscriptions, invoices | subscription.activated, payment.completed/failed | job.published |
| bus | 4011 | events, subscribers, deliveries | — | outbox batches |

## 3. Event delivery guarantee

1. A state change writes to the service's own outbox table **inside the same transaction**.
2. A publisher loop claims rows with `FOR UPDATE SKIP LOCKED`, POSTs a signed batch to the bus.
3. The bus verifies the HMAC signature, deduplicates by event id, then fans out per subscriber pattern.
4. Delivery retries with exponential backoff; 12 failed attempts becomes a dead letter that can be replayed.
5. Consumers verify the signature and deduplicate through `consumed_events`.

Because the outbox lives in the owning service, **a bus outage delays integration but never blocks a
request**. This was verified: a job published while the search service was down was indexed automatically
once search came back, without operator intervention.

## 4. Failure isolation

- Gateway: per-request proxy; upstream failure returns `503 dependency_unavailable` for that path only.
- Circuit breakers in `kernel/client.ts` for synchronous service-to-service calls.
- Supervisor (`scripts/dev.mjs`) restarts only the exited process with bounded backoff.
- Readiness probes expose per-service database checks; the status page aggregates them.

## 5. Multi-tenancy

- `tenant_id` is present on tenant-scoped rows.
- `withTenant(db, tenantId, fn)` sets `app.tenant_id` transaction-locally so row-level security policies
  can be added per table without changing application code.
- Cache keys and object-storage paths are tenant-prefixed.
- Cross-tenant reads are impossible through the API because every handler filters by the principal's
  organisation or tenant claim.

## 6. Search

PostgreSQL is the initial engine: a generated `tsvector` column weighted title (A) → company/skills (B) →
description (C), GIN-indexed, queried with `websearch_to_tsquery` and ranked with `ts_rank_cd`.
Facets are computed with grouped counts over the same filtered predicate. The read model is fed only by
events. Meilisearch is an optional swap behind the same `/v1/search/*` contract.

## 7. Scale path

| Stage | Action |
| --- | --- |
| Launch | Single 4 vCPU / 4 GB host, embedded or single Postgres, all 12 processes |
| Early growth | Managed PostgreSQL, PgBouncer, separate search index |
| Regional | Read replicas, regional CDN, bus consumers per region |
| Global | Dedicated tenancy, NATS JetStream replacing the HTTP bus, sharded search |

The HTTP bus is deliberately replaceable: the outbox envelope and consumer contract stay identical.

## 8. Technology decisions

- **Node 24 + TypeScript** instead of Go: the environment had no Go toolchain; one language keeps
  contracts, SDK and services in sync. Service boundaries are language-agnostic.
- **Migration-first SQL** instead of generated ORM schema: explicit DDL, no drift, checksum enforcement.
- **PGlite** for development: genuine PostgreSQL 17 semantics, zero install; production uses PostgreSQL 17.
- **RS256 + JWKS** instead of shared HMAC: services verify tokens without holding the signing key and keep
  working during an identity outage thanks to cached JWKS.
