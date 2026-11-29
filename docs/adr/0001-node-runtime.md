# ADR 0001 — Node 24 TypeScript runtime

- **Status:** accepted
- **Context:** the architecture brief suggested a Go backend for throughput; the platform is built by a small team and is event-driven with I/O-bound work.
- **Decision:** run services on Node 24 with native TypeScript execution, Fastify and PostgreSQL. Go remains an option for extraction if profiling shows CPU-bound bottlenecks.
- **Consequences:** one language across web and services, direct TypeScript execution without a build step. Revisit for services exceeding CPU budgets.
