# Database schema

One PostgreSQL cluster; **one schema per service**, owned exclusively by that service. Local development
runs one embedded PostgreSQL (PGlite) instance per service, so isolation is structural rather than
conventional.

Every schema additionally owns: `outbox_events`, `idempotency_keys`, `audit_log`, `consumed_events`
and `_migrations`.

## identity

| Table | Purpose | Key constraints |
| --- | --- | --- |
| tenants | Organisation workspaces | slug unique |
| users | Accounts | email_normalized unique, FK tenant |
| user_roles | Role grants | PK (user_id, role) |
| sessions | Refresh token families | refresh_token_hash unique |
| mfa_factors | TOTP factors | one active factor per user (partial unique) |
| verification_tokens | Email/reset tokens | token_hash unique, expires_at |
| login_attempts | Brute-force evidence | indexed by email + time |
| api_keys | Partner keys | key_hash unique |

## employers

| Table | Purpose |
| --- | --- |
| organisations | Employer profile, branding, verification status, aggregates |
| org_units | Departments/business units (self-referencing) |
| employer_verifications | Evidence and decisions with reviewer and expiry |
| company_reviews | Anonymous reviews with moderation state |

## jobs

| Table | Purpose |
| --- | --- |
| jobs | Posting, compensation, lifecycle, counters, version |
| job_locations | Multi-location and remote scope |
| job_skills | Normalised skill tags |
| job_versions | Immutable snapshot per edit |
| company_snapshots | Local read-only copy of employer identity (event-fed) |

## search

| Table | Purpose |
| --- | --- |
| job_documents | Denormalised read model with generated `search_vector` (GIN) |
| popular_queries | Trending searches |

## candidates

profiles, experiences, educations, skills, documents, preferences — profile visibility defaults to
`recruiters`; public listing requires `visibility = 'public'` and `open_to_work`.

## ats

| Table | Purpose |
| --- | --- |
| applications | One row per candidate per job (unique) |
| application_status_history | Append-only transition log |
| interviews | Schedule, mode, provider, scorecard |
| offers | Compensation, status, response timestamp |

## universities

institutions, programmes, cohorts, cohort_members. Statistics are suppressed below five graduates.

## career

passports (readiness, share token), milestones (weighted), career_plans.

## notifications

notifications, email_outbox, preferences.

## billing

pricing_rules (versioned, effective-dated, tax rate), promotions, quotes, subscriptions, invoices.

## bus

events, subscribers, deliveries (status, attempts, backoff, dead letters).

## Indexing rules

- Every foreign key has an index on the child column.
- Tenant-scoped tables index `(tenant_id, created_at DESC)`.
- Partial indexes are used for pending outbox rows and unread notifications.
- Search uses GIN on `tsvector`; no sequential scans on the public job path.
- Connections set `statement_timeout` (15s default) and application name per service.
