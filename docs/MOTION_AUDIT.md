# Motion and interaction audit

| Surface | Behaviour | Reduced motion |
| --- | --- | --- |
| Cards, buttons, links | 120–200ms colour/transform transitions | Disabled via media query and `data-motion="off"` |
| Dialog | Fade + 12px rise, 200ms | Animation removed |
| Sheets | Bottom sheet, swipe-down to dismiss, focus trap | Animation removed |
| Toasts / status | `aria-live` polite region | Unaffected |
| Scroll | Body scroll locked while a dialog is open, restored on close | N/A |

## Guarantees
- Focus moves to the first focusable element on open and returns to the trigger on close.
- Tab/Shift+Tab cycle inside the dialog; Escape closes it; backdrop click closes it.
- Content remains visible when motion is disabled; nothing depends on animation to function.
- All durations and easings are tokens (`--duration-*`, `--ease-*`) so themes can adjust them.
