# Project state

_Last updated: 2026-11-29 (session 1)._

## Delivered and verified in this session

- Monorepo with 12 independently runnable services, shared kernel and contracts.
- Schema-per-service PostgreSQL with checksum-verified migrations and shared infrastructure tables.
- Transactional outbox, signed event bus, retries, dead letters, idempotent consumers.
- Identity: Argon2id, rotating refresh sessions, RS256 + JWKS, TOTP MFA, RBAC, audit.
- Employers: event-driven organisation provisioning, verification workflow, reviews and moderation.
- Jobs: structured creation, validation, publish, pause, close, expiry, version history.
- Search: PostgreSQL FTS read model fed by events, facets, autocomplete, trending.
- Candidates: profile depth, skills, education, experience, secure document upload, completeness.
- ATS: applications, guarded pipeline transitions, interviews, offers, onboarding event.
- Universities: directory, programmes, cohorts, invite codes, privacy-thresholded analytics.
- Career: passport, weighted readiness, milestones, sharing.
- Notifications: in-app inbox, unread counts, preferences, email outbox.
- Billing: versioned pricing, tax, discounts, quotes, subscriptions, invoices, signed webhook.
- Gateway with health aggregation, merged OpenAPI, per-path failure isolation.
- Web: design tokens, dark mode, home, jobs, job detail, companies, universities, students, pricing,
  status, auth, candidate dashboard, employer dashboard, ATS board, job posting, design system.
- Verification: **22/22 unit tests**, **29/29 end-to-end checks**.

## APP advanced (2026-11-29)

Multi-step apply with autosaved drafts, CV selection, screening answers, application timeline, amendment, attachments, CSV export, feedback requests and interview responses. Verified via API and BFF; not yet in the audit suite.

## JOB workflow (2026-11-29)

Recovered from the earlier 500: cause was `.extend()` on an effect schema; now `.innerType().extend()`. Verified create 201, duplicate 409, clone 201, renew, translations, schedule 200, RSS 200. 156/156 adversarial. Bulk import, templates and AI descriptions remain.

## CFG completed (2026-11-29)

Eighth **YES** module. Verified default-expiry propagation (7 days), policy enforcement (422), sensitive approvals, scheduled changes, export and internal secret guard. Admin settings page now lists pending approvals and scheduled changes. 150/150 adversarial.

## CFG propagation (2026-11-29)

Added internal resolved-settings endpoint and wired the jobs service to platform policy: with `jobs.require_salary_range=true`, job creation is rejected (422); with it false, creation succeeds. Default-expiry propagation is implemented but not yet verified. No audit entries or governance UI yet.

## CFG advanced (2026-11-29)

Expanded registry to 79 keys across 21 groups; added schedule/effective-date sweeps, sensitive-setting approvals, version diff, export/import, search, encrypted themes. Verified manually: schedule applied, approval applied, export. Not yet audited; runtime propagation still open.

## CVB completed (2026-11-29)

Seventh **YES** module. Root cause of the DOCX failure was the gateway decoding binary responses as UTF-8; the proxy now streams buffers for non-text content types. CV export→re-import round-trips for DOCX and PDF; TXT parsing, skills extraction and import verified. 142/142 adversarial.

## CVB parser added (2026-11-29)

Added PDF/DOCX/TXT text extraction, skills extraction, section detection and import into the builder. TXT and locally-built DOCX parse; **DOCX produced by the export endpoint fails parsing in-service**, so CVB stays PARTIAL. 138/138 adversarial (parser not yet audited).

## CVB advanced (2026-11-29)

CV document studio: six templates, font/accent/margin, section ordering, versions, duplication, PDF/DOCX/TXT exports, quality/ATS analysis, cover letter and bio generators, password-protected expiring shares with download limits and access log. 138/138 adversarial.
Not complete: parsing, external import, AI/translation.

## UIX completed (2026-11-29)

Sixth **YES** module. High-contrast theme, compact/standard/comfortable density, tenant/white-label theme administration with WCAG contrast validation, theme versioning and rollback, expanded z-index tokens and updated showcase.
Verification: 130/130 adversarial, 29/29 E2E.

## PRF completed (2026-11-29)

Fifth **YES** module. Added profile sections (publications, awards, memberships, volunteering, references, soft skills), photo visibility, interests/preferred employers/hours, endorsements, blocked organisations, multiple career variants, QR, verification request/approval, version history and JSON export.
Verification: 125/125 adversarial, 29/29 E2E.

## NTF completed (2026-11-29)

Fourth **YES** module. Templates with versioning/locale/preview, channel adapters (email/SMS/push/WhatsApp/calendar), quiet hours with deferred scheduling, dedupe, delivery queue with retries, bounce suppression, unsubscribe/consent, digests, analytics and admin APIs.
Verification: 117/117 adversarial, 29/29 E2E.

## SAL completed (2026-11-29)

Third **YES** module. Added employer-verified submissions, employer benchmarks, stored FX rates with history and overrides, NG/GB/US versioned tax packs, negotiation guidance, data-quality reporting, premium CSV export and programmatic salary landing pages.
Verification: 111/111 adversarial, 29/29 E2E.

## PAY completed (2026-11-29)

Second **YES** module. Added refund approval workflow, tax report, subscription auto-renewal + renewal endpoint, bank-statement reconciliation, commission statements, manual settlement and dispute capture. Sandbox path fully tested; live merchant certification remains blocked on provider keys.
Verification: 106/106 adversarial, 29/29 E2E.

## PAY advanced (2026-11-29)

- Payment intents with provider failover, Paystack/Flutterwave/Stripe/PayPal adapters, sandbox provider, signed webhook verification, idempotent event ledger.
- Settlement, immutable ledger, refunds with credit notes, manual bank/mobile-money payments, receipts, numbered invoices, disputes, dunning, payouts, reconciliation, AR-ageing and revenue reports, provider health.
- Billing workspace + sandbox checkout UI.
- Verification: 99/99 adversarial, 29/29 E2E.
- Not complete: refund approval workflow, tax reporting, auto-renewal, bank-statement reconciliation, commission statements, live-provider certification.

## SAL advanced (2026-11-29)

- Added monthly trends, currency conversion (static disclosed rates), PAYE gross-to-net calculator with rule version, cost-of-living reference, offer comparison with percentile guidance, and the salary tools UI.
- Verification: 90/90 adversarial, 29/29 E2E.
- Still partial: verified submissions, employer benchmarking, premium reports, live FX, per-country tax packs, SEO landing pages.

## REF completed (2026-11-29)

First module marked **YES**: referral codes, QR, 10 programmes, campaigns, expiry, conversion events, wallet/ledger, redemptions with admin review, reward reversal, analytics and consent preferences.
Verification: 85/85 adversarial, 29/29 E2E.

## Operations console (2026-11-29)

- Admin API: account search, suspend/reactivate (revokes sessions), verification queue, organisation directory, vacancy moderation, audit trail, statistics.
- `/admin` console with overview, users, verifications, jobs and audit tabs, gated by explicit permissions.
- Verification: 79/79 adversarial, 29/29 E2E, all admin tabs render 200.

## Central settings (2026-11-29)

- Config service (port 4014): 35-key typed registry, global/country/tenant layering, validation, versioning, history, rollback, audit, `setting.changed`.
- Admin console `/admin/settings` gated by `admin.config`; role grant tool for operations.
- Verification: 73/73 adversarial, 29/29 E2E.

## Saved searches and alerts (2026-11-29)

- Search service: saved searches CRUD, run-now, daily/weekly/instant scheduling, alert sweep, `job.alert.matched` event.
- Notifications: job-alert notifications with match counts and deep links; UI to save from /jobs and manage from the dashboard.
- Verification: 68/68 adversarial, 29/29 E2E.

## Module work after deployment (2026-11-29)

- PRF: profile depth (certifications, projects, languages, links, work authorisation, relocation, confidential mode) and the profile editor screen.
- CVB: CV studio with classic/modern preview and a real A4 PDF export through the authenticated download route.
- Verification: 64/64 adversarial, 29/29 end-to-end, production build passing.

## Deployment verified (2026-11-29)

- Ubuntu 24.04.5 LTS at 192.168.100.81, 4 vCPU / 3.8 GB RAM / 24 GB disk.
- 14 containers running; gateway `operational`; **29/29 remote smoke checks**, 11/11 web routes.
- Referral attribution and salary benchmarks verified remotely.
- Bugs found and fixed during deploy: compose service gaps, missing web public assets, hardcoded bus subscriber URLs, non-configurable auth rate limits.

## Delivered after the audit (2026-11-29)

- Web session refresh middleware + refresh-on-401 in the action proxy; logout control; real applied-state.
- **Referrals service** (port 4012): codes, invites, event-driven attribution, self-referral block, wallet/ledger, leaderboard.
- **Salary intelligence service** (port 4013): submissions, job-salary ingestion, percentiles, privacy threshold.
- 14 processes, 12 gateway services, 61/61 adversarial checks, 29/29 E2E.

## Audit outcome (2026-11-29)

- 55/55 adversarial checks pass after remediation.
- 5 defects were found and fixed; 8 remain open (see [AUDIT_REPORT.md](AUDIT_REPORT.md) §3).
- **Specification coverage ≈37%.** This is a hardened vertical slice, not the complete platform.

## Active work (next)

1. Candidate profile editor and CV studio (Sprints 05, 14).
2. Saved searches, job alerts, recommendations (Sprint 08).
3. Referral ledger and ambassador programme (Sprint 16).
4. Salary intelligence and benchmarks (Sprint 19).
5. Production deployment rehearsal, backup drill, load test (Sprints 40–43).

## Gaps that must be closed before launch

- Real payment provider credentials and reconciliation (mock only).
- Email/SMS provider credentials (email outbox only).
- Legal review: Nigeria NDPA, GDPR, UK GDPR, employment advertising rules.
- University dataset licensing and importer execution.
- Formal accessibility audit (WCAG 2.2 AA) and penetration test.
- Backup restore drill and load test against the 4 GB profile.
- Localisation packs and RTL audit.

## Metrics of record

| Metric | Value |
| --- | --- |
| Services running | 15 |
| End-to-end checks | 29 passing |
| Unit tests | 22 passing; audit 216/216 |
| Public pages | 77 route files |
| Authenticated surfaces | 3 (candidate, employer, ATS) |
| Event types defined | 31 |
| Database tables | 49 |
| Production build | Passing — 18 routes, 103 kB shared JS |
| Web routes verified | Public tools + employer and job-seeker funnels (tracked search/view/apply) |
