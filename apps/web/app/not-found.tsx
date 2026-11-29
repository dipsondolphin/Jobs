import Link from "next/link";

export default function NotFound() {
  return (
    <div className="container-page flex min-h-[60vh] flex-col items-center justify-center text-center">
      <p className="eyebrow">404</p>
      <h1 className="mt-2 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>We could not find that page</h1>
      <p className="mt-2 max-w-md text-sm" style={{ color: "var(--text-muted)" }}>The vacancy may have closed or the link may be incorrect. Search live roles instead.</p>
      <div className="mt-5 flex gap-2">
        <Link href="/jobs" className="btn btn-primary">Browse jobs</Link>
        <Link href="/" className="btn btn-secondary">Go home</Link>
      </div>
    </div>
  );
}
