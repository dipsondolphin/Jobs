# Frontend performance

## Measured (production build)

| Metric | Value |
| --- | --- |
| First Load JS (shared) | 103 kB |
| Largest route JS | 109 kB (home) |
| Routes | 18 |
| Build time | 2.1 s compile, 6.8 s first run |
| Rendering | Server components by default; interactive islands only |

Build output recorded on 2026-11-29 via `npm run build -w @dexxa/web`.

## Techniques in place

- Server rendering for every public page; no client data fetching on first paint.
- Route-level code splitting handled by the App Router.
- No client state library; local state only inside islands.
- Lucide icons tree-shaken and imported per component.
- CSS transitions rather than an animation library.
- Images sized explicitly; company logos use deterministic CSS gradients when no asset exists.
- Fonts via `next/font` (self-hosted, subset, `display: swap`).
- `optimizePackageImports` for `lucide-react`.

## Targets (not yet load-tested)

LCP < 2.5 s p75 · INP < 200 ms p75 · CLS < 0.1 · initial mobile JS < 200 KB compressed.

Sprint 40 will measure against a throttled profile and record results here.
