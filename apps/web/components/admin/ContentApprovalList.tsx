"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
export function ContentApprovalList({ posts }: { posts: any[] }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  async function approve(id: string) {
    const res = await fetch("/api/admin-content", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "approve", id }) });
    setMessage(res.ok ? "Approved." : "Could not approve.");
    if (res.ok) router.refresh();
  }
  return (
    <section className="card mt-5 p-5">
      <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Posts</h2>
      <ul className="mt-2 space-y-2 text-sm" style={{ color: "var(--text-secondary)" }}>
        {posts.map((post) => (
          <li key={post.id} className="flex items-center justify-between gap-2">
            <span>{post.title} · {post.status}{post.approval_status === "pending" ? " · pending approval" : ""}</span>
            {post.approval_status === "pending" ? <button className="btn btn-primary btn-sm" type="button" onClick={() => approve(post.id)}>Approve</button> : null}
          </li>
        ))}
      </ul>
      {message ? <p className="mt-2 text-xs" style={{ color: "var(--text-muted)" }}>{message}</p> : null}
    </section>
  );
}
