# ADR 0002 — API and worker roles share one image

- **Status:** accepted
- **Context:** pollers (outbox, digests, renewals, scheduled publishing, alerts, reminders) run alongside HTTP handlers.
- **Decision:** `WORKER_ROLE` selects behaviour: `all` (default, single process), `api` (pollers disabled), `worker` (pollers enabled, health server still up). The same container image serves both roles, so deployments scale them independently.
- **Consequences:** API replicas never contend for scheduled work; worker replicas can be scaled without exposing extra API traffic. Health checks remain uniform.
