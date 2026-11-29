# API versioning and deprecation policy

- **Stability:** `/api/v1` is the stable surface. Additive changes (new fields, endpoints) do not require a version bump.
- **Breaking changes** require `/api/v2` and a dual-run window of at least 90 days.
- **Deprecation:** deprecated endpoints return `Deprecation` and `Sunset` headers and are listed in the developer portal at least 90 days before removal.
- **Rate limits and quotas:** API keys carry a per-day token-issuance quota; exceeding it returns **429** with `code: quota_exceeded`.
- **Errors:** RFC 9457 problem+json with a request id; retries should honor idempotency keys.
- **Access logs:** each key records token exchanges with client IP; owners can read them from `/v1/developer/access-log`.

## Commercial model

API usage is included in the plan; per-key daily quotas enforce fair use and return 429 when exceeded. Enterprise volume is contracted separately. Usage is metered per key and visible in the developer portal.
