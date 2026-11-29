# API contracts

Base URL (gateway): `http://<host>:4000/api/v1`. Services also expose `/v1/*` directly on their own ports.

## Conventions

- JSON only; `application/json` required for bodies.
- Bearer access tokens (`Authorization: Bearer <jwt>`).
- Every response carries `x-request-id`; clients may supply one.
- Errors are RFC 9457 problem+json: `{ type, title, status, code, detail, errors?, requestId }`.
- Pagination is cursor-based: `limit`, `cursor` → `{ nextCursor, hasMore }` (search returns `nextCursor`).
- Money is integer minor units in the rule table and major units in job salary fields (documented per field).
- Mutations that matter are audited with actor, tenant, resource and request id.
- The merged machine contract is at `GET /api/v1/openapi.json`; each service serves `/openapi.json`.

## Endpoint catalogue

### identity
`POST /auth/register` · `POST /auth/login` · `POST /auth/refresh` · `POST /auth/logout` ·
`GET /auth/me` · `POST /auth/verify-email` · `POST /auth/password/forgot` · `POST /auth/password/reset` ·
`POST /auth/mfa/setup|enable|disable` · `GET /auth/sessions` · `DELETE /auth/sessions/:id` ·
`GET /.well-known/jwks.json`

### employers
`GET /employers` · `POST /employers` · `GET /employers/me` · `GET /employers/:id` ·
`GET /employers/slug/:slug` · `PATCH /employers/:id` · `POST /employers/:id/verification` ·
`GET /employers/:id/verification` · `POST /employers/:id/verification/decision` ·
`POST /employers/:id/reviews` · `GET /employers/:id/reviews` · `POST /employers/:id/reviews/:reviewId/moderate`

### jobs
`POST /jobs` · `GET /jobs/mine` · `GET /jobs/:id` · `POST /jobs/:id/view` · `PATCH /jobs/:id` ·
`POST /jobs/:id/publish|pause|close` · `GET /organisations/:orgId/jobs`

### search
`GET /search/jobs` · `GET /search/suggest` · `GET /search/trending` · `GET /search/stats`

Query parameters: `q, country, city, remote, employmentType, experienceLevel, minSalary, currency,
salaryPeriod, visaSponsorship, graduateFriendly, industry, postedWithinHours, sort, cursor, limit`.
Response includes `jobs`, `facets` (employmentType, arrangement, experienceLevel, country, industry),
`total`, `nextCursor`.

### candidates
`GET|PUT /candidates/me` · `POST|DELETE /candidates/me/experiences[/:id]` ·
`POST /candidates/me/educations` · `POST|DELETE /candidates/me/skills[/:skill]` ·
`POST /candidates/me/documents` · `GET /candidates/:slug` · `GET /candidates` (recruiter search)

### ats
`POST /applications` · `GET /applications/me` · `GET /applications/:id` ·
`POST /applications/:id/withdraw` · `GET /org/applications` · `GET /org/pipeline/summary` ·
`PATCH /applications/:id/status` · `POST /interviews` · `PATCH /interviews/:id` ·
`POST /offers` · `PATCH /offers/:id` · `GET /org/recruitment/metrics`

Allowed transitions: submitted → screening|shortlisted|rejected|talent_pool; screening → shortlisted|
rejected|talent_pool; shortlisted → interview|assessment|offer|rejected; interview → offer|rejected|
shortlisted; offer → hired|rejected; talent_pool → screening|rejected.

### universities
`GET /universities` · `GET /universities/:slug` · `POST /universities/:id/claim` ·
`POST /universities/:id/programmes` · `GET /universities/:id/employability` · `POST /cohorts` ·
`POST /cohorts/join` · `GET /cohorts/me`

### career
`GET|PUT /career/passport` · `POST /career/milestones/:key/complete` · `POST /career/passport/share` ·
`GET /career/passport/public/:token` · `PUT /career/plan`

### notifications
`GET /notifications` · `GET /notifications/unread-count` · `POST /notifications/:id/read` ·
`POST /notifications/read-all` · `GET|PUT /notifications/preferences` · `GET /notifications/outbox`

### billing
`GET /billing/plans` · `POST /billing/quote` · `POST /billing/subscriptions` ·
`GET /billing/invoices` · `POST /billing/payments/webhook`

### platform
`GET /api/v1/status` · `GET /api/v1/openapi.json` · `GET /api/v1/home` · `GET /api/v1/`

## Internal (never exposed by the gateway)

`POST /internal/verification-token`, `PATCH /internal/users/:id/organisation`,
`GET /internal/candidates/:userId`, `POST /v1/events/inbox`. All require `x-internal-secret` and must be
network-restricted in production.

## Versioning

`/v1` is additive-only. Breaking changes ship as `/v2` with a documented deprecation window. Event
envelopes carry `version` for the same reason.
