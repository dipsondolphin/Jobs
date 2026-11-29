# CI/CD and release process

## Pipelines
- **CI** (GitHub Actions): tests, web build, secret scan (gitleaks), npm audit, container image build, release notes.
- **Container scan**: add Trivy step in CI before push.
- **Staging**: deploy `docker compose -p dexxa-staging -f docker-compose.yml -f docker-compose.staging.yml up -d` after CI passes.
- **Production**: `scripts/deploy-rolling.sh`, health-gated, rolls back the service on failure.

## Branch protection (repository settings)
- Require PR, at least one approval, CI green, up-to-date branch, no force-push.
- Require signed commits if policy mandates.

## Approvals and rollback
- Production deploys require a manual approval in the GitHub Environment.
- Rollback: `git revert` + rolling deploy, or re-run the previous image tag.

## Release notes
`node scripts/release-notes.mjs > RELEASE_NOTES.md` (or CI release job).
