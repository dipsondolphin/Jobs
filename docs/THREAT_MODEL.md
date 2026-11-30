# Threat model (summary)

## Assets
- Candidate and employee PII, CVs and application documents.
- Employer billing data, invoices, payment references.
- Credentials, sessions, API keys, OAuth clients, service signing secrets.
- Job, salary and university datasets; audit logs.

## Trust boundaries
- Browser ↔ Next.js BFF (httpOnly cookies, CSRF checks).
- BFF/gateway ↔ 14 services (RS256 tokens, RBAC, rate limits).
- Service ↔ service (signed HTTP bus, internal secrets, idempotent consumers).
- Webhooks/email providers ↔ internal ingestion endpoints.

## Principal threats and controls
| Threat | Control |
| --- | --- |
| Account takeover | Argon2id, TOTP MFA, lockout, session rotation, breach checks, passkeys, magic-link single use |
| Broken object-level authorisation | Server-side ownership checks per resource, RBAC permissions, org-scoped queries |
| Injection | Zod validation at every handler, parameterised SQL only, CSP |
| SSRF / webhook abuse | Internal-secret injection, admin-only webhook config, no user-supplied media fetch proxy |
| Secret leakage | Environment-only secrets, gitleaks + repository secret scan, redaction in workflow listings |
| Supply chain | Pinned lockfile, npm audit gate, Dependabot, CodeQL, Trivy |
| Data exfiltration | Tenant-scoped queries, audit log, DSAR/erasure tooling, export guard |
| DoS | Rate limits, body limits, Zod size caps, per-route validation |
| Fraud/abuse | Employer verification, duplicate detection, referral self-referral block, ad click accounting |
