# Event catalogue (schema version 1)

Every domain event is written to the transactional outbox and delivered with an HMAC signature. Consumers are idempotent by event id. Payloads are versioned in the envelope; breaking changes require a new version and a dual-publish window.

| Event | Producer | Key payload fields |
| --- | --- | --- |
| user.registered | identity | userId, email, fullName, kind, country |
| job.created / job.published / job.updated / job.closed | jobs | jobId, organisationId, title, salary, locations |
| application.submitted / stage_changed | ats | applicationId, candidateId, jobId, stage |
| offer.created / offer.accepted / negotiation.requested | ats | offerId, applicationId, salary, currency |
| payment.completed / payment.failed | billing | paymentId, invoiceId, organisationId, amount |
| subscription.renewed | billing | subscriptionId, invoiceId, amount |
| referral.conversion.completed | referrals | referrerId, stage, points |
| salary.submitted | salaries | submissionId, country, title |
| employer.verified | employers | organisationId, userId |
| job.alert.matched | search | userId, savedSearchId, count |

## Versioning rules
1. Additive fields are allowed within version 1.
2. Removing or changing the meaning of a field requires version 2 plus dual publication.
3. Consumers must ignore unknown fields and deduplicate by `id`.
4. Schema changes are reviewed alongside the migration that produces them.
