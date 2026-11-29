# Design tokens

Canonical source: `apps/web/app/globals.css`. Tokens are CSS custom properties, consumed by Tailwind
(`tailwind.config.ts`) and by component classes. No page hardcodes a brand colour.

| Group | Tokens |
| --- | --- |
| Brand | `--brand-primary`, `--brand-hover`, `--brand-active`, `--brand-light`, `--brand-subtle`, `--brand-secondary`, `--brand-accent` |
| Semantic | `--color-success`, `--color-warning`, `--color-danger`, `--color-info` + `*-bg` |
| Surfaces | `--background`, `--surface`, `--surface-secondary`, `--surface-hover`, `--surface-selected`, `--surface-overlay` |
| Text | `--text-primary`, `--text-secondary`, `--text-muted`, `--text-inverse`, `--text-link` |
| Borders | `--border`, `--border-strong`, `--border-focus` |
| Type | `--font-primary`, `--font-mono`, `--font-xs` … `--font-5xl` |
| Spacing | `--space-1` … `--space-24` |
| Radius | `--radius-xs` … `--radius-full` |
| Elevation | `--shadow-xs` … `--shadow-xl`, `--shadow-focus` |
| Motion | `--duration-fast` … `--duration-slow`, `--ease-standard` |
| Layout | `--sidebar-width`, `--sidebar-collapsed`, `--header-height`, `--content-max-width`, `--touch-target` |

Dark theme redefines every colour token under `[data-theme="dark"]`. Changing a token is a platform-wide
design decision and requires updating this document and the design-system showcase.
