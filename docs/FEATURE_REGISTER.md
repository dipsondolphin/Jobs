# Feature register

> **Audit (2026-11-29):** 55/55 adversarial checks pass after fixing 5 defects (1 critical). Aggregate
> specification coverage is **≈37% implemented**. See [AUDIT_REPORT.md](AUDIT_REPORT.md) for the
> section-by-section assessment.

Every capability required by the master brief is tracked here. `Delivered` means implemented **and**
covered by the automated checks listed in [TEST_REGISTER.md](TEST_REGISTER.md). Nothing is marked
delivered on intent alone.

Status: ✅ delivered · 🟡 partial (working slice, remainder listed) · ⬜ planned.

## A. Platform and identity

| ID | Capability | Sprint | Status | Evidence / remainder |
| --- | --- | --- | --- | --- |
| A-01 | Multi-tenant accounts with tenant-scoped data | 02–03 | ✅ | tenants, user.tenant_id, `withTenant`, org scoping in jobs/ATS |
| A-02 | Email/password auth with Argon2id | 03 | ✅ | identity register/login, 10-char policy, lockout after 5 failures |
| A-03 | Rotating refresh tokens and session revocation | 03 | ✅ | hashed refresh, reuse detection revokes family, session list/revoke |
| A-04 | RS256 access tokens with JWKS | 03 | ✅ | `/.well-known/jwks.json`, services verify via cached JWKS |
| A-05 | TOTP MFA | 03 | ✅ | setup/enable/disable, encrypted secret, login challenge; tested |
| A-06 | Passkeys / WebAuthn | 03 | ⬜ | interface reserved |
| A-07 | Enterprise SSO / OIDC federation | 03 | ⬜ | adapter boundary documented |
| A-08 | RBAC with 18 roles and 35 permissions | 03 | ✅ | kernel/rbac.ts, `requirePermission`, unit tested |
| A-09 | ABAC / delegated administration / temporary privileges | 03–34 | ⬜ | role model is ready for attribute policies |
| A-10 | Password reset and email verification | 03 | ✅ | single-use expiring tokens, session revocation on reset |
| A-11 | Audit trail (append-only) | 02–03 | ✅ | audit_log per service, register/login/publish/verification/status |
| A-12 | API keys and scoped partner access | 31 | 🟡 | table exists; issuance API planned |
| A-13 | Rate limiting and abuse throttling | 03 | ✅ | global + stricter auth routes, Redis-ready interface |
| A-14 | Consent records and privacy controls | 39 | 🟡 | application consent enforced; consent register planned |
| A-15 | Refresh token reuse detection revokes the family | 03 | ✅ | audit A19–A20 pass |
| A-16 | MFA recovery codes (hashed, single use) | 03 | ✅ | audit A35–A43 pass |

## B. Discovery and jobs

| ID | Capability | Sprint | Status | Evidence / remainder |
| --- | --- | --- | --- | --- |
| B-01 | Keyword search with ranking | 08 | ✅ | PostgreSQL FTS weighted A/B/C, `ts_rank_cd` |
| B-02 | Boolean / quoted phrase queries | 08 | ✅ | `websearch_to_tsquery` supports AND/OR/NOT and phrases |
| B-03 | Location filters (country/city) | 08 | ✅ | facets + filters on search endpoint |
| B-04 | Remote eligibility filters | 08 | ✅ | is_remote flag, remote scope on locations |
| B-05 | Salary filters | 08 | ✅ | min salary with period/currency; salary visibility respected |
| B-06 | Employment type / experience / industry facets | 08 | ✅ | facet buckets in one response |
| B-07 | Visa and graduate-friendly filters | 08 | ✅ | boolean filters in search |
| B-08 | Date filters and sorting | 08 | ✅ | postedWithinHours, sort relevance/recent/salary |
| B-09 | Autocomplete and trending searches | 08 | ✅ | `/search/suggest`, `/search/trending` |
| B-10 | Saved searches and alerts | 08/32 | ⬜ | — |
| B-11 | Personalised recommendations and similar jobs | 08 | 🟡 | similar roles on detail page; personalised model planned |
| B-12 | Job comparison and map discovery | 08 | ⬜ | — |
| B-13 | Job posting wizard (structured) | 07 | ✅ | full form with server validation |
| B-14 | Draft, publish, pause, close | 07 | ✅ | lifecycle endpoints + UI controls |
| B-15 | Scheduled publishing and bulk creation | 07 | ⬜ | — |
| B-16 | Job versioning and audit | 07 | ✅ | job_versions snapshot on every update |
| B-17 | Automatic expiry | 07 | ✅ | in-process sweep, `job.expired` event, search de-index |
| B-18 | Job cloning and templates | 07 | ⬜ | — |
| B-19 | Multi-location postings | 07 | ✅ | job_locations table |
| B-20 | Screening questions | 07 | 🟡 | schema, storage and contract; answer capture UI planned |
| B-21 | External apply / application mode | 07 | ✅ | internal, external, email, quick_apply |
| B-22 | Confidential / invite-only visibility | 07 | 🟡 | visibility field enforced for public reads; invitation flow planned |
| B-23 | Job quality and freshness indicators | 08 | 🟡 | posted time, closing date, expiry; quality score planned |

## C. Candidate experience

| ID | Capability | Sprint | Status | Evidence / remainder |
| --- | --- | --- | --- | --- |
| C-01 | Professional profile with headline and summary | 05 | ✅ | profiles table + API |
| C-02 | Employment history and education | 05 | ✅ | experiences, educations endpoints |
| C-03 | Skills with proficiency | 05 | ✅ | skills table, upsert |
| C-04 | Document upload with type validation | 05 | ✅ | magic-byte sniffing, 5 MB cap, checksum, storage adapter |
| C-05 | Profile completeness scoring | 05 | ✅ | weighted rules, completion event at 80% |
| C-06 | Visibility controls and confidential search | 05 | ✅ | public/recruiters/private, open_to_work |
| C-07 | Salary expectations, notice period, availability | 05 | ✅ | profile fields |
| C-08 | Multiple professional identities | 05 | ⬜ | — |
| C-09 | Public profile URL and QR career card | 05/16 | 🟡 | slug route live; QR card planned |
| C-10 | Apply with cover letter and consent | 09 | ✅ | duplicate guard, consent required |
| C-11 | Application timeline and withdrawal | 09 | ✅ | status history, withdraw endpoint |
| C-12 | Offer comparison | 09/18 | ⬜ | offers exist; comparison UI planned |
| C-13 | Recruiter messaging and anti-spam | 17 | ⬜ | — |
| C-14 | Data export and account deletion | 39 | ⬜ | endpoints planned; retention policy documented |

## D. Employer and ATS

| ID | Capability | Sprint | Status | Evidence / remainder |
| --- | --- | --- | --- | --- |
| D-01 | Organisation registration and provisioning | 06 | ✅ | event-driven org creation from `user.registered` |
| D-02 | Organisation branding and profile | 06 | ✅ | PATCH with industry, size, city, benefits, culture |
| D-03 | Verification submission and decision | 06 | ✅ | evidence, pending, approve/reject, verified event |
| D-04 | Business registry / domain / identity checks | 06/38 | 🟡 | method recorded; provider adapters planned |
| D-05 | Departments and business units | 06 | 🟡 | org_units table; management UI planned |
| D-06 | Recruitment pipeline and transitions | 10 | ✅ | guarded transitions, history, 422 on invalid move |
| D-07 | Kanban pipeline board | 10 | ✅ | six-stage board with inline actions |
| D-08 | Interview scheduling and scorecards | 18 | ✅ | schedule, update status, scorecard JSON |
| D-09 | Offers and acceptance | 18 | ✅ | create, candidate accept/decline, onboarding event |
| D-10 | Talent pools and re-engagement | 10 | ⬜ | talent_pool status exists |
| D-11 | Bulk actions and recruiter assignment | 10 | ⬜ | — |
| D-12 | Recruitment analytics | 10/35 | ✅ | totals, hires, rejections, decision time |
| D-13 | Company reviews and moderation | 19 | ✅ | anonymous submission, moderator approval, rating recompute |
| D-14 | Employer response to reviews | 19 | 🟡 | field exists; response UI planned |
| D-15 | Salary intelligence and benchmarks | 19 | ⬜ | — |

## E. Students, universities and career

| ID | Capability | Sprint | Status | Evidence / remainder |
| --- | --- | --- | --- | --- |
| E-01 | Student registration | 12 | ✅ | kind=student, passport auto-provisioned |
| E-02 | Career passport with readiness | 12 | ✅ | weighted milestones, explanation shown |
| E-03 | Default readiness milestones | 12 | ✅ | profile, CV, assessment, mock interview, apply, interview, employed |
| E-04 | Shareable passport link | 12 | ✅ | token-based public endpoint |
| E-05 | Career plans by stage | 12/15 | 🟡 | plan table + endpoint; UI planned |
| E-06 | Assessments, mock interviews, mentoring | 15 | ⬜ | — |
| E-07 | Institution directory | 11 | ✅ | search, profile, programmes |
| E-08 | Data provenance and verification status | 11 | ✅ | source, source_url, unverified by default, claim flow |
| E-09 | ROR / Wikidata / OpenAlex importers | 11 | ⬜ | adapter boundary documented |
| E-10 | Graduating cohorts and invite codes | 13 | ✅ | create, join, membership, cohort listing |
| E-11 | Bulk student registration | 13 | ⬜ | — |
| E-12 | Employability analytics with privacy threshold | 13/11 | ✅ | suppresses cohorts smaller than 5 |
| E-13 | Graduate countdown and fairs | 13 | ⬜ | — |
| E-14 | Internships / apprenticeships taxonomy | 13 | 🟡 | employment types present; dedicated surface planned |

## F. Growth, billing, integrations

| ID | Capability | Sprint | Status | Evidence / remainder |
| --- | --- | --- | --- | --- |
| F-01 | Referral code capture | 16 | 🟡 | accepted at registration and recorded in event |
| F-02 | Referral ledger, rewards, fraud checks | 16 | ⬜ | — |
| F-03 | Ambassador programme | 16 | ⬜ | — |
| F-04 | Versioned pricing rules per country | 23 | ✅ | effective dates, version, tax rate; seeded NG/GB/US |
| F-05 | Quotes with discounts and tax | 23 | ✅ | calculator on pricing page, tested |
| F-06 | Pricing approval and grandfathering | 23 | ⬜ | — |
| F-07 | Subscriptions and invoices | 24 | ✅ | subscription + open invoice on activation |
| F-08 | Payment provider adapters | 24 | 🟡 | signed webhook + mock; Paystack/Flutterwave/Stripe/PayPal planned |
| F-09 | Advertising campaigns | 25 | ⬜ | — |
| F-10 | External job board adapters | 26 | ⬜ | credentials absent, adapters documented |
| F-11 | Job feed import/export | 27 | ⬜ | — |
| F-12 | Dexxa HRM onboarding handoff | 29 | 🟡 | event emitted on offer acceptance |
| F-13 | Shared Dexxa identity | 30 | ⬜ | boundary documented |
| F-14 | Public API and OpenAPI | 31 | ✅ | per-service and merged contracts |
| F-15 | SDK, sandbox, developer portal | 31 | ⬜ | — |

## G. Cross-cutting

| ID | Capability | Sprint | Status | Evidence / remainder |
| --- | --- | --- | --- | --- |
| G-01 | Design tokens and themes | 04 | ✅ | tokens, dark mode, system detection, design-system page |
| G-02 | Accessible components | 04/42 | 🟡 | focus states, labels, skip link, reduced motion; formal audit planned |
| G-03 | Localisation framework and packs | 22 | 🟡 | locale fields + currency/country; translation loader planned |
| G-04 | RTL support | 22 | ⬜ | logical CSS properties used in places; full audit planned |
| G-05 | SEO: SSR, metadata, canonical | 28 | ✅ | server components, generateMetadata, canonical |
| G-06 | Structured data (JobPosting) | 28 | ✅ | JSON-LD on job detail |
| G-07 | Sitemap and robots | 28 | 🟡 | robots implemented; dynamic sitemap next |
| G-08 | Notifications: in-app and email | 32 | ✅ | inbox, unread count, preferences, email outbox |
| G-09 | SMS, push, WhatsApp | 32 | ⬜ | — |
| G-10 | Observability: health, metrics | 01/35 | ✅ | /healthz, /readyz, /metrics, aggregated status |
| G-11 | Error contract and correlation ids | 00 | ✅ | RFC 9457 + request id everywhere |
| G-12 | AI gateway (DeepSeek/OpenAI) | 36 | ⬜ | disabled; platform works without it |
| G-13 | PWA and offline | 37 | ⬜ | — |
| G-14 | Backup and restore | 41 | ⬜ | guide drafted; drill not executed |
| G-15 | Load and performance testing | 40 | ⬜ | targets defined |
| G-16 | Compliance register by jurisdiction | 39 | 🟡 | Nigeria-first defaults; register planned |

## Register maintenance

When a row changes status, update: this file, [SPRINT_PLAN.md](SPRINT_PLAN.md), [PROJECT_STATE.md](PROJECT_STATE.md)
and [TEST_REGISTER.md](TEST_REGISTER.md) in the same commit. A row may only move to ✅ when its test
appears in TEST_REGISTER with a passing command.
