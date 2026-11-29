# Known issues and deliberate gaps

Honest list. Nothing here is presented as complete elsewhere in the repository.

## Must fix before production

1. **Production secret enforcement.** Services fall back to development secrets when environment
   variables are absent. Startup must fail closed with `NODE_ENV=production`. (Sprint 39)
2. **Payment providers are mocked.** Webhook handling is real; Paystack/Flutterwave/Stripe/PayPal adapters
   are not implemented and no credentials exist. (Sprint 24)
3. **Email delivery is simulated.** Messages are written to `notifications.email_outbox`; no SMTP/API
   provider is configured. (Sprint 32)
4. **No backup restore drill.** Scripts are documented; execution against production data is pending.
   (Sprint 41)
5. **No load test.** The 4 GB memory budget and latency targets are unverified under concurrency.
   (Sprint 40)
6. **Accessibility audit not performed.** Implementation targets WCAG 2.2 AA but has not been audited.
   (Sprint 42)
7. **Localisation incomplete.** Locale fields and currency/country handling exist; translation packs,
   plural rules, RTL and localised emails are not implemented. (Sprint 22)
8. **Data export/erasure endpoints missing.** Privacy rights are specified but not executable via API.
   (Sprint 39)

## Functional gaps (tracked, not defects)

- Candidate profile editing is API-complete but the dedicated screen is not built.
- CV builder, assessments, mentoring, referrals, advertising, feeds, integrations, partner portal,
  AI gateway and PWA are planned sprints.
- University data is a small curated seed; import adapters are not implemented.
- Salary intelligence (submissions and benchmarks) is not implemented; company reviews are.
- Interview provider integrations (Meet/Teams/Zoom) are modelled but not connected.
- The job detail page shows `alreadyApplied` as false; it should query the candidate's applications.

## Technical debt

- Some service route files are large single modules; they should be split by domain before they grow.
- Gateway proxies bodies as strings; streaming uploads will need a different path.
- PGlite is single-connection by design; tests serialise intentionally.
- `career.plans` inserts with a new id on every save instead of upserting per stage; harmless today,
  should be corrected when the plan UI lands.
- Event payloads duplicate some display fields to keep consumers simple; a schema registry would make this
  stricter.
- No generated SDK yet; the web app calls the gateway directly through server-side fetches.
