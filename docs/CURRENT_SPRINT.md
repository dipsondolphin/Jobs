# Current sprint — Sprint 05 (completion) and Sprint 14 (start)

## Sprint 05 — Candidate profiles (completion)

Goal: a candidate can fully manage their professional profile from the UI.

Done: profile model, experience, education, skills, document upload, completeness scoring, visibility.

Remaining:
- [ ] Editable profile screen at `/profile` with section-level save and optimistic feedback.
- [ ] Document manager (rename, set primary, delete, preview).
- [ ] Visibility controls with plain-language explanation of who can see what.
- [ ] Photo upload with optional visibility.
- [ ] Localisation keys for all new strings.

Exit criteria: create → complete → public profile renders → recruiter search finds the candidate →
completeness reaches 100% → audit entries recorded → tests updated.

## Sprint 14 — CV and document studio (start)

Goal: produce a professional, ATS-safe CV from profile data.

Scope: template gallery (Nigeria, UK, US, EU), PDF export, DOCX export, section ordering, version history,
public share link with expiry, ATS compatibility report.

Dependencies: profile completeness (Sprint 05) and object storage adapter (exists).

## Blockers

None technical. Payment, email and AI integrations remain disabled pending credentials and are tracked in
[KNOWN_ISSUES.md](KNOWN_ISSUES.md).
