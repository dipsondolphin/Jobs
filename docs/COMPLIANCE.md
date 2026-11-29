# Privacy & regulatory compliance

## Implemented controls
- Consent registry per user (analytics, marketing, cookies, talent pool, AI processing) with version and IP.
- Data-subject requests (access, erasure, portability, correction, restriction) with admin queue and completion.
- Account data export and account deletion (identity data), terms-acceptance history.
- Cookie consent banner and privacy/terms pages.
- Audit log for DSAR creation and privacy actions.
- Retention cleanup worker for notifications.

## Regulatory packs (policy templates)
- **GDPR (EU/UK):** lawful basis register, DSAR 30-day SLA, DPA template, ROPA.
- **NDPA (Nigeria):** consent records, breach notification to NITDA, data-protection officer contact.
- **POPIA (South Africa):** information officer, processing register.
- **LGPD (Brazil):** legal basis, data-portability requests.
- **DPDP (India):** consent manager, grievance officer.

## Data inventory (ROPA summary)
| Domain | Data | Purpose |
| --- | --- | --- |
| identity | email, name, roles, sessions, consents | authentication and access |
| candidates | profile, CV, preferences | job applications |
| ats | applications, interviews, offers | hiring workflow |
| billing | invoices, payments, subscription | commercial records |

## Gaps
- Automated retention enforcement beyond notifications.
- Cross-border transfer register, DPIA library, breach-management workflow UI.
- Signed DPAs and subprocessor list are legal artefacts, not code.

## Scheduled retention

Create a dedicated admin account, set `RETENTION_ADMIN_EMAIL`/`RETENTION_ADMIN_PASSWORD`, and run `node scripts/retention.mjs` daily via cron. It deletes expired sessions (30d past expiry), completed DSARs older than 90 days, and consents older than 730 days.
