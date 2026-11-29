# Sprint plan — 45 sprints

Status legend: **Delivered** (running and verified) · **Partial** (usable slice shipped, listed work
remains) · **Planned** (tracked, not started).

Definition of done for every sprint is in [CLAUDE.md](../CLAUDE.md): frontend + backend + persistence +
permissions + validation + error handling + accessibility + audit + localisation + tests + docs.

| Sprint | Scope | Status | Notes / remaining |
| --- | --- | --- | --- |
| 00 | Architecture, repository, technical standards | **Delivered** | Monorepo, kernel, contracts, docs, agent contract |
| 01 | Docker, CI/CD, development environment | **Partial** | Supervised dev runner, Dockerfile, compose, CI workflow. Production deploy not executed |
| 02 | Database, migrations, tenant isolation | **Delivered** | Schema-per-service, checksum migrations, outbox/audit/idempotency tables, `withTenant` |
| 03 | Authentication, MFA, SSO, RBAC | **Partial** | Argon2id, rotating refresh, RS256+JWKS, TOTP, roles/permissions. Passkeys, SSO federation planned |
| 04 | Design system and public website | **Delivered** | Tokens, dark mode, components, home/jobs/company/university/pricing/status/students |
| 05 | Candidate registration and profiles | **Partial** | Profile, experience, education, skills, documents, completeness, discoverability. Full profile editor UI planned |
| 06 | Employer registration and verification | **Partial** | Org provisioning by event, verification submission and decision, branding. Document review UI planned |
| 07 | Job creation and publishing | **Delivered** | Draft, validation, publish, pause, close, expiry sweep, version history |
| 08 | Search, filtering and recommendations | **Partial** | FTS, ranking, facets, filters, autocomplete, trending, saved searches + alerts. Personalised ranking remaining |
| 09 | Applications and candidate tracking | **Delivered** | Apply, duplicate guard, withdraw, history, notifications |
| 10 | Employer ATS and recruitment pipelines | **Partial** | Transitions, interviews, offers, metrics, kanban. Bulk actions, assignments, SLA alerts planned |
| 11 | University database and import adapters | **Partial** | Directory, programmes, cohorts, seed data. ROR/Wikidata/OpenAlex adapters planned |
| 12 | Student registration and career passport | **Delivered** | Passport, weighted readiness, milestones, share link, public passport endpoint |
| 13 | Graduate cohorts and internships | **Partial** | Cohorts + invite codes + graduate flag. Countdown, fairs, scholarships planned |
| 14 | CV builder and document management | **Partial** | Profile-generated PDF CV, two preview templates, download; DOCX/text, parsing, versioning, ATS analyser remaining |
| 15 | Career development and mentoring | **Planned** | Career plans table exists; assessments, mock interviews, mentoring planned |
| 16 | Referral and ambassador programme | **Partial** | Referrals service live: codes, attribution, wallet, leaderboard, hire completion. Ambassadors and redemption remaining |
| 17 | Professional networking | **Planned** | — |
| 18 | Interviews and assessments | **Partial** | Scheduling, scorecards, modes. Meeting provider adapters and assessments planned |
| 19 | Company reviews and salary intelligence | **Partial** | Reviews + moderation live; salary submissions, ingestion, percentiles and privacy threshold live. Tax/FX/trends remaining |
| 20 | International and remote recruitment | **Partial** | Remote flag, scope, visa flag, relocation. Mobility guidance planned |
| 21 | Freelance marketplace | **Planned** | — |
| 22 | Multi-country localisation | **Partial** | Tokens, currency, country, timezone, locale fields. Translation packs, RTL, formats planned |
| 23 | Dynamic pricing and subscriptions | **Partial** | Versioned rules, tax, discounts, quotes, plans. Approval workflow, grandfathering planned |
| 24 | Payment integrations | **Partial** | Subscription, invoice, signed webhook, mock provider. Paystack/Flutterwave/Stripe adapters planned |
| 25 | Advertising management | **Planned** | Sponsored badge exists; campaign engine planned |
| 26 | External job board integration | **Planned** | Adapter interfaces documented; credentials absent |
| 27 | Job feeds and aggregation | **Planned** | — |
| 28 | SEO and indexing infrastructure | **Partial** | SSR, metadata, canonical, JobPosting JSON-LD, robots/sitemap. Indexing API planned |
| 29 | Dexxa HRM integration | **Planned** | `employee.onboarding.requested` emitted on offer acceptance |
| 30 | Other DexxaByte integrations | **Planned** | Shared identity boundary documented |
| 31 | Public APIs and developer portal | **Partial** | Versioned APIs, OpenAPI per service and merged. SDK, playground planned |
| 32 | Notifications and communication | **Partial** | In-app, email outbox, preferences. SMS, push, WhatsApp planned |
| 33 | Partner and reseller management | **Planned** | — |
| 34 | Administration and configuration | **Partial** | Roles, audit, versioned settings service + /admin/settings console, role grant tool. Remaining settings groups and approvals |
| 35 | Analytics and reporting | **Partial** | Recruitment metrics, platform status. Executive dashboards planned |
| 36 | Optional AI gateway | **Planned (disabled by design)** | Interfaces reserved; no provider key. Platform fully functional without AI |
| 37 | PWA and mobile optimisation | **Planned** | Responsive web shipped; manifest/service worker planned |
| 38 | Fraud prevention and moderation | **Partial** | Verification, review moderation, rate limits, file type sniffing. Detection models planned |
| 39 | Security hardening and privacy | **Partial** | Extensive controls implemented; formal ASVS audit and pen test pending |
| 40 | Performance and load testing | **Planned** | Targets defined; no load test executed |
| 41 | Backup and disaster recovery | **Planned** | Scripts planned; restore drill not executed |
| 42 | Accessibility and localisation testing | **Planned** | Reduced motion, focus states, skip link; formal audit pending |
| 43 | Production deployment | **Planned** | Artefacts prepared; no production environment exists yet |
| 44 | Final audit and release certification | **Planned** | — |

## Delivery cadence

Two-week sprints, demo at the end of each, hardening sprint every fourth. Each sprint closes only when the
feature register rows it owns move to *Implemented* **and** the automated checks for those rows pass.

## Immediate next four sprints

1. **Sprint 05 completion** — editable candidate profile UI, CV document management screen, visibility
   controls wired end to end.
2. **Sprint 14** — CV builder, templates, PDF export, ATS compatibility analyser.
3. **Sprint 15** — career assessments, mock interviews, mentoring records.
4. **Sprint 16** — referral ledger, rewards, ambassador dashboards, fraud checks.
