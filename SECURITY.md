# Security policy

## Reporting

Email security@dexxabyte.com with a description, reproduction steps and impact. Do not open a public issue.
We aim to acknowledge within 48 hours and to provide a remediation plan within 5 working days.

## Supported versions

Only the latest release receives security fixes. Pre-release branches are unsupported.

## Baseline controls

Argon2id, rotating refresh tokens, RS256 + JWKS, TOTP MFA, passkeys, RBAC with tenant scoping,
parameterised SQL, Zod validation, signed events, rate limiting, append-only audit, magic-byte upload
validation, redacted logs, CSP/HSTS and other security headers. See `docs/SECURITY_CONTROLS.md` and
`docs/SECURITY_AUDIT.md`.

## Automated security gates

- `npm audit --omit=dev --audit-level=high` (also full-tree audit)
- repository secret scan and Gitleaks
- CodeQL `security-extended`
- dependency review on pull requests
- Trivy image scan (HIGH/CRITICAL, fails the build)
- Dependabot weekly updates

## Known limitations

External penetration testing, formal OWASP ASVS certification, provider-backed SSO/social login, antivirus
scanning and production TLS/backup execution remain external. See `docs/SECURITY_AUDIT.md`.
