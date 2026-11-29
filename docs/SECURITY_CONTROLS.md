# Security controls

Mapped to OWASP Top 10 (2021), OWASP API Security Top 10 (2023) and OWASP ASVS Level 2, with Level 3
controls where the asset is high-risk (identity, payments).

## Authentication and session

| Control | Implementation |
| --- | --- |
| Password hashing | Argon2id, memory 19 MiB, 2 iterations |
| Credential stuffing resistance | Per-route rate limits, lockout after 5 failures for 15 minutes, generic error strings |
| Session integrity | Opaque refresh token (48 bytes), SHA-256 at rest, rotation on every refresh |
| Reuse detection | Presenting a revoked refresh token revokes the whole family |
| Token theft surface | Access token 15 minutes, RS256, signed server-side, never in localStorage for the web app (httpOnly cookie via the Next.js BFF) |
| MFA | RFC 6238 TOTP, AES-256-GCM encrypted seed, ±1 window |
| Key management | Private key only in identity; services verify via JWKS with cache; key rotation supported by kid |

## Authorisation

- Deny-by-default: handlers call `requirePermission` and check resource ownership.
- Tenant isolation at query level plus row-level-security-ready `app.tenant_id` context.
- Privilege separation: trust & safety, finance, security, SEO and audit roles are distinct.
- BOLA/BFLA: every object lookup is scoped by owner or organisation, never by id alone (verified by the
  "employer sees only own applications" checks).

## Application security

- All SQL is parameterised; dynamic identifiers are validated against `^[a-z][a-z0-9_]*$`.
- Zod validates every body, query and parameter set; unknown fields are rejected by strict schemas.
- Output is React-escaped; JSON-LD is generated from typed objects, not user HTML.
- Uploads: 5 MB cap, magic-byte verification (PDF/PNG/JPEG/DOCX), randomised storage keys,
  checksums recorded; no execution path, private directory.
- CSRF: state-changing browser calls go through same-origin route handlers with httpOnly cookies and
  `SameSite=Lax`; API tokens are bearer-only and never cookie-authenticated on the gateway.
- SSRF: services call only configured base URLs; no user-supplied URL fetching.
- Rate limiting: global plus tighter auth and password-reset windows.

## API security

- Idempotency ledger available for payment and publish operations.
- Standard error envelope never leaks stack traces or internals.
- Pagination is bounded (max 100) to prevent resource exhaustion.
- Internal endpoints require a shared secret header and must be blocked at the edge.
- Signed service-to-service events (HMAC-SHA256) with constant-time comparison.

## Data protection

- Secrets only from environment; logs redact authorization, cookies, passwords, tokens, TOTP secrets.
- Audit log is append-only by application convention and contains no sensitive payload values.
- Candidate contact data is never public by default; visibility defaults to `recruiters`.
- Review authors are stored for anti-abuse but never rendered publicly.
- Retention and export endpoints are specified but not yet implemented (see KNOWN_ISSUES).

## Container and supply chain

- Non-root runtime user, read-only root filesystem where the platform allows it.
- No secrets baked into images; `.dockerignore` excludes `.env` and `var/`.
- CI runs type-check, unit tests, dependency audit and secret scan.
- Dependencies pinned by lockfile; upgrades require a passing smoke run.

## Verification status

Implemented controls are listed above. A formal ASVS checklist, penetration test and dependency
remediation programme are **not yet executed** — tracked as Sprint 39 / Sprint 44 in the register.

## Applied this cycle

- **CSP** (production) with frame-ancestors/object-src restrictions, plus nosniff, DENY framing, strict referrer policy and permissions policy on every web response.
- **HSTS** in production (1 year, includeSubDomains, preload).
- **CSRF origin enforcement** for mutating BFF routes: cross-origin POST/PUT/PATCH/DELETE receives 403.
- **Admin IP allowlist** via `ADMIN_IP_ALLOWLIST` (comma-separated) at the gateway.
- **SBOM** command (`npm run sbom`, CycloneDX) and a CI security workflow (CodeQL, dependency audit, Trivy image scan).

## Outstanding

Passkeys/WebAuthn, encryption-key rotation, RLS policies on Postgres, malware scanning, signed URLs, WAF, penetration test, DAST, signed builds and remediation tracking.

## Passkeys and key rotation (added)

- WebAuthn registration and authentication endpoints backed by @simplewebauthn/server; credentials and challenges stored in identity tables. Registration options verified (challenge issued); the full attestation/assertion flow still needs a real authenticator/browser test.
- JWT signing-key rotation endpoint publishes the previous key in JWKS history so pre-rotation tokens keep validating. New tokens can be rejected for up to the 15s JWKS cooldown after rotation.
- SBOM and CI scanning are configured; neither has been executed in this environment.

## Signed URLs and SBOM (verified)

- Document downloads require a short-lived HMAC-signed URL; tampered signatures return 401. Verified upload 201 → signed 200 → download 200 → tampered 401.
- SBOM generated: `npm run sbom` writes `var/sbom.cdx.json` (CycloneDX).
- `npm audit --omit=dev --audit-level=high`: **3 vulnerabilities (1 moderate, 2 high)** — zod (<4.6.6 memory exhaustion), next/postcss advisories. Fix requires a breaking zod major upgrade; tracked, not silently ignored.
