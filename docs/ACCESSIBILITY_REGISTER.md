# Accessibility register

Target: WCAG 2.2 AA.

| Criterion | Implementation | Status |
| --- | --- | --- |
| 1.3.1 Info and relationships | Semantic landmarks, headings, tables with captions, fieldsets | ✅ |
| 1.4.3 Contrast | Token palette targets AA in both themes | 🟡 needs measured audit |
| 1.4.11 Non-text contrast | Focus ring and borders defined | 🟡 |
| 1.4.12 Text spacing | Relative units, no fixed heights on text containers | ✅ |
| 2.1.1 Keyboard | All controls native buttons/links/inputs; carousel buttons | ✅ |
| 2.1.2 No keyboard trap | No trapping components implemented | ✅ |
| 2.2.2 Pause, stop, hide | No autoplay; carousel is manual only | ✅ |
| 2.3.1 Three flashes | No flashing content | ✅ |
| 2.4.1 Bypass blocks | Skip link to `#main` | ✅ |
| 2.4.3 Focus order | DOM order matches visual order | ✅ |
| 2.4.6 Headings and labels | Labelled inputs, descriptive headings | ✅ |
| 2.4.7 Focus visible | `:focus-visible` ring on all interactives | ✅ |
| 2.4.11 Focus not obscured | Sticky header offset considered; audit pending | 🟡 |
| 2.5.5 Target size | 44 px minimum input/button height on mobile | ✅ |
| 2.5.8 Target size minimum | Buttons ≥ 24 px, most ≥ 40 px | ✅ |
| 3.2.2 On input | No unexpected navigation on field change | ✅ |
| 3.3.1 Error identification | Inline error text with `role="alert"` | ✅ |
| 3.3.2 Labels or instructions | Visible labels on all fields | ✅ |
| 4.1.2 Name, role, value | Native semantics, `aria-expanded`, `aria-current`, `aria-pressed` | ✅ |
| Reduced motion | `prefers-reduced-motion` disables animation | ✅ |
| Screen-reader announcements | Status changes are text, not colour-only | ✅ |

Outstanding: automated axe run, manual screen-reader pass (NVDA/VoiceOver), and contrast measurement.
Tracked in Sprint 42.
