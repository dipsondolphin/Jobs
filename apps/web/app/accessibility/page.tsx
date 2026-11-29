import type { Metadata } from "next";

export const metadata: Metadata = { title: "Accessibility statement" };

export default function AccessibilityStatement() {
  return (
    <article className="container-page max-w-3xl py-10">
      <p className="eyebrow">Accessibility</p>
      <h1 className="mt-1 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>Accessibility statement</h1>
      <div className="mt-4 space-y-3 text-sm leading-6" style={{ color: "var(--text-secondary)" }}>
        <p>Dexxa Jobs OS targets WCAG 2.2 AA. We test contrast, keyboard navigation, focus order, semantics and responsive layouts; automated checks run against nine representative pages.</p>
        <p>Implemented: skip link, visible focus, 44px targets, high-contrast theme, accessible dialogs/tables/charts, reduced-motion support, RTL (Arabic) layout, and text alternatives for meaningful images.</p>
        <p>Known gaps: manual screen-reader testing and an independent third-party WCAG audit are not yet complete. Complex data visualisations may need additional screen-reader descriptions.</p>
        <p>Report a barrier: <a className="link" href="/support">contact support</a> or email accessibility@dexxabyte.com. We aim to respond within five working days.</p>
      </div>
    </article>
  );
}
