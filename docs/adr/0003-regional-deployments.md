# ADR 0003 — Regional and dedicated deployments

- **Status:** accepted
- **Context:** different countries have data-residency expectations and latency budgets.
- **Decision:** the compose stack is deployable per region; every service URL is environment-driven (`JOBS_URL`, `SEARCH_URL`, `CONFIG_URL`, …) and tenant scoping is already enforced by claims. Dedicated deployments reuse the same images with a tenant-specific gateway.
- **Consequences:** no code forks per region. Operators must provision region-local Postgres and storage and keep the event bus private to the region.
