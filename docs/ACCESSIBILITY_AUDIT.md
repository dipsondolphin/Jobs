# Accessibility audit (WCAG 2.2 AA)

## Automated evidence

| Check | Command | Result |
| --- | --- | --- |
| Token contrast, light/dark/high-contrast | `node scripts/contrast.mjs` | 15/15 pairs pass (lowest 4.76:1) |
| axe-core on public pages | `node scripts/a11y.mjs` | 9/9 pages pass (/, /jobs, /salaries, /pricing, /help, /cookies, /about, /design-system, /status) |

Color contrast is measured separately from axe (JSDOM cannot compute rendered colours).

## Criteria coverage

- **1.1** Logos expose alt text; decorative art is aria-hidden.
- **1.4.3 / 1.4.6** Contrast measured across all three themes; high-contrast theme exceeds 13:1.
- **1.4.4 / 1.4.10** Layout uses rem units and reflows; responsive breakpoints.
- **2.1** Keyboard-operable controls, visible focus, skip link, dialog focus trap and Escape.
- **2.2** Reduced-motion mode plus `prefers-reduced-motion`.
- **2.4** Landmarks, one h1 per page, breadcrumbs, page titles.
- **2.5.5** 44px touch targets on primary actions.
- **3.1** `html lang="en"`; locale routing is the remaining localisation work.
- **3.3** Labels on inputs, error text announced via live regions.
- **4.1** Semantic landmarks and ARIA only where native semantics are insufficient.

## Not completed

- Manual screen-reader testing (NVDA/VoiceOver) — not executed.
- Third-party WCAG audit — outstanding.
- RTL layout — blocked on the platform localisation work.
- Captions/transcripts — no video content exists.

Automated checks are necessary but not sufficient; the ACC verdict stays **partial** until manual and third-party audits are done.
