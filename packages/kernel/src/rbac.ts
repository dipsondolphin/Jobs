/**
 * Permission catalogue — the single authority for authorisation checks.
 * Roles are bundles; permissions are the unit checked by services.
 */
export const PERMISSIONS = [
  "profile.read", "profile.write", "profile.export",
  "applications.read", "applications.write", "applications.withdraw",
  "jobs.read", "jobs.write", "jobs.publish", "jobs.approve", "jobs.delete",
  "candidates.search", "candidates.contact",
  "ats.read", "ats.write", "ats.interview", "ats.offer",
  "org.read", "org.write", "org.verify", "org.billing",
  "universities.read", "universities.write", "universities.verify",
  "career.read", "career.write", "career.verify_credential",
  "referrals.read", "referrals.manage",
  "billing.read", "billing.write", "pricing.manage",
  "admin.config", "admin.users", "admin.tenants",
  "audit.read", "moderation.manage", "analytics.read",
  "integrations.manage", "webhooks.manage", "ai.use",
  "support.manage", "security.manage",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export const ROLES: Record<string, Permission[]> = {
  candidate: [
    "profile.read", "profile.write", "profile.export",
    "applications.read", "applications.write", "applications.withdraw",
    "jobs.read", "career.read", "career.write", "referrals.read",
  ],
  student: [
    "profile.read", "profile.write", "profile.export",
    "applications.read", "applications.write", "applications.withdraw",
    "jobs.read", "career.read", "career.write", "referrals.read",
  ],
  employer_owner: [
    "profile.read", "profile.write", "jobs.read", "jobs.write", "jobs.publish", "jobs.delete",
    "applications.read", "ats.read", "ats.write", "ats.interview", "ats.offer",
    "candidates.search", "candidates.contact", "org.read", "org.write", "org.billing",
    "billing.read", "billing.write", "analytics.read", "career.read",
  ],
  employer_admin: [
    "profile.read", "profile.write", "jobs.read", "jobs.write", "jobs.publish", "jobs.approve",
    "applications.read", "ats.read", "ats.write", "ats.interview", "ats.offer",
    "candidates.search", "candidates.contact", "org.read", "org.write", "org.verify",
    "billing.read", "analytics.read", "career.read",
  ],
  recruiter: [
    "profile.read", "jobs.read", "jobs.write", "jobs.publish",
    "applications.read", "ats.read", "ats.write", "ats.interview",
    "candidates.search", "candidates.contact", "org.read", "analytics.read",
  ],
  hiring_manager: [
    "profile.read", "jobs.read", "applications.read", "ats.read", "ats.interview",
    "candidates.search", "org.read", "analytics.read",
  ],
  university_admin: [
    "profile.read", "profile.write", "universities.read", "universities.write", "universities.verify",
    "career.read", "career.write", "career.verify_credential", "analytics.read", "jobs.read",
  ],
  university_staff: [
    "profile.read", "universities.read", "career.read", "career.verify_credential", "jobs.read",
  ],
  partner_admin: ["profile.read", "integrations.manage", "webhooks.manage", "analytics.read", "referrals.manage"],
  support_agent: ["profile.read", "admin.users", "support.manage", "audit.read", "moderation.manage"],
  trust_safety: ["moderation.manage", "audit.read", "security.manage", "profile.read"],
  finance_admin: ["billing.read", "billing.write", "pricing.manage", "audit.read", "analytics.read"],
  seo_admin: ["admin.config", "analytics.read", "jobs.read"],
  security_admin: ["security.manage", "audit.read", "admin.users"],
  compliance_admin: ["audit.read", "compliance.manage" as Permission, "moderation.manage"],
  auditor: ["audit.read", "billing.read", "analytics.read", "profile.read"],
  super_admin: ["*" as Permission],
};

export function permissionsForRoles(roles: string[]): string[] {
  const set = new Set<string>();
  for (const role of roles) {
    const perms = ROLES[role];
    if (!perms) continue;
    for (const p of perms) set.add(p);
  }
  // Expand the super-admin wildcard into explicit permissions so tokens and UIs
  // can make positive checks without understanding the wildcard convention.
  if (set.has("*")) return [...PERMISSIONS].sort();
  return [...set].sort();
}
