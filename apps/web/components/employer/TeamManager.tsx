"use client";
import { useEffect, useState } from "react";

interface Member { user_id: string; email: string; full_name: string; role: string }
interface Invitation { id: string; email: string; role: string; status: string }

export function TeamManager() {
  const [members, setMembers] = useState<Member[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("recruiter");
  const [message, setMessage] = useState("");

  async function load() {
    const data = await fetch("/api/orgs/members").then((res) => res.json()).catch(() => ({}));
    setMembers(data.members ?? []); setInvitations(data.invitations ?? []);
  }
  useEffect(() => { void load(); }, []);

  async function invite(event: React.FormEvent) {
    event.preventDefault();
    const res = await fetch("/api/orgs/members", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, role }) });
    const data = await res.json().catch(() => ({}));
    setMessage(res.ok ? (data.devToken ? "Invitation created (development token available)." : "Invitation sent.") : data.detail ?? "Could not invite.");
    if (res.ok) { setEmail(""); await load(); }
  }
  async function changeRole(userId: string, role: string) {
    await fetch("/api/orgs/members", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId, role }) });
    await load();
  }
  async function remove(userId: string) {
    const res = await fetch("/api/orgs/members?userId=" + userId, { method: "DELETE" });
    setMessage(res.ok ? "Member removed." : "Could not remove member.");
    await load();
  }

  return (
    <div className="mt-5">
      <form onSubmit={invite} className="card grid gap-2 p-4 sm:grid-cols-[1fr_180px_auto]">
        <input className="input" type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="teammate@company.com" aria-label="Teammate email" required />
        <select className="input" value={role} onChange={(event) => setRole(event.target.value)} aria-label="Role">
          <option value="recruiter">Recruiter</option><option value="hiring_manager">Hiring manager</option><option value="employer_admin">Administrator</option><option value="consultant">External consultant</option>
        </select>
        <button className="btn btn-primary btn-sm" type="submit">Invite</button>
      </form>
      {message ? <p className="mt-2 text-xs" style={{ color: "var(--text-muted)" }}>{message}</p> : null}
      <section className="card mt-4 overflow-hidden">
        <table className="table-base">
          <caption className="sr-only">Organisation members</caption>
          <thead><tr><th scope="col">Name</th><th scope="col">Email</th><th scope="col">Role</th><th scope="col">Action</th></tr></thead>
          <tbody>{members.map((member) => <tr key={member.user_id}><td>{member.full_name}</td><td>{member.email}</td><td><select className="input" value={member.role} onChange={(event) => changeRole(member.user_id, event.target.value)} aria-label={"Role for " + member.email}><option value="recruiter">Recruiter</option><option value="hiring_manager">Hiring manager</option><option value="employer_admin">Administrator</option><option value="employer_owner">Owner</option><option value="consultant">External consultant</option></select></td><td><button className="btn btn-secondary btn-sm" type="button" onClick={() => remove(member.user_id)}>Remove</button></td></tr>)}</tbody>
        </table>
      </section>
      <section className="card mt-4 p-4">
        <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Pending invitations</h2>
        {invitations.length === 0 ? <p className="mt-2 text-sm" style={{ color: "var(--text-muted)" }}>No pending invitations.</p> : invitations.map((invitation) => <p key={invitation.id} className="mt-1 text-sm" style={{ color: "var(--text-secondary)" }}>{invitation.email} · {invitation.role}</p>)}
      </section>
    </div>
  );
}
