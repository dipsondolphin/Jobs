# Test register

Last executed: 2026-11-29.

| ID | Type | Scope | Command | Result |
| --- | --- | --- | --- | --- |
| K-01 | Unit | ULID monotonicity and format | `node --test packages/kernel/test/kernel.test.ts` | ✅ pass |
| K-02 | Unit | Prefixed identifiers | same | ✅ pass |
| K-03 | Unit | Slug generation | same | ✅ pass |
| K-04 | Unit | Short-code alphabet | same | ✅ pass |
| K-05 | Unit | Base32 round-trip | same | ✅ pass |
| K-06 | Unit | TOTP verification window | same | ✅ pass |
| K-07 | Unit | otpauth URL format | same | ✅ pass |
| K-08 | Unit | RBAC wildcard for super admin | same | ✅ pass |
| K-09 | Unit | Recruiter permission boundary | same | ✅ pass |
| K-10 | Unit | Unknown role grants nothing | same | ✅ pass |
| K-11 | Unit | Permission catalogue integrity | same | ✅ pass |
| K-12 | Unit | Problem+json shape | same | ✅ pass |
| K-13 | Unit | Validation error details | same | ✅ pass |
| K-14 | Unit | Internal errors not exposed | same | ✅ pass |
| K-15 | Unit | Cursor round-trip | same | ✅ pass |
| K-16 | Unit | Malformed cursor handling | same | ✅ pass |
| K-17 | Unit | LIKE escaping | same | ✅ pass |
| K-18 | Unit | HMAC determinism and constant-time compare | same | ✅ pass |
| K-19 | Unit | SHA-256 stability | same | ✅ pass |
| K-20 | Unit | Schema identifier validation | same | ✅ pass |
| K-21 | Integration | Transactional outbox atomicity (PGlite) | same | ✅ pass |
| K-22 | Integration | Tenant context is transaction-local | same | ✅ pass |
| E-01 | E2E | Gateway health and all services up | `npm run smoke` | ✅ pass |
| E-02 | E2E | Employer registration | same | ✅ pass |
| E-03 | E2E | Organisation provisioning by event | same | ✅ pass |
| E-04 | E2E | Employer profile reachable | same | ✅ pass |
| E-05 | E2E | Organisation update | same | ✅ pass |
| E-06 | E2E | Job creation | same | ✅ pass |
| E-07 | E2E | Job publishing | same | ✅ pass |
| E-08 | E2E | Public job detail | same | ✅ pass |
| E-09 | E2E | Salary present in listing | same | ✅ pass |
| E-10 | E2E | Search indexing of published job | same | ✅ pass |
| E-11 | E2E | Facets returned | same | ✅ pass |
| E-12 | E2E | Autocomplete | same | ✅ pass |
| E-13 | E2E | Student registration | same | ✅ pass |
| E-14 | E2E | Student login | same | ✅ pass |
| E-15 | E2E | Candidate profile update | same | ✅ pass |
| E-16 | E2E | CV upload with type validation | same | ✅ pass |
| E-17 | E2E | Career passport provisioned | same | ✅ pass |
| E-18 | E2E | Application submission | same | ✅ pass |
| E-19 | E2E | Duplicate application rejected | same | ✅ pass |
| E-20 | E2E | Employer sees application | same | ✅ pass |
| E-21 | E2E | Shortlisting | same | ✅ pass |
| E-22 | E2E | Invalid transition blocked | same | ✅ pass |
| E-23 | E2E | Candidate notification on shortlist | same | ✅ pass |
| E-24 | E2E | Welcome notification | same | ✅ pass |
| E-25 | E2E | Pricing plans | same | ✅ pass |
| E-26 | E2E | Quote with discount and tax | same | ✅ pass |
| E-27 | E2E | Versioned tax rule | same | ✅ pass |
| E-28 | E2E | Search independence | same | ✅ pass |
| E-29 | E2E | Platform status endpoint | same | ✅ pass |

| AD-01 | Adversarial | 55 security/tenancy/protocol checks | `node scripts/audit.mjs` | ✅ pass |
| AD-02 | Adversarial | Referral attribution, self-referral, salary privacy threshold (A55–A60) | `node scripts/audit.mjs` | ✅ pass |
| AD-04 | Adversarial | Profile depth, CV PDF validity, confidential-mode hiding (A61–A63) | `node scripts/audit.mjs` | ✅ pass |
| AD-05 | Adversarial | Saved search CRUD, run, anonymous denial (A64–A67) | `node scripts/audit.mjs` | ✅ pass |
| AD-06 | Adversarial | Settings RBAC, versioning, history, validation (A68–A72) | `node scripts/audit.mjs` | ✅ pass |
| AD-07 | Adversarial | Admin RBAC, suspension, moderation, audit access (A73–A78) | `node scripts/audit.mjs` | ✅ pass |
| AD-08 | Adversarial | Referral completion: QR, preference block, analytics, campaigns, redemption (A79–A84) | `node scripts/audit.mjs` | ✅ pass |
| AD-03 | Adversarial | Full suite | `node scripts/audit.mjs` | ✅ **85/85 pass** |

## Scenario coverage exercised manually

- Bus outage: outbox rows persisted and published after the bus returned.
- Search outage: `job.published` retried and indexed automatically once search restarted.
- Applying to an external-mode job is rejected with a specific error code.
- Publishing an incomplete draft returns field-level validation errors.

| B-01 | Build | Next.js production build | `npm run build -w @dexxa/web` | ✅ pass (18 routes, 103 kB shared JS) |
| B-02 | Build | Type checking during build | same | ✅ pass |

## Not yet covered

Load/performance, accessibility (axe), visual regression, contract tests against generated OpenAPI,
backup restore, and penetration testing. These are scheduled in Sprints 39–44.


## SEO and organic surface (verified 2026-11-30)

| ID | Area | Check | Command | Result |
| --- | --- | --- | --- | --- |
| SEO-01 | Metadata | Canonical, OpenGraph and structured data on public tools | `node scripts/seo.mjs` | ✅ pass |
| SEO-02 | Rendering | Per-route title/canonical/OG/JSON-LD presence | `node var/seo-check.mjs` | ✅ pass (13/13) |
| SEO-03 | Sitemap | Live jobs, companies, universities, events, journal, countries | `GET /sitemap.xml` | ✅ 216 URLs, 0 broken in sample |
| SEO-04 | Salary tool | Sparse programmatic pages render with CTA and `noindex` instead of 404 | manual + rendered tags | ✅ pass |
| SEO-05 | Business flows | End-to-end candidate/employer/ATS/billing path | `npm run smoke` | ✅ 29/29 |
| SEO-06 | Runtime | Full adversarial audit | `node scripts/audit.mjs` | ✅ 216/216 |


## Employer hiring funnel (verified 2026-11-30)

| ID | Area | Check | Command | Result |
| --- | --- | --- | --- | --- |
| FUN-01 | Funnel API | Real application moves through submitted → shortlisted and is counted per stage | `node var/funnel-test.mjs` | ✅ counts.shortlisted=1, per-job shortlisted=1 |
| FUN-02 | Dashboard | `/employer` renders "Hiring funnel", stage bars, conversion rates and per-role rows | authenticated render check | ✅ 200, funnel and "Open pipeline" present |
| FUN-03 | ATS filter | `/employer/ats?jobId=…` filters to one role | build + render | ✅ route compiled and filter applied server-side |
| FUN-04 | Actions | Review applicants / Interviews / Offers links reach the working ATS surfaces | manual navigation | ✅ linked |


## University recruiting funnel (verified 2026-11-30)

| ID | Area | Check | Command | Result |
| --- | --- | --- | --- | --- |
| UNI-F1 | Cohort membership | Student joins a cohort by invite code | `node var/university-funnel-test.mjs` | ✅ 200, members=1 |
| UNI-F2 | Cross-service outcomes | ATS returns applications for cohort members internally | same | ✅ shortlisted candidate counted |
| UNI-F3 | University funnel | Programmes → cohorts → students → applied → shortlist → placement computed from real data | same + `GET /universities/:id/funnel` | ✅ students=2, shortlisted=2, per-cohort applied=1 |
| UNI-F4 | Admin outcomes UI | `/admin/universities/:id` renders funnel, cohorts and invite codes | authenticated render check | ✅ 200 |


## Job-seeker conversion funnel (verified 2026-11-30)

| ID | Area | Check | Command | Result |
| --- | --- | --- | --- | --- |
| CND-F1 | Tracking | Signed-in search and job view are recorded | `node var/candidate-funnel-test.mjs` | ✅ searches=1, views=1 |
| CND-F2 | Conversions | Apply is counted after real application | same | ✅ apply 201, dashboard applied present |
| CND-F3 | Dashboard | `/dashboard` renders "Your job-search funnel" with stage links | authenticated render | ✅ 200 |
| CND-F4 | Actions | Find jobs / My applications / profile completion links | manual | ✅ linked |


## Support email ingestion (verified 2026-11-30)

| ID | Area | Check | Command | Result |
| --- | --- | --- | --- | --- |
| SUP-E1 | Auth | Missing/wrong internal secret is rejected | direct POST | ✅ 403 |
| SUP-E2 | Ingestion | Valid provider call creates ticket + message | direct POST with dev secret | ✅ 201 `tkt_…` |
| SUP-E3 | Queue | Email ticket appears in admin support queue | `GET /admin/support/tickets` | ✅ found "Email ticket" |
| SUP-E4 | Root cause | `forbidden` missing from notifications imports | code + stack capture | ✅ fixed |


## Workflow webhook execution (verified 2026-11-30)

| ID | Area | Check | Command | Result |
| --- | --- | --- | --- | --- |
| WFL-W1 | Webhook | Notify webhook executes and delivers | `node var/wfl-internal-test.mjs` | ✅ executed=1, notification delivered |
| WFL-W2 | Secret handling | `internal: true` injects the service secret; listing returns no secret | same | ✅ headers redacted |
| WFL-W3 | Observability | Run history stores status and error | `GET /admin/automation/runs` | ✅ status=executed, error=null |


## Executive dashboard (verified 2026-11-30)

| ID | Area | Check | Command | Result |
| --- | --- | --- | --- | --- |
| ANL-E1 | Platform funnel | ATS aggregates all applications by stage/conversion | `GET /admin/analytics/funnel` | ✅ total=70, hired=23, rates returned |
| ANL-E2 | Revenue | Billing aggregates invoices and subscriptions platform-wide | `GET /billing/admin/revenue` | ✅ NGN collected/outstanding + active subscriptions |
| ANL-E3 | Operations | Support backlog and DB health load | `GET /admin/support/analytics`, `/admin/db/stats` | ✅ 200 |
| ANL-E4 | Page | `/admin/executive?lens=cfo` renders overview, funnel and collected revenue | authenticated render | ✅ 200 |


## Support and university specialist lenses (verified 2026-11-30)

| ID | Area | Check | Command | Result |
| --- | --- | --- | --- | --- |
| ANL-S1 | Support queue | `/admin/support` renders live queue, SLA and escalation state | authenticated render | ✅ 200 |
| ANL-S2 | Support action | Assign-to-me updates the ticket to the acting admin | `POST /api/admin-support` + ticket list | ✅ assigned_to = admin id |
| ANL-S3 | University KPIs | `/admin/universities` shows institutions, verified, claimed, countries | authenticated render | ✅ 200 |
| ANL-S4 | University outcomes | Per-institution programme→cohort→placement view | `/admin/universities/:id` | ✅ 200 (earlier) |


## Security & compliance lens (verified 2026-11-30)

| ID | Area | Check | Command | Result |
| --- | --- | --- | --- | --- |
| ANL-SEC1 | Incidents | Queue exposes acknowledged state and resolve actions | authenticated render | ✅ 200, "Acknowledged" column |
| ANL-SEC2 | Acknowledge | Acknowledging records `acknowledged_at` | `POST /admin/incidents/:id/ack` | ✅ 200, timestamp set |
| ANL-SEC3 | DSAR | Open requests listed with completion action | `GET /admin/dsar` + UI | ✅ wired |
| ANL-SEC4 | Audit | Recent audit events rendered | `GET /admin/audit` | ✅ 10 events |
| ANL-SEC5 | Access reviews | Open reviews listed | `GET /admin/access-reviews` | ✅ rendered |


## Partner and SEO lenses (verified 2026-11-30)

| ID | Area | Check | Command | Result |
| --- | --- | --- | --- | --- |
| ANL-P1 | Partners | `/admin/partners` renders invites, campaigns, redemptions and commissions | authenticated render | ✅ 200 |
| ANL-P2 | Rewards | Approve/reject wired to redemption review API | `POST /api/admin-partner` | ✅ wired |
| ANL-SEO1 | SEO ops | `/admin/seo` renders publishing state and sitemap/robots/OG health | authenticated render | ✅ 200 |
| ANL-SEO2 | Sitemap | Counted `<loc>` entries | page load | ✅ rendered |


## Marketing, product and AI lens (verified 2026-11-30)

| ID | Area | Check | Command | Result |
| --- | --- | --- | --- | --- |
| ANL-I1 | AI usage | Platform requests/tokens/cost aggregated | `GET /admin/ai/usage` | ✅ 2 requests, 25 tokens |
| ANL-I2 | Marketing | Referral channels, published content, sitemap/jobs/universities counts | authenticated render | ✅ 200 |
| ANL-I3 | Product | Platform funnel activation and hire rate | same | ✅ rendered |
| ANL-I4 | Advertising | Explicitly marked not instrumented | same | ✅ disclosed, not fabricated |


## Advertising loop (verified 2026-11-30)

| ID | Area | Check | Command | Result |
| --- | --- | --- | --- | --- |
| ADS-1 | Campaign | Employer creates a sponsored campaign for a published job | `node var/ads-flow-test.mjs` | ✅ 201 |
| ADS-2 | Placement | Jobs directory shows a sponsored slot and records an impression | `GET /jobs` + `/ads/:id/impression` | ✅ Sponsored, impression=1 |
| ADS-3 | Click | Click redirect routes to the job and sets attribution cookie | `GET /ads/click/:id` | ✅ 307, dexxa_ad cookie |
| ADS-4 | Attribution | Application stores the campaign as `source` | apply with source + org applications | ✅ source matches campaign id |
| ADS-5 | Lens | `/admin/ads` shows impressions, clicks, spend and attributed applications | authenticated render | ✅ 200 |
| ADS-6 | Employer UI | `/employer/ads` shows campaign form and totals | authenticated render | ✅ 200 |


## Drill-down and exports (verified 2026-11-30)

| ID | Area | Check | Command | Result |
| --- | --- | --- | --- | --- |
| ANL-X1 | Ads export | CSV headers + campaign rows | `GET /api/export/ads` | ✅ 200 text/csv |
| ANL-X2 | Funnel export | Stage CSV | `GET /api/export/funnel` | ✅ 200 text/csv |
| ANL-X3 | Guard | Unauthenticated export rejected | `GET /api/export/ads` | ✅ 401 |
| ANL-X4 | Drill-down | `/admin/ads?campaign=…` filters to one campaign | authenticated render | ✅ 200, clear-filter shown |
