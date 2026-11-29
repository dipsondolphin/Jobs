# UI implementation status

| Surface | Route | Data source | Status |
| --- | --- | --- | --- |
| Home | `/` | search + employers via gateway | ✅ SSR, featured jobs, categories, carousel |
| Job search | `/jobs` | `/search/jobs` | ✅ filters, facets, sort, cursor paging |
| Job detail | `/jobs/[id]` | `/jobs/:id`, `/employers/:id` | ✅ JSON-LD, apply flow, similar roles |
| Companies | `/companies` | `/employers` | ✅ |
| Company profile | `/companies/[slug]` | employer + organisation jobs | ✅ |
| Universities | `/universities` | `/universities` | ✅ |
| University profile | `/universities/[slug]` | institution + programmes | ✅ |
| Students | `/students` | static + readiness illustration | ✅ |
| Pricing | `/pricing` | `/billing/plans` + quote API | ✅ interactive calculator |
| Status | `/status` | `/status` | ✅ live aggregation |
| Sign in | `/login` | Next route handler → identity | ✅ MFA challenge supported |
| Register | `/register` | Next route handler → identity | ✅ four account kinds |
| Candidate dashboard | `/dashboard` | applications, profile, passport, notifications | ✅ |
| Employer dashboard | `/employer` | org, jobs, applications, metrics | ✅ with provisioning state |
| New job | `/employer/jobs/new` | create + publish | ✅ full structured form |
| ATS | `/employer/ats` | applications + transitions | ✅ kanban with actions |
| Design system | `/design-system` | static | ✅ |
| Candidate profile editor | `/profile` | — | ⬜ next sprint |
| Career passport page | `/career` | — | ⬜ next sprint |
| Admin console | `/admin` | — | ⬜ |
| University portal | `/university` | — | ⬜ |
| Developer portal | `/developers` | — | ⬜ |

Every implemented page is server-rendered except interactive islands (search bar, filters, apply panel,
forms, carousel, theme toggle, pipeline actions).
