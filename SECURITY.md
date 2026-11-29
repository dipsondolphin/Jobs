# Security policy

## Reporting

Email security@dexxabyte.com with a description, reproduction steps and impact. Do not open a public
issue. We aim to acknowledge within 48 hours and to provide a remediation plan within 5 working days.

## Supported versions

Only the latest release receives security fixes. Pre-release branches are unsupported.

## Baseline controls

See [docs/SECURITY_CONTROLS.md](docs/SECURITY_CONTROLS.md). Summary: Argon2id, rotating refresh tokens,
RS256 + JWKS, TOTP MFA, RBAC with tenant scoping, parameterised SQL, Zod validation, signed events,
rate limiting, append-only audit, magic-byte upload validation, redacted logs.

## Known limitations

Production secret enforcement, payment provider hardening, formal penetration testing and the ASVS audit
are not complete. See [docs/KNOWN_ISSUES.md](docs/KNOWN_ISSUES.md).
