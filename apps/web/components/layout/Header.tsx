"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { Menu, X, BriefcaseBusiness } from "lucide-react";
import clsx from "clsx";
import { ThemeToggle } from "./ThemeToggle";

const NAV_FR: Record<string, string> = { Jobs: "Emplois", Companies: "Entreprises", Universities: "Universités", Salaries: "Salaires", Students: "Étudiants", Pricing: "Tarifs", Status: "Statut" };

const NAV_AR: Record<string, string> = { Jobs: "وظائف", Companies: "شركات", Universities: "جامعات", Salaries: "رواتب", Students: "طلاب", Pricing: "الأسعار", Status: "الحالة" };

const NAV = [
  { href: "/jobs", label: "Jobs" },
  { href: "/companies", label: "Companies" },
  { href: "/universities", label: "Universities" },
  { href: "/salaries", label: "Salaries" },
  { href: "/students", label: "Students" },
  { href: "/pricing", label: "Pricing" },
  { href: "/status", label: "Status" },
];

export function Header({ signedIn, kind, locale = "en" }: { signedIn: boolean; kind?: string; locale?: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  async function signOut() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/");
    router.refresh();
  }
  const label = (value: string) => locale === "fr" ? (NAV_FR[value] ?? value) : locale === "ar" ? (NAV_AR[value] ?? value) : value;
  function setLocale(next: string) { document.cookie = "dexxa_locale=" + next + "; path=/; max-age=31536000"; router.refresh(); }
  const dashboard = kind === "employer" || kind === "recruiter" || kind === "university" ? "/employer" : "/dashboard";

  return (
    <header className="sticky top-0 z-30 border-b" style={{ background: "color-mix(in srgb, var(--surface) 92%, transparent)", borderColor: "var(--border)", backdropFilter: "blur(10px)" }}>
      <div className="container-page flex h-16 items-center justify-between gap-4">
        <div className="flex items-center gap-7">
          <Link href="/" className="flex items-center gap-2 font-semibold" style={{ color: "var(--text-primary)" }}>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg" style={{ background: "linear-gradient(135deg, #7c3aed, #4c1d95)" }}>
              <BriefcaseBusiness size={17} color="#fff" aria-hidden />
            </span>
            <span className="text-[17px] tracking-tight">Dexxa Jobs</span>
            <span className="badge badge-brand ml-1 hidden sm:inline">OS</span>
          </Link>
          <nav className="hidden lg:flex items-center gap-1" aria-label="Primary">
            {NAV.map((item) => {
              const active = pathname === item.href || pathname.startsWith(item.href + "/");
              return (
                <Link key={item.href} href={item.href} className={clsx("rounded-md px-3 py-2 text-sm font-medium transition-colors", active && "text-[var(--brand-primary)]")}
                  style={{ color: active ? undefined : "var(--text-secondary)", background: active ? "var(--brand-subtle)" : undefined }}
                  aria-current={active ? "page" : undefined}>
                  {label(item.label)}
                </Link>
              );
            })}
          </nav>
        </div>
        <div className="flex items-center gap-1.5">
          <select aria-label="Language" className="input h-8 w-auto py-0 text-xs" value={locale} onChange={(event) => setLocale(event.target.value)}><option value="en">EN</option><option value="fr">FR</option><option value="ar">AR</option></select><ThemeToggle />
          {signedIn ? (
            <>
              <Link href={dashboard} className="btn btn-primary btn-sm">Dashboard</Link>
              <button type="button" onClick={signOut} className="btn btn-ghost btn-sm">Log out</button>
            </>
          ) : (
            <>
              <Link href="/login" className="btn btn-ghost btn-sm hidden sm:inline-flex">Log in</Link>
              <Link href="/register" className="btn btn-primary btn-sm">Sign up</Link>
            </>
          )}
          <button type="button" className="btn btn-ghost btn-sm lg:hidden" aria-label="Open menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
            {open ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </div>
      {open ? (
        <div className="lg:hidden border-t" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
          <nav className="container-page flex flex-col py-2" aria-label="Mobile">
            {NAV.map((item) => (
              <Link key={item.href} href={item.href} onClick={() => setOpen(false)} className="rounded-md px-3 py-3 text-sm font-medium" style={{ color: "var(--text-secondary)" }}>
                {item.label}
              </Link>
            ))}
            {!signedIn ? <Link href="/login" onClick={() => setOpen(false)} className="rounded-md px-3 py-3 text-sm font-medium" style={{ color: "var(--text-secondary)" }}>Log in</Link> : null}
          </nav>
        </div>
      ) : null}
    </header>
  );
}
