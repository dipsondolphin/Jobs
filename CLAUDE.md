# CLAUDE.md — Agent operating contract

You are contributing to **Dexxa Jobs OS**, a production microservice platform. Read this file, then
`docs/PROJECT_STATE.md` and `docs/CURRENT_SPRINT.md` before touching code.

## Non-negotiables

1. **Services are independent.** Never import one service's source from another. Cross-service data comes
   from HTTP calls with an explicit contract or from events. Never query another service's schema.
2. **Events, not shared writes.** Any state change another domain cares about must be written through
   `emitEvent` inside the same transaction as the state change.
3. **The kernel is the only shared runtime.** Add cross-cutting behaviour to `packages/kernel`, never copy
   it into services.
4. **Validation at the edge of every handler.** Use Zod through `parse()`. Never trust the gateway.
5. **Authorisation is server-side.** Check `requirePermission(principal, ...)` and ownership; never rely on
   the UI hiding a button.
6. **Migrations are append-only.** To change schema, add a numbered migration. Editing an applied
   migration breaks startup by design.
7. **No secrets in the repository.** Environment variables only; redact in logs (the logger already does).
8. **Tests must be real.** Do not report a capability as tested unless a command actually ran and passed.

## Local conventions

- Node 24 executes TypeScript directly. Relative imports use explicit `.ts` extensions.
- Run `npm test` (kernel) and `npm run smoke` (end-to-end) before claiming completion.
- Every service exports a migration directory; `sharedTablesSQL(schema)` provides outbox, audit,
  idempotency and consumer-ledger tables.
- Ports: gateway 4000, identity 4001, employers 4002, jobs 4003, search 4004, candidates 4005,
  ats 4006, universities 4007, career 4008, notifications 4009, billing 4010, bus 4011, web 3000.

## Definition of done (per feature)

Frontend surface (where user-facing) + backend logic + persistence + permission enforcement +
validation + error handling + loading/empty/error states + accessibility + audit event +
localisation keys + automated test + documentation update + feature register update.

## Session ritual

Start: read PROJECT_STATE, CURRENT_SPRINT, FEATURE_REGISTER rows for the module.
End: update PROJECT_STATE, CURRENT_SPRINT, TEST_REGISTER, KNOWN_ISSUES, and the feature register
statuses you actually changed. Never mark something delivered that was not executed.
