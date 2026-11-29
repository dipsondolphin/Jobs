# Feature gap analysis

Derived from [MASTER_FEATURE_REGISTER.md](MASTER_FEATURE_REGISTER.md). 69 feature modules:
**1 YES · 44 PARTIAL · 24 NO.**

## 0. Completed modules

- **REF — referral and invitation engine**: functionally complete (codes, QR, programmes, campaigns, wallet, redemption, reversal, analytics, preferences). Only cross-cutting localisation/a11y work remains platform-wide.

## 1. Missing entirely (24 modules)

UAP (university portal) · AMB (ambassadors) · NET (networking) ·
REQ (requisitions) · CRM (recruitment CRM) · ASM (assessments) · AGY (agency management) · SAL (salary
intelligence) · FRE (freelance) · EVT (events) · ADS (advertising) · JBI (job boards) · FED (feeds) ·
LNK (LinkedIn) · DEX (Dexxa integrations) · AIG (AI gateway) · WFL (workflow engine) · CMS · SUP
(support desk) · PTR (partners) · RPT (reporting) · CMP (privacy/regulatory operations) · MOB (PWA/mobile) ·
INN (innovations) · LEG (legal documents).

Every requirement line in these modules is unfulfilled.

## 2. Highest-risk partials (security, money, scale)

- **PAY (22%)** — no real provider adapter; webhook is mock. Cannot take money.
- **SUB (30%) / PRC (40%)** — no entitlement enforcement, trials, proration, refunds.
- **SEC (58%)** — CSP/HSTS, RLS policies, malware scanning, SAST/DAST, pen test absent.
- **CMP (10%)** — no DSAR, retention enforcement or jurisdictional packs.
- **NTF (33%)** — email is an outbox; no SMS/push and no template management.
- **LOC (30%)** — no translation packs, RTL, address/phone formats, FX.
- **OPS/DBM** — no restore drill, PITR, RLS, S3, signed URLs.

## 3. Delivered this session

- Referrals (REF): codes, attribution, wallet, ledger, leaderboard, hire-stage completion, fraud guard.
- Salary intelligence (SAL): submissions, job-salary ingestion, percentiles, privacy suppression.
- Web session refresh + logout + real applied-state.
- PRF profile depth: certifications, projects, languages, links, work authorisation, confidential mode, editor UI.
- CVB: profile-generated A4 PDF CV with classic/modern preview and authenticated download.
- SRC: saved searches with CRUD, run-now, daily/weekly/instant alert scheduling and event emission.
- NTF: job-alert notifications with match counts and deep links.
- ADM: operations console (users, verifications, job moderation, audit) with suspension and session revocation.
- CFG: versioned settings service (35 keys), scoped layering, validation, rollback, admin console.

## 3b. Highest-value partials (product completion)

- **PRF (38%) / CVB (8%)** — profile lacks half its fields; no CV builder or export.
- **SRC (42%)** — no saved searches, alerts, synonyms, radius/map, recommendations.
- **IAA/PRF** — no passkeys, social login, SSO, account export/deletion.
- **ATS (48%)** — no talent pools, automation, bulk actions, scorecards UI, cost-per-hire.
- **UNI/STU (26% / 40%)** — directory of 12 institutions, no importers, no student verification.
- **JOB (58%)** — no approvals, scheduling, bulk import, distribution.

## 4. Dependency-ordered build plan

| Order | Work | Unblocks |
| --- | --- | --- |
| 1 | Web session refresh + logout (open defect) | Usability of everything authenticated |
| 2 | PRF completion + CVB studio | Candidate acquisition, applications |
| 3 | SRC saved searches/alerts/recommendations | Retention |
| 4 | REF + AMB | Viral acquisition cost |
| 5 | UNI importers + STU verification | Trust and scale of student supply |
| 6 | ATS completion + REQ approvals | Enterprise revenue |
| 7 | PAY/SUB/PRC completion | Revenue |
| 8 | SAL + REV completion | Retention and SEO |
| 9 | LOC + CMP + ACC audits | Multi-country launch legality |
| 10 | OPS/DBM/PER/OBS hardening | Production readiness |

## 5. External dependencies (cannot be completed by code alone)

Paystack/Flutterwave/Stripe/PayPal credentials · SMTP/SMS/WhatsApp providers · S3-compatible storage ·
Google/Microsoft/LinkedIn OAuth apps · meeting providers · official job-board approvals · university
dataset licences · DeepSeek/OpenAI keys · legal review for each jurisdiction.
