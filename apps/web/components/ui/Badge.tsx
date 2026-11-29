import clsx from "clsx";
import type { ReactNode } from "react";

export function Badge({ children, tone = "neutral", className }: { children: ReactNode; tone?: "neutral" | "brand" | "success" | "warning" | "danger"; className?: string }) {
  return <span className={clsx("badge", tone !== "neutral" && "badge-" + tone, className)}>{children}</span>;
}
