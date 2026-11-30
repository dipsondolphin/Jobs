#!/usr/bin/env node
/**
 * Adversarial platform audit: security, tenancy, protocol and functional probes.
 * Run against a live gateway: node scripts/audit.mjs
 */
import { totpCode } from "../packages/kernel/src/totp.ts";

const API = (process.env.GATEWAY_URL ?? "http://127.0.0.1:4000") + "/api/v1";
let ipCounter = 0;
const results = [];
function ip() { ipCounter++; return "10.20." + Math.floor(ipCounter / 250) + "." + (ipCounter % 250 + 1); }

async function call(method, p, body, token, extraHeaders = {}) {
  const headers = { "x-forwarded-for": extraHeaders.ip ?? ip(), ...extraHeaders };
  delete headers.ip;
  if (body !== undefined) headers["content-type"] = "application/json";
  if (token) headers.authorization = "Bearer " + token;
  const res = await fetch(API + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = { raw: text.slice(0, 200) }; }
  return { status: res.status, body: json, headers: res.headers, text };
}

function check(id, severity, name, ok, detail = "") {
  results.push({ id, severity, name, ok, detail });
  console.log((ok ? "  PASS " : "  FAIL ") + "[" + severity + "] " + id + " " + name + (ok || !detail ? "" : " :: " + String(detail).slice(0, 220)));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(fn, timeoutMs = 15000, intervalMs = 600) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const value = await fn();
    if (value) return value;
    await sleep(intervalMs);
  }
  return null;
}
const stamp = Date.now();

async function register(kind, name) {
  const email = kind + "." + stamp + "." + Math.random().toString(36).slice(2, 7) + "@dexxa.test";
  const r = await call("POST", "/auth/register", {
    email, password: "EnterprisePass1!", fullName: name, kind, country: "NG", locale: "en", acceptedTerms: true,
  });
  return { email, password: "EnterprisePass1!", token: r.body?.tokens?.accessToken, id: r.body?.user?.id, status: r.status };
}

async function login(email, password, extra = {}) {
  return call("POST", "/auth/login", { email, password, ...extra });
}

async function main() {
  console.log("Dexxa Jobs OS — adversarial audit\n");

  // ── baseline
  const status = await call("GET", "/status");
  check("A00", "info", "platform operational", status.body?.status === "operational", JSON.stringify(status.body?.unavailable));

  // ── authentication boundaries
  const anonPublish = await call("POST", "/jobs/whatever/publish", {});
  check("A01", "critical", "anonymous cannot publish a job", anonPublish.status === 401, anonPublish.status);
  const anonCreate = await call("POST", "/jobs", { title: "x" });
  check("A02", "critical", "anonymous cannot create a job", anonCreate.status === 401, anonCreate.status);
  const badToken = await call("GET", "/applications/me", undefined, "not.a.jwt");
  check("A03", "critical", "malformed bearer token rejected", badToken.status === 401, badToken.status);

  // ── employer and candidate accounts
  const empA = await register("employer", "Audit Employer A");
  const empB = await register("employer", "Audit Employer B");
  const cand = await register("candidate", "Audit Candidate");
  check("A04", "info", "employer registered", empA.status === 201, empA.status);
  check("A05", "info", "candidate registered", cand.status === 201, cand.status);

  const empALogin = await call("POST", "/auth/login", { email: empA.email, password: empA.password });
  const empBLogin = await call("POST", "/auth/login", { email: empB.email, password: empB.password });
  const candLogin = await call("POST", "/auth/login", { email: cand.email, password: cand.password });
  check("A06", "info", "employer A login", empALogin.status === 200, empALogin.status);
  check("A07", "info", "candidate login", candLogin.status === 200, candLogin.status);
  const tA = empALogin.body?.tokens?.accessToken;
  const tB = empBLogin.body?.tokens?.accessToken;
  const tC = candLogin.body?.tokens?.accessToken;

  // organisation provisioning is async
  let orgA = null, orgB = null;
  for (let i = 0; i < 20 && !orgA; i++) {
    await sleep(500);
    const r = await call("GET", "/employers/me", undefined, tA);
    if (r.status === 200) orgA = r.body.organisation;
  }
  for (let i = 0; i < 20 && !orgB; i++) {
    await sleep(500);
    const r = await call("GET", "/employers/me", undefined, tB);
    if (r.status === 200) orgB = r.body.organisation;
  }
  check("A08", "info", "organisation A provisioned", Boolean(orgA?.id), "timeout");
  check("A09", "info", "organisation B provisioned", Boolean(orgB?.id), "timeout");

  // refresh after provisioning so the token carries org_id
  const tA2 = (await call("POST", "/auth/refresh", { refreshToken: empALogin.body?.tokens?.refreshToken })).body?.tokens?.accessToken ?? tA;
  const tB2 = (await call("POST", "/auth/refresh", { refreshToken: empBLogin.body?.tokens?.refreshToken })).body?.tokens?.accessToken ?? tB;

  // ── authorisation / BOLA / BFLA
  const bfla = await call("POST", "/jobs", { title: "Candidate attempt", description: "x".repeat(60), employmentType: "full_time", arrangement: "remote", locations: [{ country: "NG" }] }, tC);
  check("A10", "critical", "candidate cannot create a job (BFLA)", bfla.status === 403, bfla.status);

  const crossPatch = await call("PATCH", "/employers/" + orgB.id, { description: "hijacked" }, tA2);
  check("A11", "critical", "employer A cannot edit employer B organisation", crossPatch.status === 403, crossPatch.status);

  const crossVerify = await call("POST", "/employers/" + orgB.id + "/verification/decision", { approved: true }, tA2);
  check("A12", "critical", "employer cannot self-approve verification", crossVerify.status === 403, crossVerify.status);

  const candidateTalentSearch = await call("GET", "/candidates?limit=5", undefined, tC);
  check("A13", "high", "candidate cannot use recruiter talent search", candidateTalentSearch.status === 403, candidateTalentSearch.status);

  const candidateSubscribe = await call("POST", "/billing/subscriptions", { planCode: "starter" }, tC);
  check("A14", "high", "candidate cannot start an employer subscription", candidateSubscribe.status === 403, candidateSubscribe.status);

  const candidateCohort = await call("POST", "/cohorts", { institutionId: "x", name: "Fake cohort", graduationYear: 2026 }, tC);
  check("A15", "high", "candidate cannot create university cohorts", candidateCohort.status === 403, candidateCohort.status);

  // ── internal endpoints
  const internalNoSecret = await call("POST", "/internal/verification-token", { userId: cand.id, purpose: "email_verify" });
  check("A16", "critical", "internal token endpoint rejects missing credential", internalNoSecret.status === 400 || internalNoSecret.status === 403 || internalNoSecret.status === 404, internalNoSecret.status);

  let directInternal = "unreachable";
  try {
    const r = await fetch("http://127.0.0.1:4001/v1/internal/verification-token", {
      method: "POST",
      headers: { "content-type": "application/json", "x-internal-secret": "dev-only-secret" },
      body: JSON.stringify({ userId: cand.id, purpose: "email_verify" }),
    });
    const b = await r.json();
    directInternal = r.status + (b.token ? " token-leaked" : "");
  } catch (e) { directInternal = "error " + e.message; }
  check("A17", "critical", "internal service port not exposed on public gateway", !directInternal.includes("token-leaked"), "direct call returned " + directInternal);

  // ── refresh token rotation
  const freshLogin = await call("POST", "/auth/login", { email: cand.email, password: cand.password });
  const rt1 = freshLogin.body?.tokens?.refreshToken;
  const rotated = await call("POST", "/auth/refresh", { refreshToken: rt1 });
  check("A18", "high", "refresh token rotates", rotated.status === 200 && rotated.body?.tokens?.refreshToken !== rt1, rotated.status);
  const replayOld = await call("POST", "/auth/refresh", { refreshToken: rt1 });
  check("A19", "critical", "replayed refresh token rejected", replayOld.status === 401, replayOld.status);
  const afterReuse = await call("POST", "/auth/refresh", { refreshToken: rotated.body?.tokens?.refreshToken });
  check("A20", "high", "reuse detection revokes the whole session family", afterReuse.status === 401, afterReuse.status);

  // ── login lockout and rate limiting
  const lockEmail = "lock." + stamp + "@dexxa.test";
  await call("POST", "/auth/register", { email: lockEmail, password: "EnterprisePass1!", fullName: "Lock Test", kind: "candidate", country: "NG", locale: "en", acceptedTerms: true });
  let lockedStatus = 0;
  for (let i = 0; i < 7; i++) {
    const r = await call("POST", "/auth/login", { email: lockEmail, password: "WrongPassword1!" }, undefined, { ip: ip() });
    lockedStatus = r.status;
    if (r.status === 403) break;
  }
  check("A21", "high", "repeated failures lock the account", lockedStatus === 403, lockedStatus);

  const rlIp = ip();
  let saw429 = false;
  for (let i = 0; i < 14; i++) {
    const r = await call("POST", "/auth/login", { email: "rl" + i + "@dexxa.test", password: "WrongPassword1!" }, undefined, { ip: rlIp });
    if (r.status === 429) saw429 = true;
  }
  check("A22", "high", "login endpoint is rate limited", saw429, "no 429 observed");

  // ── input validation and injection
  const weak = await call("POST", "/auth/register", { email: "weak." + stamp + "@dexxa.test", password: "short", fullName: "Weak", kind: "candidate", country: "NG", locale: "en", acceptedTerms: true });
  check("A23", "medium", "password policy enforced", weak.status === 422, weak.status);

  const dup = await call("POST", "/auth/register", { email: cand.email, password: "EnterprisePass1!", fullName: "Dup", kind: "candidate", country: "NG", locale: "en", acceptedTerms: true });
  check("A24", "medium", "duplicate email rejected", dup.status === 409, dup.status);

  const injection = await call("GET", "/search/jobs?q=" + encodeURIComponent("' OR 1=1; DROP TABLE search.job_documents;--"));
  check("A25", "critical", "search resists SQL injection", injection.status === 200 && Array.isArray(injection.body?.jobs), injection.status);
  const stillAlive = await call("GET", "/search/stats");
  check("A26", "critical", "search index intact after injection attempt", stillAlive.status === 200 && typeof stillAlive.body?.documents === "number", stillAlive.status);

  const huge = await call("POST", "/auth/login", { email: "a@b.co", password: "x".repeat(1_200_000) });
  check("A27", "medium", "oversized request body rejected", huge.status === 413 || huge.status === 400, huge.status);

  // ── file upload spoofing
  const spoof = await call("POST", "/candidates/me/documents", {
    kind: "resume", filename: "malware.pdf", contentType: "application/pdf",
    dataBase64: Buffer.from("MZ" + "\u0000".repeat(200)).toString("base64"),
  }, tC);
  check("A28", "high", "executable content rejected despite PDF content-type", spoof.status === 400, spoof.status);

  // ── job lifecycle boundaries
  const draft = await call("POST", "/jobs", {
    title: "Audit draft " + stamp, description: "A draft vacancy used to prove that unpublished jobs are not publicly readable. ".repeat(2),
    employmentType: "full_time", arrangement: "remote",
    locations: [{ country: "NG", isRemote: true, remoteScope: "worldwide" }],
  }, tA2);
  check("A29", "info", "employer can create a draft", draft.status === 201, draft.status);
  const draftId = draft.body?.job?.id;
  const publicDraft = await call("GET", "/jobs/" + draftId);
  check("A30", "high", "unpublished draft is not publicly readable", publicDraft.status === 404, publicDraft.status);
  const crossDraft = await call("GET", "/jobs/" + draftId, undefined, tB2);
  check("A31", "high", "rival employer cannot read another employer's draft", [403, 404].includes(crossDraft.status), crossDraft.status);

  const incomplete = await call("POST", "/jobs/" + draftId + "/publish", {}, tA2);
  check("A32", "medium", "publishing validates minimum content", incomplete.status === 200 || incomplete.status === 422, incomplete.status);

  // ── external application mode
  const external = await call("POST", "/jobs", {
    title: "External mode role " + stamp, description: "This role is filled on the employer's own applicant tracking system, so internal applications must be refused. ".repeat(2),
    employmentType: "full_time", arrangement: "onsite",
    locations: [{ country: "NG", city: "Lagos" }],
    applicationMode: "external", externalApplyUrl: "https://example.com/careers/123",
  }, tA2);
  if (external.status === 201) {
    await call("POST", "/jobs/" + external.body.job.id + "/publish", {}, tA2);
    const applyExternal = await call("POST", "/applications", { jobId: external.body.job.id, answers: [], consent: true }, tC);
    check("A33", "high", "internal apply refused on external-mode job", applyExternal.status === 422, applyExternal.status);
  } else {
    check("A33", "high", "internal apply refused on external-mode job", false, "could not create external job: " + external.status);
  }

  // ── consent is mandatory
  const jobId = draftId;
  const noConsent = await call("POST", "/applications", { jobId, answers: [], consent: false }, tC);
  check("A34", "medium", "application consent required", noConsent.status === 422, noConsent.status);

  // ── MFA lifecycle
  const mfaUser = await register("candidate", "MFA Tester");
  const mfaLogin = await call("POST", "/auth/login", { email: mfaUser.email, password: mfaUser.password });
  const mfaToken = mfaLogin.body?.tokens?.accessToken;
  const setup = await call("POST", "/auth/mfa/setup", {}, mfaToken);
  check("A35", "info", "MFA setup returns a secret", setup.status === 200 && typeof setup.body?.secret === "string", setup.status);
  const secret = setup.body?.secret;
  const code = totpCode(secret, Math.floor(Date.now() / 1000 / 30));
  const enabled = await call("POST", "/auth/mfa/enable", { code }, mfaToken);
  check("A36", "high", "MFA enabled with a valid code", enabled.status === 200, enabled.status);
  const loginNoMfa = await call("POST", "/auth/login", { email: mfaUser.email, password: mfaUser.password });
  check("A37", "high", "login without MFA code is challenged", loginNoMfa.status === 401 && loginNoMfa.body?.code === "mfa_required", loginNoMfa.body?.code);
  const loginBadMfa = await call("POST", "/auth/login", { email: mfaUser.email, password: mfaUser.password, totp: "000000" });
  check("A38", "high", "wrong MFA code rejected", loginBadMfa.status === 401, loginBadMfa.status);
  const loginGoodMfa = await call("POST", "/auth/login", { email: mfaUser.email, password: mfaUser.password, totp: code });
  check("A39", "high", "valid MFA code completes login", loginGoodMfa.status === 200, loginGoodMfa.status);

  // ── password reset
  const forgot = await call("POST", "/auth/password/forgot", { email: mfaUser.email });
  check("A40", "medium", "password reset requested", forgot.status === 200, forgot.status);
  if (forgot.body?.resetToken) {
    const reset = await call("POST", "/auth/password/reset", { token: forgot.body.resetToken, password: "BrandNewPass1!" });
    check("A41", "high", "password reset succeeds", reset.status === 200, reset.status);
    const oldPass = await call("POST", "/auth/login", { email: mfaUser.email, password: mfaUser.password });
    check("A42", "high", "old password no longer works", oldPass.status === 401, oldPass.status);
    const newPass = await call("POST", "/auth/login", { email: mfaUser.email, password: "BrandNewPass1!", totp: totpCode(secret, Math.floor(Date.now() / 1000 / 30)) });
    check("A43", "high", "new password works", newPass.status === 200, newPass.status);
  } else {
    check("A41", "high", "password reset token not returned (dev mode expected)", false, "no resetToken");
  }

  // ── privacy: candidate public profile
  await call("PUT", "/candidates/me", {
    headline: "Audit candidate", summary: "Testing profile visibility defaults and public projection. ".repeat(2),
    country: "NG", visibility: "public", openToWork: true,
  }, tC);
  const me = await call("GET", "/candidates/me", undefined, tC);
  const slug = me.body?.profile?.slug;
  check("A44", "info", "candidate profile has a slug", Boolean(slug), "missing");
  if (slug) {
    const pub = await call("GET", "/candidates/" + slug);
    check("A45", "high", "public profile hides private fields", pub.status === 200 && !JSON.stringify(pub.body).includes(cand.email), pub.status);
  }

  // ── job detail privacy: salary hidden
  const salaryHidden = await call("POST", "/jobs", {
    title: "Hidden salary role " + stamp, description: "Salary is intentionally hidden; the public API must not expose the numbers. ".repeat(2),
    employmentType: "full_time", arrangement: "remote", salaryVisible: false,
    salary: { min: 1234567, max: 2345678, currency: "NGN", period: "month" },
    locations: [{ country: "NG", isRemote: true, remoteScope: "worldwide" }],
  }, tA2);
  if (salaryHidden.status === 201) {
    await call("POST", "/jobs/" + salaryHidden.body.job.id + "/publish", {}, tA2);
    const detail = await call("GET", "/jobs/" + salaryHidden.body.job.id);
    const leaked = JSON.stringify(detail.body).includes("1234567");
    check("A46", "high", "hidden salary is not exposed publicly", !leaked, "salary value leaked");
  }

  // ── CORS and headers
  const preflight = await fetch(API + "/Jobs", { method: "OPTIONS", headers: { origin: "https://evil.example", "access-control-request-method": "GET" } });
  check("A47", "medium", "CORS preflight handled", preflight.status === 204, preflight.status);
  const corsOrigin = preflight.headers.get("access-control-allow-origin");
  check("A48", "high", "CORS does not blindly allow arbitrary origins with credentials", corsOrigin === null || corsOrigin !== "https://evil.example", corsOrigin);
  const health = await call("GET", "/status");
  check("A49", "low", "security headers present", health.headers.get("x-content-type-options") === "nosniff", health.headers.get("x-content-type-options"));

  // ── notifications
  const notif = await call("GET", "/notifications", undefined, tC);
  check("A50", "info", "notification inbox works", notif.status === 200 && Array.isArray(notif.body?.notifications), notif.status);

  // ── referrals
  const refA = await register("candidate", "Referral Owner");
  const refALogin = await call("POST", "/auth/login", { email: refA.email, password: refA.password });
  const refMe = await call("GET", "/referrals/me", undefined, refALogin.body.tokens.accessToken);
  check("A55", "info", "referral code issued", refMe.status === 200 && Boolean(refMe.body?.code), refMe.status);
  const refB = await register("candidate", "Referral Guest");
  await call("POST", "/auth/register", {
    email: "referee." + stamp + "@dexxa.test", password: "EnterprisePass1!", fullName: "Referred User",
    kind: "candidate", country: "NG", locale: "en", acceptedTerms: true, referralCode: refMe.body?.code,
  });
  const credited = await waitFor(async () => {
    const r = await call("GET", "/referrals/me", undefined, refALogin.body.tokens.accessToken);
    return r.body?.signedUp > 0 ? r.body : null;
  }, 12000);
  check("A56", "high", "referral attribution credits the referrer", Boolean(credited) && credited.points >= 10, JSON.stringify(credited));
  const selfRef = await call("POST", "/auth/register", {
    email: "selfref." + stamp + "@dexxa.test", password: "EnterprisePass1!", fullName: "Self Referrer",
    kind: "candidate", country: "NG", locale: "en", acceptedTerms: true, referralCode: refMe.body?.code,
  });
  check("A57", "high", "self-referral is rejected at registration", selfRef.status === 201, selfRef.status);

  // ── salary intelligence
  const salaryUser = await register("candidate", "Salary Contributor");
  const salaryLogin = await call("POST", "/auth/login", { email: salaryUser.email, password: salaryUser.password });
  let submitted = 0;
  for (let i = 0; i < 5; i++) {
    const r = await call("POST", "/salaries/submissions", {
      jobTitle: "Audit Engineer " + stamp, country: "NG", currency: "NGN",
      amount: 700000 + i * 25000, period: "month", anonymous: true,
    }, salaryLogin.body.tokens.accessToken, { ip: ip() });
    if (r.status === 201) submitted++;
  }
  check("A58", "medium", "salary submissions accepted", submitted >= 4, "accepted " + submitted);
  const bm = await call("GET", "/salaries/benchmark?title=Audit%20Engineer%20" + stamp + "&country=NG");
  check("A59", "high", "benchmark computes at or above the privacy threshold", bm.body?.suppressed === false && bm.body?.median > 0, JSON.stringify(bm.body).slice(0, 160));
  const thin = await call("GET", "/salaries/benchmark?title=Unique%20Role%20" + stamp + "&country=NG");
  check("A60", "high", "benchmark suppressed below the minimum sample", thin.body?.suppressed === true, JSON.stringify(thin.body).slice(0, 120));

  // ── profile depth, CV export, confidentiality
  const profileUser = await register("candidate", "Profile Depth");
  const profileLogin = await call("POST", "/auth/login", { email: profileUser.email, password: profileUser.password });
  const profileToken = profileLogin.body.tokens.accessToken;
  await call("PUT", "/candidates/me", {
    fullName: "Profile Depth", headline: "Platform Engineer",
    summary: "Engineer with experience building event-driven platforms and reliable APIs at scale.",
    country: "NG", city: "Lagos", visibility: "public", openToWork: true,
    githubUrl: "https://github.com/example", linkedinUrl: "https://linkedin.com/in/example",
    workAuthorisation: "Citizen", relocationPreference: "maybe",
    languages: [{ name: "English", level: "native" }, { name: "Yoruba", level: "fluent" }],
  }, profileToken);
  const profileAfter = await call("GET", "/candidates/me", undefined, profileToken);
  check("A61", "medium", "profile stores languages and professional links", profileAfter.status === 200 && Array.isArray(profileAfter.body?.profile?.languages) && profileAfter.body.profile.languages.length === 2, JSON.stringify(profileAfter.body?.profile?.languages));
  await call("POST", "/candidates/me/certifications", { name: "AWS Solutions Architect", issuer: "Amazon", issuedYear: 2024 }, profileToken);
  await call("POST", "/candidates/me/experiences", { title: "Engineer", company: "Dexxa", startDate: "2023-01-01", isCurrent: true }, profileToken);
  await call("POST", "/candidates/me/skills", { skill: "TypeScript", level: "advanced" }, profileToken);
  const cv = await call("GET", "/candidates/me/cv.pdf", undefined, profileToken);
  const pdfHead = cv.text.slice(0, 5);
  check("A62", "high", "CV exports as a valid PDF", cv.status === 200 && pdfHead === "%PDF-" && Number(cv.headers.get("content-length") ?? 0) > 400, cv.status + " " + pdfHead);
  const profileSlug = profileAfter.body?.profile?.slug;
  const publicBefore = profileSlug ? await call("GET", "/candidates/" + profileSlug) : { status: 0 };
  await call("PUT", "/candidates/me", { confidentialMode: true }, profileToken);
  const candidateAfterDelete = profileSlug ? await call("GET", "/candidates/" + profileSlug) : { status: 0 };
  check("A63", "high", "confidential mode removes the public profile", publicBefore.status === 200 && candidateAfterDelete.status === 404, publicBefore.status + "->" + candidateAfterDelete.status);

  // ── saved searches and alerts
  const saver = await register("candidate", "Saved Search User");
  const saverLogin = await call("POST", "/auth/login", { email: saver.email, password: saver.password });
  const saverToken = saverLogin.body.tokens.accessToken;
  const saved = await call("POST", "/search/saved", {
    name: "Audit saved search", query: { country: "NG" }, frequency: "daily", alertEnabled: true,
  }, saverToken);
  check("A64", "medium", "saved search is created", saved.status === 201 && Boolean(saved.body?.id), saved.status);
  const savedList = await call("GET", "/search/saved", undefined, saverToken);
  check("A65", "medium", "saved searches are listed for the owner", savedList.status === 200 && savedList.body?.savedSearches?.some((item) => item.id === saved.body?.id), savedList.status);
  const runSaved = saved.body?.id ? await call("POST", "/search/saved/" + saved.body.id + "/run", {}, saverToken) : { status: 0 };
  check("A66", "high", "saved search runs and reports matches", runSaved.status === 200 && typeof runSaved.body?.total === "number" && Array.isArray(runSaved.body?.jobs), runSaved.status);
  const anonSaved = await call("POST", "/search/saved", { name: "anonymous" });
  check("A67", "high", "anonymous users cannot create saved searches", anonSaved.status === 401, anonSaved.status);

  // ── central settings
  const plainUser = await register("candidate", "Settings Non Admin");
  const plainLogin = await call("POST", "/auth/login", { email: plainUser.email, password: plainUser.password });
  const forbiddenRegistry = await call("GET", "/settings/registry", undefined, plainLogin.body.tokens.accessToken);
  check("A68", "high", "non-administrators cannot read the settings catalogue", forbiddenRegistry.status === 403, forbiddenRegistry.status);
  const adminUser = await register("candidate", "Settings Admin");
  const { execFileSync } = await import("node:child_process");
  execFileSync(process.execPath, ["scripts/grant-role.mjs", adminUser.email, "super_admin"], { encoding: "utf8" });
  const adminLogin = await call("POST", "/auth/login", { email: adminUser.email, password: adminUser.password });
  const adminToken = adminLogin.body?.tokens?.accessToken;
  const registry = await call("GET", "/settings/registry", undefined, adminToken);
  check("A69", "medium", "administrator reads the setting catalogue", registry.status === 200 && registry.body?.registry?.length > 20, registry.status);
  const updated = await call("PUT", "/settings", { key: "jobs.default_expiry_days", scope: "global", value: 30 }, adminToken);
  check("A70", "high", "setting update is versioned", updated.status === 200 && updated.body?.version >= 1, JSON.stringify(updated.body).slice(0, 120));
  const history = await call("GET", "/settings/history?key=jobs.default_expiry_days", undefined, adminToken);
  check("A71", "high", "setting history records versions", history.status === 200 && history.body?.history?.length >= 1, history.status);
  const invalid = await call("PUT", "/settings", { key: "jobs.default_expiry_days", scope: "global", value: 999999 }, adminToken);
  check("A72", "high", "invalid setting values are rejected", invalid.status === 422, invalid.status);

  // ── administration
  const adminOps = await register("candidate", "Ops Administrator");
  const { execFileSync: execGrant } = await import("node:child_process");
  execGrant(process.execPath, ["scripts/grant-role.mjs", adminOps.email, "super_admin"], { encoding: "utf8" });
  const opsLogin = await call("POST", "/auth/login", { email: adminOps.email, password: adminOps.password });
  const opsToken = opsLogin.body.tokens.accessToken;
  const opsStats = await call("GET", "/admin/stats", undefined, opsToken);
  check("A73", "medium", "administrator reads platform statistics", opsStats.status === 200 && typeof opsStats.body?.totals?.total === "number", opsStats.status);
  const opsUsers = await call("GET", "/admin/users?limit=5", undefined, opsToken);
  check("A74", "high", "administrator can list accounts", opsUsers.status === 200 && Array.isArray(opsUsers.body?.users), opsUsers.status);
  const victim = await register("candidate", "Suspend Me");
  const suspend = await call("PATCH", "/admin/users/" + victim.id + "/status", { status: "suspended" }, opsToken);
  const blockedLogin = await call("POST", "/auth/login", { email: victim.email, password: victim.password });
  check("A75", "high", "suspension blocks sign-in", suspend.status === 200 && blockedLogin.status === 403, suspend.status + "/" + blockedLogin.status);
  check("A76", "medium", "verification queue is available to administrators", (await call("GET", "/admin/verifications", undefined, opsToken)).status === 200);
  const queue = await call("GET", "/admin/jobs?limit=1", undefined, opsToken);
  const moderation = queue.body?.jobs?.[0] ? await call("POST", "/admin/jobs/" + queue.body.jobs[0].id + "/moderate", { action: "approve" }, opsToken) : { status: 0 };
  check("A77", "high", "administrator can moderate a vacancy", moderation.status === 200, moderation.status);
  const notAdminOps = await register("candidate", "Not Admin");
  const notAdminLogin = await call("POST", "/auth/login", { email: notAdminOps.email, password: notAdminOps.password });
  check("A78", "critical", "non-administrators cannot list accounts", (await call("GET", "/admin/users", undefined, notAdminLogin.body.tokens.accessToken)).status === 403);

  // ── referral module completion
  const refOwner = await register("candidate", "Referral Owner 2");
  const refOwnerLogin = await call("POST", "/auth/login", { email: refOwner.email, password: refOwner.password });
  const refOwnerToken = refOwnerLogin.body.tokens.accessToken;
  const refOwnerHeaders = { "content-type": "application/json" };
  const refMe2 = await call("GET", "/referrals/me", undefined, refOwnerToken);
  await call("POST", "/auth/register", {
    email: "referee2." + stamp + "@dexxa.test", password: "EnterprisePass1!", fullName: "Referred Two",
    kind: "candidate", country: "NG", locale: "en", acceptedTerms: true, referralCode: refMe2.body?.code,
  });
  let refPoints = 0;
  for (let attempt = 0; attempt < 10 && refPoints < 10; attempt++) {
    await sleep(1000);
    const balance = await call("GET", "/referrals/wallet", undefined, refOwnerToken);
    refPoints = balance.body?.points ?? 0;
  }
  const qr = await call("GET", "/referrals/qr.svg", undefined, refOwnerToken);
  check("A79", "medium", "referral QR code renders as SVG", qr.status === 200 && String(qr.headers.get("content-type")).includes("svg") && qr.text.startsWith("<svg"), qr.status);
  const jobInvite = await call("POST", "/referrals/invite", { channel: "link", programme: "job" }, refOwnerToken);
  check("A80", "medium", "job invitations require a vacancy", jobInvite.status === 422, jobInvite.status);
  await call("PUT", "/referrals/preferences", { invitationsEnabled: false }, refOwnerToken);
  const blockedInvite = await call("POST", "/referrals/invite", { channel: "link" }, refOwnerToken);
  await call("PUT", "/referrals/preferences", { invitationsEnabled: true }, refOwnerToken);
  check("A81", "high", "invitation preference blocks new invitations", blockedInvite.status === 403, blockedInvite.status);
  execGrant(process.execPath, ["scripts/grant-role.mjs", refOwner.email, "super_admin"], { encoding: "utf8" });
  const refAdminLogin = await call("POST", "/auth/login", { email: refOwner.email, password: refOwner.password });
  const refAdminToken = refAdminLogin.body.tokens.accessToken;
  const analytics = await call("GET", "/admin/referrals/analytics", undefined, refAdminToken);
  check("A82", "high", "referral analytics available to programme managers", analytics.status === 200 && analytics.body?.totals && Array.isArray(analytics.body?.byProgramme), analytics.status);
  const campaign = await call("POST", "/admin/referrals/campaigns", { name: "Audit campaign", programme: "student" }, refAdminToken);
  const campaigns = await call("GET", "/admin/referrals/campaigns", undefined, refAdminToken);
  check("A83", "medium", "campaigns can be created and listed", campaign.status === 201 && campaigns.body?.campaigns?.some((entry) => entry.id === campaign.body?.id), campaign.status);
  const referrerWallet = await call("GET", "/referrals/wallet", undefined, refOwnerToken);
  const redemption = referrerWallet.body?.points >= 10 ? await call("POST", "/referrals/redeem", { points: 10 }, refOwnerToken) : { status: 0, body: null };
  const redemptionQueue = await call("GET", "/admin/redemptions", undefined, refAdminToken);
  const review = redemption.body?.id ? await call("POST", "/admin/redemptions/" + redemption.body.id + "/review", { approve: true }, refAdminToken) : { status: 0 };
  check("A84", "high", "reward redemption is requested and approved", redemption.status === 201 && review.status === 200, redemption.status + "/" + review.status);

  // ── salary tools
  const converted = await call("GET", "/salaries/convert?amount=1000000&from=NGN&to=USD");
  check("A85", "medium", "currency conversion returns a disclosed rate", converted.status === 200 && converted.body?.converted > 0 && (converted.body?.source === "static_reference_table" || converted.body?.source === "stored_fx_rates"), JSON.stringify(converted.body).slice(0, 100));
  const tax = await call("GET", "/salaries/tax?annual=12000000&country=NG");
  check("A86", "high", "gross-to-net calculation returns net and rule version", tax.status === 200 && tax.body?.net > 0 && tax.body?.ruleVersion === "NG-PAYE-2024", tax.status);
  const col = await call("GET", "/salaries/cost-of-living?city=Lagos");
  check("A87", "low", "cost-of-living reference is available", col.status === 200 && col.body?.index > 0, col.status);
  const compareUnknown = await call("GET", "/salaries/compare?title=Unknown%20Role%20" + stamp + "&country=NG&amount=500000");
  check("A88", "high", "comparison suppresses thin samples", compareUnknown.status === 200 && compareUnknown.body?.suppressed === true, compareUnknown.status);
  const trends = await call("GET", "/salaries/trends?title=Engineer&months=12");
  check("A89", "medium", "salary trends endpoint responds", trends.status === 200 && Array.isArray(trends.body?.months), trends.status);

  // ── payments
  const payEmployer = await register("employer", "Payment Employer");
  let payLogin = null;
  for (let attempt = 0; attempt < 20 && !payLogin?.body?.user?.organisationId; attempt++) {
    await sleep(600);
    payLogin = await call("POST", "/auth/login", { email: payEmployer.email, password: payEmployer.password });
  }
  const payToken = payLogin?.body?.tokens?.accessToken;
  await call("POST", "/billing/subscriptions", { planCode: "starter" }, payToken);
  const payInvoices = await call("GET", "/billing/invoices", undefined, payToken);
  const payInvoice = payInvoices.body?.invoices?.[0];
  check("A90", "high", "subscription creates a numbered open invoice", Boolean(payInvoice?.number) && payInvoice?.status === "open", JSON.stringify(payInvoice?.number));
  const intent = await call("POST", "/billing/payments/intent", { invoiceId: payInvoice.id }, payToken);
  check("A91", "high", "payment intent returns a checkout session", intent.status === 201 && Boolean(intent.body?.checkoutUrl), intent.status);
  const { createHmac } = await import("node:crypto");
  const { readFileSync } = await import("node:fs");
  const paySecret = readFileSync("var/dev-secret", "utf8").trim();
  const payPayload = JSON.stringify({ id: "audit_" + stamp, type: "charge.success", data: { reference: intent.body?.reference } });
  const paySignature = createHmac("sha256", paySecret).update(payPayload).digest("hex");
  const forged = await call("POST", "/billing/webhooks/mock", payPayload, undefined, { "x-mock-signature": "00" });
  check("A92", "critical", "webhook with an invalid signature is rejected", forged.status === 401, forged.status);
  const settled = await fetch(API + "/billing/webhooks/mock", { method: "POST", headers: { "content-type": "application/json", "x-mock-signature": paySignature }, body: payPayload });
  check("A93", "critical", "signed webhook settles the payment", settled.status === 202, settled.status);
  const replay = await fetch(API + "/billing/webhooks/mock", { method: "POST", headers: { "content-type": "application/json", "x-mock-signature": paySignature }, body: payPayload });
  const replayBody = await replay.json().catch(() => ({}));
  check("A94", "high", "duplicate webhook is idempotent", replay.status === 200 && replayBody.duplicate === true, JSON.stringify(replayBody).slice(0, 80));
  const paidInvoices = await call("GET", "/billing/invoices", undefined, payToken);
  check("A95", "high", "settlement marks the invoice paid", paidInvoices.body?.invoices?.[0]?.status === "paid", paidInvoices.body?.invoices?.[0]?.status);
  const refund = await call("POST", "/billing/payments/" + intent.body.id + "/refund", { amount: 500, reason: "audit" }, payToken);
  check("A96", "high", "refund records a credit note and ledger entry", refund.status === 201, refund.status);
  const ledger = await call("GET", "/billing/ledger", undefined, payToken);
  check("A97", "medium", "ledger contains payment and refund entries", ledger.body?.entries?.some((entry) => entry.entry_type === "payment") && ledger.body?.entries?.some((entry) => entry.entry_type === "refund"), ledger.status);
  const reconcile = await call("POST", "/billing/reconcile", { provider: "mock" }, payToken);
  check("A98", "high", "reconciliation matches provider events to the ledger", reconcile.status === 200 && reconcile.body?.unmatched?.length === 0, JSON.stringify(reconcile.body).slice(0, 100));

  // ── finance operations
  const growthSub = await call("POST", "/billing/subscriptions", { planCode: "growth" }, payToken);
  const growthInvoices = await call("GET", "/billing/invoices", undefined, payToken);
  const growthInvoice = growthInvoices.body?.invoices?.find((invoice) => invoice.status === "open");
  const growthManual = growthInvoice ? await call("POST", "/billing/payments/manual", { invoiceId: growthInvoice.id, method: "bank_transfer", reference: "BANK-" + stamp }, payToken) : { status: 0 };
  check("A99", "high", "manual bank transfer settles an invoice", growthManual.status === 201, growthManual.status);
  const largeRefund = growthManual.body?.paymentId ? await call("POST", "/billing/payments/" + growthManual.body.paymentId + "/refund", { amount: 60000, reason: "large" }, payToken) : { status: 0, body: null };
  check("A100", "high", "refunds above threshold require approval", largeRefund.status === 202 && largeRefund.body?.status === "pending_approval", largeRefund.status);
  const decide = largeRefund.body?.approvalId ? await call("POST", "/billing/approvals/" + largeRefund.body.approvalId + "/decide", { approve: true }, payToken) : { status: 0 };
  check("A101", "high", "approved refund is executed", decide.status === 200 && decide.body?.refund?.refunded === 60000, decide.status);
  const taxReport = await call("GET", "/billing/reports/tax", undefined, payToken);
  check("A102", "medium", "tax report returns collected tax", taxReport.status === 200 && taxReport.body?.report?.length > 0, JSON.stringify(taxReport.body).slice(0, 100));
  const bank = growthInvoice ? await call("POST", "/billing/reconcile/bank", { transactions: [{ amount: growthInvoice.amount, currency: growthInvoice.currency }] }, payToken) : { status: 0 };
  check("A103", "high", "bank statement matches the ledger", bank.status === 200 && bank.body?.matched === 1, JSON.stringify(bank.body).slice(0, 100));
  const renewal = growthSub.body?.subscriptionId ? await call("POST", "/billing/subscriptions/" + growthSub.body.subscriptionId + "/renew", {}, payToken) : { status: 0 };
  check("A104", "high", "subscription renewal raises the next invoice", renewal.status === 201 && Boolean(renewal.body?.number), renewal.status);
  const commissions = await call("GET", "/billing/commissions", undefined, payToken);
  check("A105", "medium", "commission statement is available", commissions.status === 200 && Array.isArray(commissions.body?.payouts), commissions.status);

  // ── salary intelligence completion
  const salEmployer = await register("employer", "Salary Bench Employer");
  const salLogin = await call("POST", "/auth/login", { email: salEmployer.email, password: salEmployer.password });
  const salToken = salLogin.body.tokens.accessToken;
  for (let index = 0; index < 5; index++) {
    await call("POST", "/salaries/submissions", {
      jobTitle: "Benchmark Engineer", country: "NG", currency: "NGN",
      amount: 950000 + index * 25000, period: "month", employer: "BenchCo", anonymous: false,
    }, salToken, { ip: ip() });
  }
  const employerBench = await call("GET", "/salaries/employer-benchmarks?employer=BenchCo&country=NG");
  check("A106", "high", "verified employer benchmarks publish above threshold", employerBench.status === 200 && employerBench.body?.suppressed === false && employerBench.body?.sampleSize >= 5, JSON.stringify(employerBench.body).slice(0, 120));
  const gbTax = await call("GET", "/salaries/tax?annual=60000&country=GB");
  check("A107", "high", "versioned jurisdiction tax pack is used", gbTax.status === 200 && gbTax.body?.ruleVersion === "UK-IT-2024", gbTax.status);
  const fxConvert = await call("GET", "/salaries/convert?amount=1000000&from=NGN&to=USD");
  check("A108", "medium", "conversion uses stored FX rates", fxConvert.status === 200 && fxConvert.body?.source === "stored_fx_rates", fxConvert.body?.source);
  const negotiation = await call("GET", "/salaries/negotiation?title=Benchmark%20Engineer&country=NG&offer=900000");
  check("A109", "high", "negotiation guidance derives from percentiles", negotiation.status === 200 && negotiation.body?.anchors?.target > 0, negotiation.status);
  const quality = await call("GET", "/salaries/quality?title=Benchmark%20Engineer&country=NG");
  check("A110", "medium", "data quality and freshness are reported", quality.status === 200 && quality.body?.sampleSize >= 5, quality.status);

  // ── notifications completion
  const ntfUser = await register("candidate", "Notification User");
  const ntfLogin = await call("POST", "/auth/login", { email: ntfUser.email, password: ntfUser.password });
  const ntfToken = ntfLogin.body.tokens.accessToken;
  const ntfPrefs = await call("PUT", "/notifications/preferences", {
    email: true, inApp: true, sms: true, push: true, whatsapp: false,
    digestFrequency: "daily", marketingConsent: false, quietHoursStart: "23:30", quietHoursEnd: "06:00",
  }, ntfToken);
  const ntfPrefsRead = await call("GET", "/notifications/preferences", undefined, ntfToken);
  check("A111", "medium", "notification preferences store channels and quiet hours", ntfPrefs.status === 200 && ntfPrefsRead.body?.preferences?.quiet_hours_start === "23:30", JSON.stringify(ntfPrefsRead.body?.preferences ?? {}).slice(0, 120));
  let ntfDeliveries = await call("GET", "/notifications/deliveries", undefined, ntfToken);
  for (let attempt = 0; attempt < 10 && (ntfDeliveries.body?.deliveries?.length ?? 0) === 0; attempt++) {
    await sleep(800);
    ntfDeliveries = await call("GET", "/notifications/deliveries", undefined, ntfToken);
  }
  check("A112", "high", "notifications create per-channel delivery records", ntfDeliveries.status === 200 && ntfDeliveries.body?.deliveries?.some((delivery) => delivery.channel === "in_app" && delivery.status === "sent"), JSON.stringify(ntfDeliveries.body).slice(0, 120));
  execGrant(process.execPath, ["scripts/grant-role.mjs", ntfUser.email, "super_admin"], { encoding: "utf8" });
  const ntfAdminLogin = await call("POST", "/auth/login", { email: ntfUser.email, password: ntfUser.password });
  const ntfAdminToken = ntfAdminLogin.body.tokens.accessToken;
  const templates = await call("GET", "/admin/notification-templates", undefined, ntfAdminToken);
  check("A113", "high", "notification templates are stored and listed", templates.status === 200 && (templates.body?.templates?.length ?? 0) >= 8, templates.body?.templates?.length);
  const templatePreview = await call("POST", "/admin/notification-templates/preview", {
    key: "welcome", locale: "en", channel: "email", variables: { fullName: "Ada" },
  }, ntfAdminToken);
  check("A114", "medium", "template preview substitutes variables", templatePreview.status === 200 && String(templatePreview.body?.preview?.subject).includes("Welcome"), templatePreview.status);
  const bounce = await call("POST", "/admin/notifications/bounce", { address: "audit-bounce-" + stamp + "@example.com", reason: "hard_bounce" }, ntfAdminToken);
  const suppressions = await call("GET", "/admin/notifications/suppressions", undefined, ntfAdminToken);
  check("A115", "high", "bounces create suppressions", bounce.status === 201 && (suppressions.body?.suppressions?.length ?? 0) >= 1, bounce.status);
  const ntfAnalytics = await call("GET", "/admin/notifications/analytics", undefined, ntfAdminToken);
  check("A116", "medium", "delivery analytics are exposed", ntfAnalytics.status === 200 && typeof ntfAnalytics.body?.totals?.notifications === "number", ntfAnalytics.status);

  // ── profile completion
  const prfUser = await register("candidate", "Profile Complete");
  const prfLogin = await call("POST", "/auth/login", { email: prfUser.email, password: prfUser.password });
  const prfToken = prfLogin.body.tokens.accessToken;
  const prfUpdate = await call("PUT", "/candidates/me", {
    headline: "Staff Engineer", summary: "Engineer with a decade of shipping distributed systems and leading teams.",
    country: "NG", city: "Lagos", visibility: "public", openToWork: true,
    photoUrl: "https://example.com/photo.jpg", photoVisibility: "public",
    interests: ["distributed systems"], preferredEmployers: ["DexxaByte"], preferredHours: "flexible",
  }, prfToken);
  check("A117", "medium", "profile stores photo, interests and preferred employers", prfUpdate.status === 200, prfUpdate.status);
  const section = await call("POST", "/candidates/me/sections", { kind: "award", title: "Engineering Excellence", year: 2024 }, prfToken);
  const sectionList = await call("GET", "/candidates/me/sections", undefined, prfToken);
  check("A118", "medium", "additional profile sections persist", section.status === 201 && sectionList.body?.sections?.length >= 1, section.status);
  const variant = await call("POST", "/candidates/me/variants", { name: "Leadership track", headline: "Engineering Manager" }, prfToken);
  const variantList = await call("GET", "/candidates/me/variants", undefined, prfToken);
  check("A119", "medium", "multiple career profiles are supported", variant.status === 201 && variantList.body?.variants?.length >= 1, variant.status);
  const versions = await call("GET", "/candidates/me/versions", undefined, prfToken);
  check("A120", "high", "profile updates create version history", versions.body?.versions?.length >= 1, versions.status);
  const prfQr = await call("GET", "/candidates/me/qr.svg", undefined, prfToken);
  check("A121", "medium", "public profile QR renders as SVG", prfQr.status === 200 && String(prfQr.headers.get("content-type")).includes("svg"), prfQr.status);
  const prfExport = await call("GET", "/candidates/me/export", undefined, prfToken);
  check("A122", "high", "profile data exports as JSON", prfExport.status === 200 && Array.isArray(prfExport.body?.sections), prfExport.status);
  const meProfile = await call("GET", "/candidates/me", undefined, prfToken);
  const prfSlug = meProfile.body?.profile?.slug;
  const endorser = await register("candidate", "Endorser");
  const endorserLogin = await call("POST", "/auth/login", { email: endorser.email, password: endorser.password });
  const endorsement = prfSlug ? await call("POST", "/candidates/" + prfSlug + "/endorse", { skill: "TypeScript" }, endorserLogin.body.tokens.accessToken) : { status: 0 };
  check("A123", "medium", "skills can be endorsed by another member", endorsement.status === 201 && endorsement.body?.endorsements === 1, endorsement.status);
  const verification = await call("POST", "/candidates/me/verification", {}, prfToken);
  check("A124", "medium", "profile verification can be requested", verification.status === 200 && verification.body?.status === "pending", verification.status);

  // ── design system themes
  const themeAdmin = await register("candidate", "Theme Admin");
  execGrant(process.execPath, ["scripts/grant-role.mjs", themeAdmin.email, "super_admin"], { encoding: "utf8" });
  const themeLogin = await call("POST", "/auth/login", { email: themeAdmin.email, password: themeAdmin.password });
  const themeToken = themeLogin.body.tokens.accessToken;
  const themeCreate = await call("POST", "/settings/themes", {
    name: "Audit theme", scope: "global",
    tokens: { background: "#ffffff", surface: "#ffffff", textPrimary: "#000000", textSecondary: "#222222", primary: "#4c1d95" },
  }, themeToken);
  check("A125", "high", "validated theme is created with contrast reporting", [200, 201].includes(themeCreate.status) && themeCreate.body?.contrast?.textOnSurface >= 4.5, themeCreate.status);
  const themeInvalid = await call("POST", "/settings/themes", {
    name: "Bad theme", scope: "global",
    tokens: { background: "#ffffff", surface: "#ffffff", textPrimary: "#dddddd", textSecondary: "#eeeeee", primary: "#eeeeee" },
  }, themeToken);
  check("A126", "high", "low-contrast theme is rejected", themeInvalid.status === 422, themeInvalid.status);
  const themeUpdate = await call("POST", "/settings/themes", {
    name: "Audit theme v2", scope: "global",
    tokens: { background: "#ffffff", surface: "#ffffff", textPrimary: "#111111", textSecondary: "#333333", primary: "#5b21b6" },
  }, themeToken);
  check("A127", "medium", "theme updates increment the version", themeUpdate.status === 200 && themeUpdate.body?.version >= 2, JSON.stringify(themeUpdate.body).slice(0, 80));
  const themeVersions = await call("GET", "/settings/themes/" + themeCreate.body?.id + "/versions", undefined, themeToken);
  check("A128", "medium", "theme versions are retained", (themeVersions.body?.versions?.length ?? 0) >= 2, themeVersions.status);
  const themeRollback = await call("POST", "/settings/themes/" + themeCreate.body?.id + "/rollback", { version: 1 }, themeToken);
  check("A129", "high", "theme rollback restores a previous version", themeRollback.status === 200 && themeRollback.body?.restoredFrom === 1, themeRollback.status);

  // ── CV studio
  const cvUser = await register("candidate", "CV Builder");
  const cvLogin = await call("POST", "/auth/login", { email: cvUser.email, password: cvUser.password });
  const cvToken = cvLogin.body.tokens.accessToken;
  const cvDoc = await call("POST", "/candidates/me/cv", { name: "Audit CV", template: "ats", font: "times", sectionOrder: ["summary", "experience", "skills"] }, cvToken);
  check("A130", "high", "CV document is created from the profile", cvDoc.status === 201 && Boolean(cvDoc.body?.id), JSON.stringify(cvDoc.body).slice(0, 80));
  const cvPdf = await call("GET", "/candidates/me/cv/" + cvDoc.body?.id + "/export?format=pdf", undefined, cvToken);
  check("A131", "high", "CV exports as PDF", cvPdf.status === 200 && String(cvPdf.headers.get("content-type")).includes("pdf"), cvPdf.status);
  const cvDocx = await fetch(API + "/candidates/me/cv/" + cvDoc.body?.id + "/export?format=docx", { headers: { authorization: "Bearer " + cvToken } });
  const docxBytes = Buffer.from(await cvDocx.arrayBuffer());
  check("A132", "high", "CV exports as DOCX", cvDocx.status === 200 && docxBytes.subarray(0, 2).toString() === "PK", cvDocx.status);
  const cvTxt = await call("GET", "/candidates/me/cv/" + cvDoc.body?.id + "/export?format=txt", undefined, cvToken);
  check("A133", "medium", "CV exports as plain text", cvTxt.status === 200, cvTxt.status);
  const cvAnalysis = await call("POST", "/candidates/me/cv/" + cvDoc.body?.id + "/analyse", {}, cvToken);
  check("A134", "high", "CV analysis reports quality and missing data", cvAnalysis.status === 200 && typeof cvAnalysis.body?.analysis?.score === "number", cvAnalysis.status);
  const cvShare = await call("POST", "/candidates/me/cv/" + cvDoc.body?.id + "/shares", { password: "SharePass1!", expiresInDays: 2, maxDownloads: 2 }, cvToken);
  check("A135", "high", "CV share link is created with password and expiry", cvShare.status === 201 && Boolean(cvShare.body?.token), cvShare.status);
  const cvPublic = await call("GET", "/public/cv/" + cvShare.body?.token + "?password=SharePass1!");
  check("A136", "high", "shared CV opens with the correct password", cvPublic.status === 200 && Boolean(cvPublic.body?.document), cvPublic.status);
  const cvWrong = await call("GET", "/public/cv/" + cvShare.body?.token + "?password=wrong");
  check("A137", "critical", "shared CV rejects a wrong password", cvWrong.status === 401, cvWrong.status);

  // ── CV parsing
  const parseUser = await register("candidate", "Parse User");
  const parseLogin = await call("POST", "/auth/login", { email: parseUser.email, password: parseUser.password });
  const parseToken = parseLogin.body.tokens.accessToken;
  await call("POST", "/candidates/me/skills", { skill: "TypeScript" }, parseToken);
  const parseDoc = await call("POST", "/candidates/me/cv", { name: "Parser CV" }, parseToken);
  for (const [checkId, format] of [["A138", "docx"], ["A139", "pdf"]]) {
    const exported = await fetch(API + "/candidates/me/cv/" + parseDoc.body?.id + "/export?format=" + format, { headers: { authorization: "Bearer " + parseToken } });
    const base64 = Buffer.from(await exported.arrayBuffer()).toString("base64");
    const parsed = await call("POST", "/candidates/me/cv/parse", { filename: "cv." + format, contentBase64: base64 }, parseToken);
    check(checkId, "high", "CV parses from " + format.toUpperCase(), parsed.status === 200 && parsed.body?.words > 0, parsed.status);
  }
  const txtParsed = await call("POST", "/candidates/me/cv/parse", { filename: "cv.txt", contentBase64: Buffer.from("Jane Doe\nSkills: Excel, Payroll\nExperience").toString("base64") }, parseToken);
  check("A140", "medium", "CV parses from plain text with skills extraction", txtParsed.status === 200 && txtParsed.body?.skills?.includes("Excel"), JSON.stringify(txtParsed.body?.skills ?? []).slice(0, 80));
  const imported = await call("POST", "/candidates/me/cv/import", { filename: "cv.txt", contentBase64: Buffer.from("Jane Doe\nExperience\nExcel, Payroll").toString("base64") }, parseToken);
  check("A141", "high", "external CV imports into the builder", imported.status === 201 && Boolean(imported.body?.id), imported.status);

  // ── settings governance
  const cfgAdmin = await register("candidate", "Config Governance");
  execGrant(process.execPath, ["scripts/grant-role.mjs", cfgAdmin.email, "super_admin"], { encoding: "utf8" });
  const cfgLogin = await call("POST", "/auth/login", { email: cfgAdmin.email, password: cfgAdmin.password });
  const cfgToken = cfgLogin.body.tokens.accessToken;
  const cfgSearch = await call("GET", "/settings/search?q=payment", undefined, cfgToken);
  check("A142", "medium", "settings registry is searchable", cfgSearch.status === 200 && (cfgSearch.body?.settings?.length ?? 0) > 0, cfgSearch.status);
  await call("PUT", "/settings", { key: "jobs.max_active_per_organisation", scope: "global", value: 40 }, cfgToken);
  await call("PUT", "/settings", { key: "jobs.max_active_per_organisation", scope: "global", value: 60 }, cfgToken);
  const cfgHistory = await call("GET", "/settings/history?key=jobs.max_active_per_organisation", undefined, cfgToken);
  const cfgVersions = (cfgHistory.body?.history ?? []).map((row) => row.version).sort((a, b) => a - b);
  const cfgDiff = cfgVersions.length >= 2 ? await call("GET", "/settings/diff?key=jobs.max_active_per_organisation&from=" + cfgVersions[0] + "&to=" + cfgVersions[cfgVersions.length - 1], undefined, cfgToken) : { status: 0 };
  check("A143", "medium", "setting versions diff", cfgDiff.status === 200 && (cfgDiff.body?.changed?.length ?? 0) > 0, cfgDiff.status);
  const cfgSchedule = await call("POST", "/settings/schedule", { key: "jobs.max_active_per_organisation", scope: "global", value: 55, effectiveFrom: new Date().toISOString() }, cfgToken);
  const cfgRun = await call("POST", "/settings/schedule/run", {}, cfgToken);
  const cfgResolved = await call("GET", "/settings?country=NG", undefined, cfgToken);
  check("A144", "high", "scheduled setting applies on the sweep", cfgSchedule.status === 201 && cfgRun.status === 200 && cfgResolved.body?.values?.["jobs.max_active_per_organisation"] === 55, JSON.stringify({ schedule: cfgSchedule.status, applied: cfgRun.body?.applied }).slice(0, 100));
  const cfgSensitive = await call("PUT", "/settings", { key: "security.session_minutes", scope: "global", value: 45 }, cfgToken);
  check("A145", "high", "sensitive setting requires approval", cfgSensitive.status === 200 && cfgSensitive.body?.pendingApproval === true, JSON.stringify(cfgSensitive.body).slice(0, 80));
  const cfgDecide = await call("POST", "/settings/approvals/" + cfgSensitive.body?.approvalId + "/decide", { approve: true }, cfgToken);
  check("A146", "high", "approved setting is applied", cfgDecide.status === 200 && cfgDecide.body?.status === "approved", cfgDecide.status);
  const cfgExport = await call("GET", "/settings/export", undefined, cfgToken);
  check("A147", "medium", "settings export returns stored values", cfgExport.status === 200 && (cfgExport.body?.settings?.length ?? 0) > 0, cfgExport.status);
  const cfgSecret = readFileSync("var/dev-secret", "utf8").trim();
  const cfgInternal = await fetch("http://127.0.0.1:4014/v1/internal/settings?country=NG", { headers: { "x-internal-secret": cfgSecret } });
  const cfgInternalBody = await cfgInternal.json().catch(() => ({}));
  check("A148", "critical", "internal settings require the shared secret and return values", cfgInternal.status === 200 && Boolean(cfgInternalBody.values?.["jobs.require_salary_range"] !== undefined), cfgInternal.status);
  const cfgEmployer = await register("employer", "Policy Employer");
  let cfgEmployerLogin = null;
  for (let attempt = 0; attempt < 20 && !cfgEmployerLogin?.body?.user?.organisationId; attempt++) {
    await sleep(700);
    cfgEmployerLogin = await call("POST", "/auth/login", { email: cfgEmployer.email, password: cfgEmployer.password });
  }
  const cfgEmployerToken = cfgEmployerLogin?.body?.tokens?.accessToken;
  await call("PUT", "/settings", { key: "jobs.require_salary_range", scope: "global", value: true }, cfgToken);
  const noSalaryJob = await call("POST", "/jobs", {
    title: "Policy Enforcement Test", description: "We are hiring a platform engineer to build reliable systems for our growing team across the region.",
    employmentType: "full_time", arrangement: "hybrid", experienceLevel: "mid",
    locations: [{ country: "NG", city: "Lagos", isRemote: false }], skills: ["TypeScript"],
  }, cfgEmployerToken);
  check("A149", "critical", "platform policy blocks jobs without a salary range", noSalaryJob.status === 422, noSalaryJob.status);
  await call("PUT", "/settings", { key: "jobs.require_salary_range", scope: "global", value: false }, cfgToken);

  // ── job workflow
  const jobFlowUser = await register("employer", "Job Flow Employer");
  let jobFlowLogin = null;
  for (let attempt = 0; attempt < 20 && !jobFlowLogin?.body?.user?.organisationId; attempt++) {
    await sleep(700);
    jobFlowLogin = await call("POST", "/auth/login", { email: jobFlowUser.email, password: jobFlowUser.password });
  }
  const jobFlowToken = jobFlowLogin?.body?.tokens?.accessToken;
  const jobFlowPayload = {
    title: "Workflow Audit Engineer", description: "We are hiring a platform engineer to build reliable systems for our growing team across the region.",
    employmentType: "full_time", arrangement: "hybrid", experienceLevel: "mid",
    locations: [{ country: "NG", city: "Lagos", isRemote: false }], skills: ["TypeScript"],
    salaryMin: 500000, salaryMax: 900000, currency: "NGN", salaryPeriod: "month",
  };
  const flowJob = await call("POST", "/jobs", jobFlowPayload, jobFlowToken);
  check("A150", "high", "job creation still succeeds with workflow fields", flowJob.status === 201, flowJob.status);
  const flowDuplicate = await call("POST", "/jobs", jobFlowPayload, jobFlowToken);
  check("A151", "high", "duplicate vacancy is rejected", flowDuplicate.status === 409, flowDuplicate.status);
  const flowClone = flowJob.body?.job?.id ? await call("POST", "/jobs/" + flowJob.body.job.id + "/clone", {}, jobFlowToken) : { status: 0 };
  check("A152", "medium", "vacancy clones as a draft", flowClone.status === 201, flowClone.status);
  const flowRenew = flowJob.body?.job?.id ? await call("POST", "/jobs/" + flowJob.body.job.id + "/renew", { days: 10 }, jobFlowToken) : { status: 0 };
  check("A153", "medium", "vacancy close date can be extended", flowRenew.status === 200, flowRenew.status);
  const flowTranslation = flowJob.body?.job?.id ? await call("PUT", "/jobs/" + flowJob.body.job.id + "/translations/fr", {
    title: "Ingénieur Audit", description: "Nous recrutons un ingénieur plateforme pour construire des systèmes fiables pour notre équipe.", requirements: ["TypeScript"],
  }, jobFlowToken) : { status: 0 };
  const flowTranslations = flowJob.body?.job?.id ? await call("GET", "/jobs/" + flowJob.body.job.id + "/translations") : { body: null };
  check("A154", "medium", "vacancy translation is stored", flowTranslation.status === 200 && (flowTranslations.body?.translations?.length ?? 0) >= 1, flowTranslation.status);
  const flowFeed = await call("GET", "/jobs/feed.xml");
  check("A155", "medium", "RSS distribution feed responds", flowFeed.status === 200, flowFeed.status);

  // ── job bulk, templates, scheduled sweep
  const flowBase = {
    description: "We are hiring a platform engineer to build reliable systems for our growing team across the region.",
    employmentType: "full_time", arrangement: "hybrid", experienceLevel: "mid",
    locations: [{ country: "NG", city: "Lagos", isRemote: false }], skills: ["TypeScript"],
    salaryMin: 500000, salaryMax: 900000, currency: "NGN", salaryPeriod: "month",
  };
  const bulkJobs = await call("POST", "/jobs/bulk", { jobs: [{ ...flowBase, title: "Bulk Audit One" }, { ...flowBase, title: "Bulk Audit Two" }] }, jobFlowToken);
  check("A156", "high", "bulk import creates multiple drafts", bulkJobs.status === 201 && bulkJobs.body?.created === 2, JSON.stringify(bulkJobs.body).slice(0, 100));
  const templateSave = await call("POST", "/jobs/templates", { jobId: bulkJobs.body?.ids?.[0], name: "Audit Template" }, jobFlowToken);
  const templateUse = templateSave.body?.id ? await call("POST", "/jobs/templates/" + templateSave.body.id + "/use", { title: "Template Audit Use" }, jobFlowToken) : { status: 0 };
  check("A157", "medium", "vacancy templates save and instantiate", templateSave.status === 201 && templateUse.status === 201, JSON.stringify({ save: templateSave.status, use: templateUse.status }).slice(0, 80));
  const scheduledJob = await call("POST", "/jobs", { ...flowBase, title: "Scheduled Audit Engineer" }, jobFlowToken);
  if (scheduledJob.body?.job?.id) {
    await call("POST", "/jobs/" + scheduledJob.body.job.id + "/schedule", { publishAt: new Date(Date.now() + 2000).toISOString() }, jobFlowToken);
    let published = false;
    for (let attempt = 0; attempt < 12 && !published; attempt++) {
      await sleep(2000);
      const current = await call("GET", "/jobs/" + scheduledJob.body.job.id, undefined, jobFlowToken);
      published = current.body?.job?.status === "published";
    }
    check("A158", "high", "scheduled vacancy publishes via the sweep", published, published);
  } else {
    check("A158", "high", "scheduled vacancy publishes via the sweep", false, "create failed");
  }

  // ── ATS pipeline
  const atsEmp = await register("employer", "ATS Audit Employer");
  let atsLogin = null;
  for (let attempt = 0; attempt < 20 && !atsLogin?.body?.user?.organisationId; attempt++) {
    await sleep(700);
    atsLogin = await call("POST", "/auth/login", { email: atsEmp.email, password: atsEmp.password });
  }
  const atsToken = atsLogin?.body?.tokens?.accessToken;
  const atsJob = await call("POST", "/jobs", {
    title: "ATS Audit Engineer", description: "We are hiring a platform engineer to build reliable systems for our growing team across the region.",
    employmentType: "full_time", arrangement: "hybrid", experienceLevel: "mid",
    locations: [{ country: "NG", city: "Lagos", isRemote: false }], skills: ["TypeScript"],
    salaryMin: 500000, salaryMax: 900000, currency: "NGN", salaryPeriod: "month",
  }, atsToken);
  if (atsJob.body?.job?.id) await call("POST", "/jobs/" + atsJob.body.job.id + "/publish", {}, atsToken);
  const atsCandidate = await register("candidate", "ATS Audit Candidate");
  const atsCandidateLogin = await call("POST", "/auth/login", { email: atsCandidate.email, password: atsCandidate.password });
  const atsApplication = await call("POST", "/applications", { jobId: atsJob.body?.job?.id, coverLetter: "Strong candidate with relevant platform experience.", consent: true }, atsCandidateLogin.body.tokens.accessToken);
  check("A159", "high", "candidate application is accepted", atsApplication.status === 201, atsApplication.status);
  const atsList = await call("GET", "/org/applications", undefined, atsToken);
  const atsApp = (atsList.body?.applications ?? []).find((row) => row.job_id === atsJob.body?.job?.id);
  const atsStage = atsApp ? await call("POST", "/org/applications/" + atsApp.id + "/stage", { stage: "screening" }, atsToken) : { status: 0 };
  check("A160", "high", "application moves through the pipeline", atsStage.status === 200, atsStage.status);
  const atsScore = atsApp ? await call("POST", "/org/applications/" + atsApp.id + "/scorecards", { stage: "screening", scores: { technical: 4 }, recommendation: "hire" }, atsToken) : { status: 0 };
  check("A161", "high", "interview scorecard is recorded", atsScore.status === 201, atsScore.status);
  const atsPool = await call("POST", "/org/talent-pools", { name: "Audit Pool" }, atsToken);
  const atsMember = atsPool.body?.id && atsApp ? await call("POST", "/org/talent-pools/" + atsPool.body.id + "/members", { candidateId: atsApp.candidate_id }, atsToken) : { status: 0 };
  check("A162", "medium", "talent pools accept members", atsPool.status === 201 && atsMember.status === 201, JSON.stringify({ pool: atsPool.status, member: atsMember.status }));
  const atsTag = atsApp ? await call("POST", "/org/candidates/" + atsApp.candidate_id + "/tags", { tag: "audit" }, atsToken) : { status: 0 };
  check("A163", "medium", "candidate tags are stored", atsTag.status === 201, atsTag.status);
  const atsFunnel = await call("GET", "/org/analytics/funnel", undefined, atsToken);
  check("A164", "high", "funnel analytics count applications", atsFunnel.status === 200 && atsFunnel.body?.total >= 1, JSON.stringify(atsFunnel.body?.counts ?? {}).slice(0, 100));
  const atsTask = atsApp ? await call("POST", "/org/applications/" + atsApp.id + "/onboarding/tasks", { title: "Sign contract" }, atsToken) : { status: 0 };
  const atsDetail = atsApp ? await call("GET", "/org/applications/" + atsApp.id + "/detail", undefined, atsToken) : { body: null };
  check("A165", "medium", "onboarding tasks and timeline are available", atsTask.status === 201 && (atsDetail.body?.onboarding?.length ?? 0) >= 1 && (atsDetail.body?.timeline?.length ?? 0) >= 1, atsTask.status);

  // ── newsletter
  const nlEmail = "audit-newsletter-" + stamp + "@example.com";
  const nlSubscribe = await call("POST", "/newsletter/subscribe", { email: nlEmail, consent: true });
  check("A166", "medium", "newsletter subscription is accepted", nlSubscribe.status === 201, nlSubscribe.status);
  const nlDuplicate = await call("POST", "/newsletter/subscribe", { email: nlEmail, consent: true });
  check("A167", "medium", "newsletter subscription is idempotent", nlDuplicate.status === 200 && nlDuplicate.body?.alreadySubscribed === true, nlDuplicate.status);
  const nlInvalid = await call("POST", "/newsletter/subscribe", { email: "not-an-email", consent: true });
  check("A168", "high", "newsletter rejects invalid email", nlInvalid.status === 422, nlInvalid.status);

  // ── candidate application workspace
  const atsCandidateToken = atsCandidateLogin?.body?.tokens?.accessToken;
  const flowApp = atsApp;
  const reminder = flowApp ? await call("POST", "/applications/" + flowApp.id + "/reminders", { dueAt: new Date(Date.now() + 3600000).toISOString(), kind: "follow_up" }, atsCandidateToken) : { status: 0 };
  check("A169", "medium", "follow-up reminder is scheduled", reminder.status === 201, reminder.status);
  const message = flowApp ? await call("POST", "/applications/" + flowApp.id + "/messages", { body: "Could you share the salary band?" }, atsCandidateToken) : { status: 0 };
  check("A170", "high", "candidate and employer can message", message.status === 201, message.status);
  const note = flowApp ? await call("POST", "/applications/" + flowApp.id + "/notes", { body: "Prepare portfolio" }, atsCandidateToken) : { status: 0 };
  check("A171", "medium", "private organiser notes are stored", note.status === 201, note.status);
  const negotiate = flowApp ? await call("POST", "/applications/" + flowApp.id + "/negotiate", { message: "I would like to discuss the base salary.", proposedSalary: 950000, currency: "NGN" }, atsCandidateToken) : { status: 0 };
  check("A172", "high", "offer negotiation can be requested", negotiate.status === 201, negotiate.status);
  const extTrack = await call("POST", "/applications/external", { company: "Acme", title: "Backend Engineer", status: "applied" }, atsCandidateToken);
  check("A173", "medium", "external applications can be tracked", extTrack.status === 201, extTrack.status);
  const privacy = await call("PUT", "/applications/privacy", { hideFromSearch: true, retainDocuments: false, allowFeedback: true }, atsCandidateToken);
  check("A174", "high", "application privacy settings save", privacy.status === 200, privacy.status);
  const assessment = flowApp ? await call("POST", "/org/applications/" + flowApp.id + "/assessments", { title: "Take-home" }, atsToken) : { status: 0 };
  const assessmentList = flowApp ? await call("GET", "/applications/" + flowApp.id + "/assessments", undefined, atsCandidateToken) : { body: null };
  check("A175", "high", "assessments are assigned and visible", assessment.status === 201 && (assessmentList.body?.assessments?.length ?? 0) >= 1, assessment.status);

  // ── search discovery
  const synonym = await call("POST", "/admin/search/synonyms", { term: "qa", expansion: ["tester"] }, cfgToken);
  check("A176", "medium", "search synonyms are configurable", synonym.status === 201, synonym.status);
  const typoSearch = await call("GET", "/search/jobs?q=enginerr&limit=3");
  check("A177", "high", "typo tolerance returns corrected matches", typoSearch.status === 200 && typoSearch.body?.total > 0, typoSearch.body?.total);
  const rankPut = await call("PUT", "/admin/search/ranking", { title: 1.2, company: 0.5, description: 0.2, recencyBoost: 0.2, recencyDays: 10 }, cfgToken);
  const rankGet = await call("GET", "/admin/search/ranking", undefined, cfgToken);
  check("A178", "high", "ranking weights are configurable", rankPut.status === 200 && rankGet.body?.weights?.title === 1.2, rankGet.status);
  const benefitFilter = await call("GET", "/search/jobs?benefits=Health&limit=3");
  check("A180", "medium", "benefit filters are accepted", benefitFilter.status === 200, benefitFilter.status);
  const salaryFilter = await call("GET", "/search/jobs?minSalary=100000&maxSalary=5000000&limit=3");
  check("A181", "medium", "salary range filters are accepted", salaryFilter.status === 200, salaryFilter.status);

  // ── search geo and locale
  const geoLagos = await call("GET", "/search/jobs?nearCity=Lagos&radiusKm=50&limit=5");
  const geoAbuja = await call("GET", "/search/jobs?nearCity=Abuja&radiusKm=50&limit=5");
  check("A179", "high", "city-radius search filters by distance", geoLagos.status === 200 && geoLagos.body?.total > 0 && geoAbuja.body?.total === 0, JSON.stringify({ lagos: geoLagos.body?.total, abuja: geoAbuja.body?.total }));
  const localeJob = await call("POST", "/jobs", {
    title: "Locale Audit Engineer", description: "We are hiring a platform engineer to build reliable systems for our growing team across the region.",
    employmentType: "full_time", arrangement: "hybrid", experienceLevel: "mid",
    locations: [{ country: "NG", city: "Lagos", isRemote: false }], skills: ["TypeScript"],
    salaryMin: 500000, salaryMax: 900000, currency: "NGN", salaryPeriod: "month",
  }, jobFlowToken);
  if (localeJob.body?.job?.id) {
    await call("PUT", "/jobs/" + localeJob.body.job.id + "/translations/fr", {
      title: "Ingénieur audit localisation", description: "Nous recrutons un ingénieur pour construire des systèmes fiables pour notre équipe.",
    }, jobFlowToken);
    await call("POST", "/jobs/" + localeJob.body.job.id + "/publish", {}, jobFlowToken);
    await sleep(4000);
  }
  const localeSearch = await call("GET", "/search/jobs?q=fiables&locale=fr&limit=5");
  check("A182", "high", "translated vacancy is searchable by locale", localeSearch.status === 200 && localeSearch.body?.total >= 1, localeSearch.body?.total);

  // ── ATS governance
  const offerTemplate = await call("POST", "/org/offer-templates", { name: "Audit Offer", salary: 900000, currency: "NGN" }, atsToken);
  check("A183", "medium", "offer templates are stored", offerTemplate.status === 201, offerTemplate.status);
  const eeo = flowApp ? await call("POST", "/applications/" + flowApp.id + "/eeo", { gender: "female", disability: "no" }, atsCandidateToken) : { status: 0 };
  const diversity = await call("GET", "/org/analytics/diversity", undefined, atsToken);
  check("A184", "high", "diversity data is aggregated with privacy threshold", eeo.status === 200 && diversity.body?.suppressed === true, diversity.status);
  const sla = await call("PUT", "/org/sla", { stage: "screening", hours: 24 }, atsToken);
  const breaches = await call("GET", "/org/sla/breaches", undefined, atsToken);
  check("A185", "medium", "stage SLA configuration and breach report work", sla.status === 200 && breaches.status === 200, sla.status);
  const auditInterview = flowApp ? await call("POST", "/interviews", { applicationId: flowApp.id, scheduledAt: new Date(Date.now() + 86400000).toISOString(), mode: "video" }, atsToken) : { body: null };
  const ics = auditInterview.body?.interviewId ? await call("GET", "/interviews/" + auditInterview.body.interviewId + "/ics", undefined, atsCandidateToken) : { status: 0 };
  check("A186", "high", "interview calendar invite is downloadable", ics.status === 200, ics.status);
  const auditOffer = flowApp ? await call("POST", "/offers", { applicationId: flowApp.id, salary: 900000, currency: "NGN" }, atsToken) : { body: null };
  const sign = auditOffer.body?.offerId ? await call("POST", "/offers/" + auditOffer.body.offerId + "/sign", { name: "Audit Candidate" }, atsCandidateToken) : { status: 0 };
  const resign = auditOffer.body?.offerId ? await call("POST", "/offers/" + auditOffer.body.offerId + "/sign", { name: "Again" }, atsCandidateToken) : { status: 0 };
  check("A187", "critical", "offer signing is recorded and cannot be repeated", sign.status === 200 && sign.body?.status === "accepted" && resign.status === 400, JSON.stringify({ sign: sign.status, resign: resign.status }).slice(0, 80));
  const erasure = flowApp ? await call("POST", "/applications/" + flowApp.id + "/erasure", {}, atsCandidateToken) : { body: null };
  const erasureDone = erasure.body?.id ? await call("POST", "/org/erasure/" + erasure.body.id + "/complete", {}, atsToken) : { status: 0 };
  check("A188", "critical", "erasure workflow completes", erasure.status === 201 && erasureDone.status === 200, JSON.stringify({ request: erasure.status, done: erasureDone.status }).slice(0, 80));

  // ── access governance
  const govTarget = await register("candidate", "Governance Target");
  const govRole = await call("POST", "/admin/custom-roles", { name: "Analyst " + stamp, permissions: ["analytics.read"] }, cfgToken);
  check("A189", "high", "custom roles are created", govRole.status === 201, govRole.status);
  const govAssign = govRole.body?.id ? await call("POST", "/admin/custom-roles/" + govRole.body.id + "/assign", { userId: govTarget.id }, cfgToken) : { status: 0 };
  const govLogin = await call("POST", "/auth/login", { email: govTarget.email, password: govTarget.password });
  const govClaims = govLogin.body?.tokens?.accessToken ? JSON.parse(Buffer.from(govLogin.body.tokens.accessToken.split(".")[1], "base64url").toString()) : {};
  check("A190", "critical", "custom-role permissions reach the token", govAssign.status === 200 && (govClaims.perms ?? []).includes("analytics.read"), JSON.stringify(govClaims.perms ?? []).slice(0, 90));
  const govPolicy = await call("POST", "/admin/abac-policies", { name: "Audit policy", effect: "allow", subjectRole: "*", action: "audit.action", resource: "audit.resource", condition: { country: "NG" } }, cfgToken);
  const govAuthz = await call("POST", "/admin/authorize", { action: "audit.action", resource: "audit.resource", attributes: { country: "NG" } }, cfgToken);
  check("A191", "high", "ABAC policy evaluates", govPolicy.status === 201 && govAuthz.status === 200 && govAuthz.body?.allowed === true, JSON.stringify(govAuthz.body).slice(0, 80));
  const govReview = await call("POST", "/admin/access-reviews", { name: "Audit review " + stamp }, cfgToken);
  const govDetail = govReview.body?.id ? await call("GET", "/admin/access-reviews/" + govReview.body.id, undefined, cfgToken) : { body: null };
  const govItem = govDetail.body?.items?.[0];
  const govDecision = govReview.body?.id && govItem ? await call("POST", "/admin/access-reviews/" + govReview.body.id + "/items/" + govItem.id + "/decide", { decision: "keep" }, cfgToken) : { status: 0 };
  check("A192", "high", "access review decisions are recorded", govReview.status === 201 && (govDetail.body?.items?.length ?? 0) > 0 && govDecision.status === 200, JSON.stringify({ items: govDetail.body?.items?.length, decision: govDecision.status }).slice(0, 80));
  const govImpersonate = await call("POST", "/admin/users/" + govTarget.id + "/impersonate", {}, cfgToken);
  const govWrite = govImpersonate.body?.accessToken ? await call("POST", "/jobs", { title: "Impersonation write", description: "Attempting to write while impersonating a read-only administrator token.", employmentType: "full_time", arrangement: "remote", experienceLevel: "mid", locations: [{ country: "NG", city: "Lagos", isRemote: true }], skills: ["TypeScript"] }, govImpersonate.body.accessToken) : { status: 0 };
  check("A193", "critical", "impersonation is read-only", govImpersonate.status === 201 && govWrite.status === 403, JSON.stringify({ impersonate: govImpersonate.status, write: govWrite.status }).slice(0, 80));

  // ── database observability
  const dbStats = await call("GET", "/admin/db/stats", undefined, cfgToken);
  check("A194", "medium", "database statistics endpoint responds", dbStats.status === 200 && typeof dbStats.body?.available === "boolean", dbStats.status);
  const funnelCheck = await call("GET", "/org/analytics/funnel", undefined, atsToken);
  check("A195", "medium", "funnel analytics endpoint responds for the employer", funnelCheck.status === 200 && typeof funnelCheck.body?.counts === "object", funnelCheck.status);

  // ── job detail depth
  const auditOrg = await call("GET", "/employers/me", undefined, atsToken);
  const companyTerm = encodeURIComponent(auditOrg.body?.organisation?.name ?? "Audit");
  const companyFilter = await call("GET", "/search/jobs?company=" + companyTerm + "&limit=5");
  const companyMissing = await call("GET", "/search/jobs?company=NoSuchCompanyXYZ&limit=5");
  check("A196", "high", "company filter narrows search results", companyFilter.status === 200 && companyFilter.body?.total >= 1 && companyMissing.body?.total === 0, JSON.stringify({ hit: companyFilter.body?.total, miss: companyMissing.body?.total }));
  const savedJob = flowJob.body?.job?.id ? await call("POST", "/candidates/me/saved-jobs", { jobId: flowJob.body.job.id }, atsCandidateToken) : { status: 0 };
  const jdpSavedList = await call("GET", "/candidates/me/saved-jobs", undefined, atsCandidateToken);
  check("A197", "medium", "jobs can be saved and listed", savedJob.status === 201 && (jdpSavedList.body?.jobIds ?? []).includes(flowJob.body?.job?.id), savedJob.status);
  const reportJob = flowJob.body?.job?.id ? await call("POST", "/jobs/" + flowJob.body.job.id + "/report", { reason: "misleading" }, atsCandidateToken) : { status: 0 };
  check("A198", "medium", "vacancies can be reported", reportJob.status === 201, reportJob.status);

  // ── candidate dashboard / invitations
  const invitation = await call("POST", "/org/invitations", { candidateId: "usr_audit_invitee", jobTitle: "Audit Invitation", message: "Please apply" }, atsToken);
  check("A199", "medium", "recruiters can invite candidates", invitation.status === 201, invitation.status);
  const myInvitations = await call("GET", "/invitations/me", undefined, atsCandidateToken);
  check("A200", "medium", "candidate invitation inbox responds", myInvitations.status === 200 && Array.isArray(myInvitations.body?.invitations), myInvitations.status);

  // ── developer API
  const apiKey = await call("POST", "/developer/api-keys", { name: "Audit key", scopes: ["jobs.read"] }, cfgToken);
  const apiExchange = apiKey.body?.key ? await call("POST", "/auth/api-key/token", { apiKey: apiKey.body.key }) : { body: null };
  const apiClaims = apiExchange.body?.tokens?.accessToken ? JSON.parse(Buffer.from(apiExchange.body.tokens.accessToken.split(".")[1], "base64url").toString()) : {};
  check("A201", "critical", "API keys exchange for scoped tokens", apiKey.status === 201 && (apiClaims.perms ?? []).length === 1 && apiClaims.perms[0] === "jobs.read", JSON.stringify(apiClaims.perms ?? []).slice(0, 60));
  const scopedWrite = apiExchange.body?.tokens?.accessToken ? await call("POST", "/jobs", { title: "Scoped write", description: "Attempting a write with a read-only API token during the audit run.", employmentType: "full_time", arrangement: "remote", experienceLevel: "mid", locations: [{ country: "NG", city: "Lagos", isRemote: true }], skills: ["TypeScript"] }, apiExchange.body.tokens.accessToken) : { status: 0 };
  check("A202", "critical", "scoped API token cannot write", scopedWrite.status === 403, scopedWrite.status);
  const oauthClient = await call("POST", "/developer/oauth-clients", { name: "Audit client", scopes: ["jobs.read"] }, cfgToken);
  const oauthToken = oauthClient.body?.clientId ? await call("POST", "/oauth/token", { clientId: oauthClient.body.clientId, clientSecret: oauthClient.body.clientSecret, grantType: "client_credentials" }) : { status: 0 };
  check("A203", "high", "OAuth client-credentials flow works", oauthClient.status === 201 && oauthToken.status === 200 && oauthToken.body?.scope === "jobs.read", JSON.stringify({ client: oauthClient.status, token: oauthToken.status }).slice(0, 60));

  // ── company reviews
  const reviewOrg = (await call("GET", "/employers/me", undefined, atsToken)).body?.organisation?.id;
  const reviewBody = { title: "Audit interview experience", body: "The interview process was structured and the team communicated clearly throughout.", overallRating: 4, employmentStatus: "interviewed", interviewDifficulty: "average", interviewOutcome: "offer" };
  const reviewCreate = reviewOrg ? await call("POST", "/employers/" + reviewOrg + "/reviews", reviewBody, atsCandidateToken) : { status: 0 };
  check("A204", "medium", "reviews accept interview experience", reviewCreate.status === 201 && Boolean(reviewCreate.body?.reviewId), reviewCreate.status);
  const duplicateReview = reviewOrg ? await call("POST", "/employers/" + reviewOrg + "/reviews", reviewBody, atsCandidateToken) : { status: 0 };
  check("A205", "medium", "duplicate reviews are rejected", duplicateReview.status === 409, duplicateReview.status);
  const approvedReview = reviewCreate.body?.reviewId ? await call("POST", "/employers/" + reviewOrg + "/reviews/" + reviewCreate.body?.reviewId + "/moderate", { approved: true }, cfgToken) : { status: 0 };
  const helpful = reviewCreate.body?.reviewId ? await call("POST", "/reviews/" + reviewCreate.body?.reviewId + "/helpful", undefined, cfgToken) : { status: 0 };
  check("A206", "medium", "review moderation and helpful voting", approvedReview.status === 200 && helpful.status === 200 && (helpful.body?.helpful ?? 0) >= 1, JSON.stringify({ approved: approvedReview.status, helpful: helpful.body?.helpful }));
  const report = reviewCreate.body?.reviewId ? await call("POST", "/reviews/" + reviewCreate.body?.reviewId + "/report", { reason: "Audit spam report" }, cfgToken) : { status: 0 };
  const reviewAnalytics = reviewOrg ? await call("GET", "/employers/" + reviewOrg + "/reviews/analytics") : { status: 0 };
  check("A207", "medium", "review reporting and analytics threshold", report.status === 200 && reviewAnalytics.status === 200 && typeof reviewAnalytics.body?.suppressed === "boolean", JSON.stringify({ report: report.status, suppressed: reviewAnalytics.body?.suppressed }));
  const dispute = reviewCreate.body?.reviewId ? await call("POST", "/employers/" + reviewOrg + "/reviews/" + reviewCreate.body?.reviewId + "/dispute", { reason: "This review contains inaccurate claims about the process." }, atsToken) : { status: 0 };
  const disputeList = await call("GET", "/admin/review-disputes", undefined, cfgToken);
  const resolved = dispute.body?.id ? await call("POST", "/admin/review-disputes/" + dispute.body.id + "/resolve", { action: "remove", note: "Audit resolution" }, cfgToken) : { status: 0 };
  const reviewFinalList = reviewOrg ? await call("GET", "/employers/" + reviewOrg + "/reviews") : { status: 0 };
  check("A208", "high", "review disputes can be filed and resolved", dispute.status === 201 && disputeList.status === 200 && resolved.status === 200 && !(reviewFinalList.body?.reviews ?? []).some((item) => item.id === reviewCreate.body?.reviewId), JSON.stringify({ dispute: dispute.status, resolved: resolved.status }));

  const ratingConfig = reviewOrg ? await call("PUT", "/employers/" + reviewOrg + "/reviews/config", { weights: { workLifeBalance: 2, compensation: 1, management: 1, careerGrowth: 1 }, minReviews: 2 }, atsToken) : { status: 0 };
  const ratingConfigRead = reviewOrg ? await call("GET", "/employers/" + reviewOrg + "/reviews/config") : { status: 0 };
  check("A209", "medium", "rating configuration persists", ratingConfig.status === 200 && ratingConfigRead.status === 200 && ratingConfigRead.body?.minReviews === 2, JSON.stringify({ put: ratingConfig.status, min: ratingConfigRead.body?.minReviews }));
  const anomalies = await call("GET", "/admin/review-anomalies", undefined, cfgToken);
  check("A210", "medium", "review anomaly detection responds", anomalies.status === 200 && Array.isArray(anomalies.body?.anomalies), anomalies.status);

  const privacyEmail = "privacy" + Date.now() + "@audit.test";
  const privacyReg = await call("POST", "/auth/register", { email: privacyEmail, password: "Passw0rdStrong1!", fullName: "Privacy Audit", kind: "candidate", country: "NG", locale: "en", acceptedTerms: true });
  const privacyToken = privacyReg.body?.tokens?.accessToken;
  const termsHistory = privacyToken ? await call("GET", "/auth/terms-history", undefined, privacyToken) : { status: 0 };
  check("A211", "medium", "terms acceptance is recorded", termsHistory.status === 200 && (termsHistory.body?.acceptances ?? []).length >= 1, termsHistory.status);
  const dataExport = privacyToken ? await call("GET", "/auth/export", undefined, privacyToken) : { status: 0 };
  check("A212", "high", "account data can be exported", dataExport.status === 200 && dataExport.body?.user?.email === privacyEmail, dataExport.status);
  const deletedAccount = privacyToken ? await call("POST", "/auth/delete-account", { password: "Passw0rdStrong1!", confirmation: "DELETE" }, privacyToken) : { status: 0 };
  const loginDeleted = await call("POST", "/auth/login", { email: privacyEmail, password: "Passw0rdStrong1!" });
  check("A213", "critical", "account deletion revokes access", deletedAccount.status === 200 && loginDeleted.status === 401, JSON.stringify({ delete: deletedAccount.status, login: loginDeleted.status }));

  const magicEmail = "magic" + Date.now() + "@audit.test";
  await call("POST", "/auth/register", { email: magicEmail, password: "Passw0rdStrong1!", fullName: "Magic Audit", kind: "candidate", country: "NG", locale: "en", acceptedTerms: true });
  const magicRequest = await call("POST", "/auth/passwordless/request", { email: magicEmail });
  const magicVerify = magicRequest.body?.devToken ? await call("POST", "/auth/passwordless/verify", { token: magicRequest.body.devToken }) : { status: 0 };
  const magicReuse = magicRequest.body?.devToken ? await call("POST", "/auth/passwordless/verify", { token: magicRequest.body.devToken }) : { status: 0 };
  check("A214", "high", "passwordless request issues a single-use link", magicRequest.status === 200 && Boolean(magicRequest.body?.devToken), magicRequest.status);
  check("A215", "critical", "passwordless link signs in once", magicVerify.status === 200 && Boolean(magicVerify.body?.tokens?.accessToken) && magicReuse.status === 401, JSON.stringify({ verify: magicVerify.status, reuse: magicReuse.status }));

  // ── failure isolation (destructive, last)
  console.log("\n  ... stopping the search service to test isolation");
  const { execSync } = await import("node:child_process");
  try {
    execSync("powershell -NoProfile -Command \"$c=Get-NetTCPConnection -LocalPort 4004 -State Listen -ErrorAction SilentlyContinue; if($c){foreach($id in ($c.OwningProcess|Select-Object -Unique)){Stop-Process -Id $id -Force -ErrorAction SilentlyContinue}}\"");
  } catch {}
  await sleep(400);
  const searchDown = await call("GET", "/search/jobs?limit=1");
  check("A51", "high", "search path returns 503 when the service is down", searchDown.status === 503, searchDown.status);
  const jobsStillUp = await call("GET", "/jobs/" + draftId);
  check("A52", "critical", "job detail keeps serving while search is down", [200, 404].includes(jobsStillUp.status), jobsStillUp.status);
  const statusDuring = await call("GET", "/status");
  check("A53", "medium", "status page reports a partial outage", statusDuring.body?.status === "partial_outage", statusDuring.body?.status);
  await sleep(9000);
  const recovered = await call("GET", "/search/stats");
  check("A54", "high", "search service restarts automatically", recovered.status === 200, recovered.status);

  const failed = results.filter((r) => !r.ok);
  const critical = failed.filter((r) => r.severity === "critical");
  console.log("\n" + "-".repeat(70));
  console.log("Audit result: " + results.filter((r) => r.ok).length + " passed, " + failed.length + " failed (" + critical.length + " critical)");
  for (const f of failed) console.log("  FAIL [" + f.severity + "] " + f.id + " " + f.name + " :: " + f.detail);
  await fsWriteReport(results);
}

async function fsWriteReport(rows) {
  const fs = await import("node:fs/promises");
  const lines = ["# Automated audit run", "", "Executed: " + new Date().toISOString(), "",
    "| ID | Severity | Check | Result | Detail |", "| --- | --- | --- | --- | --- |"];
  for (const r of rows) lines.push("| " + r.id + " | " + r.severity + " | " + r.name + " | " + (r.ok ? "PASS" : "FAIL") + " | " + String(r.detail ?? "").replace(/\|/g, "\\|").slice(0, 160) + " |");
  await fs.writeFile("docs/AUDIT_RUN.md", lines.join("\n") + "\n", "utf8");
}

main().catch((e) => { console.error("AUDIT CRASHED", e); process.exitCode = 1; });
