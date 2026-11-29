import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Offline" };

export default function OfflinePage() {
  return (
    <div className="container-page max-w-md py-16 text-center">
      <h1 className="text-2xl font-bold" style={{ color: "var(--text-primary)" }}>You are offline</h1>
      <p className="mt-2 text-sm" style={{ color: "var(--text-secondary)" }}>Reconnect to load fresh jobs and applications.</p>
      <Link href="/" className="btn btn-primary btn-sm mt-4">Try again</Link>
    </div>
  );
}
