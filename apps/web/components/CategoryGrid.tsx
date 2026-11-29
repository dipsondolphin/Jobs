import Link from "next/link";
import { Laptop, Megaphone, Palette, Landmark, HeartPulse, GraduationCap, MoreHorizontal } from "lucide-react";

const CATEGORIES = [
  { label: "Technology", icon: Laptop, href: "/jobs?q=technology" },
  { label: "Marketing", icon: Megaphone, href: "/jobs?q=marketing" },
  { label: "Design", icon: Palette, href: "/jobs?q=design" },
  { label: "Finance", icon: Landmark, href: "/jobs?q=finance" },
  { label: "Healthcare", icon: HeartPulse, href: "/jobs?q=healthcare" },
  { label: "Education", icon: GraduationCap, href: "/jobs?q=education" },
  { label: "More", icon: MoreHorizontal, href: "/jobs" },
];

export function CategoryGrid() {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-7">
      {CATEGORIES.map(({ label, icon: Icon, href }) => (
        <Link key={label} href={href} className="card card-hover flex flex-col items-center justify-center gap-2 px-3 py-5 text-center">
          <span className="flex h-10 w-10 items-center justify-center rounded-lg" style={{ background: "var(--brand-subtle)", color: "var(--brand-primary)" }}>
            <Icon size={20} aria-hidden />
          </span>
          <span className="text-sm font-medium" style={{ color: "var(--text-primary)" }}>{label}</span>
        </Link>
      ))}
    </div>
  );
}
