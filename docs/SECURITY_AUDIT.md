# Security audit

Scope: Dexxa Jobs OS monorepo and running services.
Date: 2026-11-30. Baseline commit before this audit: `cbdb595`.

This is an evidence-based engineering audit, not a certification. GitHub-hosted scanners run on push/PR;
external penetration testing and formal OWASP ASVS certification are still external activities.

## Gate results

| Gate | Scope | Result |
| --- | --- | --- |
| `npm audit --omit=dev --audit-level=high` | production dependencies | **0 vulnerabilities** |
| `npm audit --audit-level=high` | all dependencies | **0 vulnerabilities** (unused Vitest/tinypool removed) |
| `node scripts/secret-scan.mjs` | 575 tracked files | **passed** |
| `npm test` | kernel | **22/22** |
| `npm run smoke` | end-to-end candidate/employer/ATS/billing | **29/29** |
| `node scripts/audit.mjs` | adversarial API suite | **216/216** |
| Security headers | web responses | CSP, HSTS, nosniff, DENY, referrer, permissions, COOP, CORP present |
| CodeQL | `security-extended` JS/TS | configured in `.github/workflows/codeql.yml` |
| Dependency review | pull requests | configured, fails on high severity |
| Trivy image scan | built container | configured after build, HIGH/CRITICAL, `exit-code: 1` |
| Gitleaks | repository | configured; also local secret scan |

## OWASP Top 10 (2021)

| Risk | Controls | Evidence | Status |
| --- | --- | --- | --- |
| A01 Broken Access Control | RBAC permissions, ownership checks, org scoping, read-only impersonation, admin-only routes | audit suite 216/216, impersonation test A193, contract checks | Pass (residual: review new admin routes) |
| A02 Cryptographic Failures | Argon2id passwords, RS256/JWKS, httpOnly cookies, HSTS, TLS termination, secrets in env | code + header check | Pass |
| A03 Injection | Zod validation at every handler, parameterised SQL, no string-built SQL, CSP | audit A25/A26 SQL-injection resistance, code review | Pass |
| A04 Insecure Design | Threat model, deny-by-default permissions, rate limits, privacy thresholds | `docs/THREAT_MODEL.md` | Partial (no external design review) |
| A05 Security Misconfiguration | CSP/HSTS/headers, CORS allowlist, no default creds, disabled `x-powered-by` | live header fetch | Pass |
| A06 Vulnerable & Outdated Components | npm audit gate, Dependabot, CodeQL, Trivy, pinned lockfile | 0 vulnerabilities | Pass in CI; local image scan requires Docker |
| A07 Identification & Authentication | Argon2id, TOTP MFA, lockout, refresh rotation, passkeys, single-use magic links, session revocation | audit auth checks, IAM tests | Pass; SSO/social providers remain credential-blocked |
| A08 Software & Data Integrity | Signed bus events, idempotency keys, transactional outbox, lockfile, SBOM script | code + audit | Partial (SBOM not uploaded yet) |
| A09 Logging & Monitoring Failures | Audit log, request/trace/span IDs, incident register, alert routing, status page | header/trace checks, audit A194 | Pass; SIEM export not configured |
| A10 SSRF | No user-controlled server-side media fetch; webhooks are admin-configured; internal secret injected by runner | threat model + workflow tests | Pass with residual (admin webhook SSRF is privileged) |

## OWASP ASVS 4.0.3 (Level 2 summary)

- V2 Authentication: pass for password, MFA, lockout, session rotation; provider-based SSO untested.
- V3 Session Management: pass (httpOnly, secure in production, refresh rotation).
- V4 Access Control: pass for tested routes; new routes must use `requirePermission` (contract checker does not enforce this).
- V5 Validation: pass (Zod, upload magic-byte checks, body limits).
- V6 Cryptography: pass (Argon2id, RS256, no custom crypto).
- V7 Error/Logging: pass (RFC 9457, redaction, trace IDs).
- V8 Data Protection: partial (retention/DSAR implemented; production encryption-at-rest depends on PostgreSQL volume).
- V9 Communications: pass at app layer (HSTS/CSP); TLS/ACME execution is infrastructure.
- V10 Malicious Code: pass via lockfile, audit, CodeQL, Trivy.
- V11 Business Logic: partial (funnels/quotas tested; no formal abuse-case suite).
- V12 Files: pass for upload constraints; antivirus scanning not implemented.
- V13 API: pass (versioned, validated, rate-limited).
- V14 Configuration: pass with env-only secrets; production hardening checklist remains.

## GitHub controls added

- `.github/workflows/codeql.yml` — CodeQL `security-extended` for JavaScript/TypeScript.
- `.github/workflows/ci.yml` — fails on high/critical production audit findings; secret scan; gitleaks; dependency review; Trivy now scans **after** the image is built and fails on HIGH/CRITICAL; SARIF upload.
- `.github/dependabot.yml` — weekly npm and GitHub Actions updates.
- Workflow permissions reduced to `contents: read`; only CodeQL/Trivy jobs get `security-events: write`; release gets `contents: write`.

## Residual risks

1. No external penetration test or formal OWASP ASVS certification.
2. Trivy and Gitleaks execute on GitHub, not in this local Windows session (no Docker); local equivalents are npm audit + secret scan.
3. SSO/SAML/OIDC and social login remain blocked on provider credentials.
4. Antivirus scanning for uploads is not implemented.
5. TLS/ACME and backups are infrastructure-dependent.
6. Admin-configured webhooks can target internal URLs; restrict egress/allowlist in production.
