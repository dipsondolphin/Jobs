# Design system

Single source of truth: `apps/web/app/globals.css` (tokens) and `apps/web/app/design-system` (showcase).

## Tokens

Brand: `--brand-primary #6D28D9`, hover `#5B21B6`, active `#4C1D95`, light `#EDE9FE`,
subtle `#F5F3FF`, secondary `#0EA5E9`, accent `#8B5CF6`.

Semantic: success `#047857`, warning `#92400E`, danger `#DC2626`, info `#1D4ED8`.
Surfaces: background `#F8FAFC`, surface `#FFFFFF`, secondary `#F1F5F9`, border `#E2E8F0`.
Text: primary `#0F172A`, secondary `#334155`, muted `#64748B`.

Dark theme overrides every token under `[data-theme="dark"]`; system preference is honoured on first paint
via an inline script, then user choice is persisted in `localStorage`.

## Type scale

| Role | Size / weight / line-height |
| --- | --- |
| Marketing hero | 48–56 / 700 / 1.15 |
| Page heading | 32–36 / 700 / 1.25 |
| Section heading | 24–28 / 600 / 1.3 |
| Card heading | 18–20 / 600 / 1.4 |
| Body | 14–16 / 400 / 1.6 |
| Navigation | 14 / 500 / 1.5 |
| Button | 14 / 600 / 1.4 |
| Caption | 12 / 400 / 1.5 |

## Spacing and shape

4, 8, 12, 16, 24, 32, 48, 64, 96. Radii: inputs 6, buttons 8, cards 12, modals 16, promos 16–24,
badges 4–6, avatars circular. Content max width 1440; sidebar 248 (collapsed 72); header 64.

## Elevation and motion

Five shadow steps plus a focus ring (`0 0 0 3px rgb(109 40 217 / .20)`). Transitions: hover 120 ms,
press 80 ms scale 0.98, card 180 ms / 2 px lift, modal 200 ms, drawer 250 ms, skeleton shimmer 1500 ms.
All motion disabled under `prefers-reduced-motion: reduce`.

## Components

Buttons (primary, secondary, ghost, danger, sizes, loading, disabled), inputs and labels, badges with
tones, cards and interactive cards, tables, skeleton loaders, empty states, carousel with manual
navigation, mobile navigation, theme toggle, job cards, company logos with deterministic gradients,
pipeline board, milestone list, pricing calculator.

Every interactive control has hover, focus-visible, active and disabled states. Icons are Lucide at
16/20/24 px. Touch targets are 44 px minimum on mobile.

## Accessibility

- Skip link, landmark elements, labelled form controls, `aria-current` navigation state.
- Status changes announced through visible text; colour is never the only signal.
- Contrast targets WCAG 2.2 AA in both themes.
- Keyboard: carousel, navigation, dialogs and forms are fully operable without a pointer.
- No autoplaying media; no background video; no decorative WebGL.

## Performance rules

Server-rendered public pages, route-level code splitting, no client state library, CSS-first animation,
Lucide icons tree-shaken, images sized and lazy where below the fold. Budgets: initial JS < 200 KB gzipped
on job pages, LCP < 2.5 s p75, INP < 200 ms p75, CLS < 0.1.
