"use client";

export function LiveRegion({ message, assertive = false }: { message: string; assertive?: boolean }) {
  return (
    <div className="sr-only" role="status" aria-live={assertive ? "assertive" : "polite"} aria-atomic="true">
      {message}
    </div>
  );
}
