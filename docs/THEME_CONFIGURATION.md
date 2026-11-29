# Theme configuration

## Modes

- Light, dark and system, selected in the header and persisted to `localStorage` under `dexxa-theme`.
- System preference is applied before first paint by an inline script, preventing a flash of the wrong theme.
- `<meta name="color-scheme" content="light dark">` informs the browser UI.

## Implementation

`document.documentElement` receives `data-theme="light|dark"` and a matching `dark` class. Tokens are
redefined under `[data-theme="dark"]`; no component contains conditional colour logic.

## Tenant / white-label branding (planned, Sprint 34)

The token layer is designed for runtime overrides: a tenant theme will write the same variables on
`:root` scoped by a tenant attribute. Constraints:

1. Contrast must be validated before activation (AA).
2. Versioned theme records with preview and rollback.
3. Global → tenant → user precedence.
4. Inherited by Dexxa HRM and other Dexxa products through a shared token package.

Not implemented yet; the design-system page documents the contract.
