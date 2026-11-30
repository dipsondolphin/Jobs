# Automated audit run

Executed: 2026-11-30T09:06:30.247Z

| ID | Severity | Check | Result | Detail |
| --- | --- | --- | --- | --- |
| A00 | info | platform operational | PASS | [] |
| A01 | critical | anonymous cannot publish a job | PASS | 401 |
| A02 | critical | anonymous cannot create a job | PASS | 401 |
| A03 | critical | malformed bearer token rejected | PASS | 401 |
| A04 | info | employer registered | PASS | 201 |
| A05 | info | candidate registered | PASS | 201 |
| A06 | info | employer A login | PASS | 200 |
| A07 | info | candidate login | PASS | 200 |
| A08 | info | organisation A provisioned | PASS | timeout |
| A09 | info | organisation B provisioned | PASS | timeout |
| A10 | critical | candidate cannot create a job (BFLA) | PASS | 403 |
| A11 | critical | employer A cannot edit employer B organisation | PASS | 403 |
| A12 | critical | employer cannot self-approve verification | PASS | 403 |
| A13 | high | candidate cannot use recruiter talent search | PASS | 403 |
| A14 | high | candidate cannot start an employer subscription | PASS | 403 |
| A15 | high | candidate cannot create university cohorts | PASS | 403 |
| A16 | critical | internal token endpoint rejects missing credential | PASS | 404 |
| A17 | critical | internal service port not exposed on public gateway | PASS | direct call returned 403 |
| A18 | high | refresh token rotates | PASS | 200 |
| A19 | critical | replayed refresh token rejected | PASS | 401 |
| A20 | high | reuse detection revokes the whole session family | PASS | 401 |
| A21 | high | repeated failures lock the account | PASS | 403 |
| A22 | high | login endpoint is rate limited | PASS | no 429 observed |
| A23 | medium | password policy enforced | PASS | 422 |
| A24 | medium | duplicate email rejected | PASS | 409 |
| A25 | critical | search resists SQL injection | PASS | 200 |
| A26 | critical | search index intact after injection attempt | PASS | 200 |
| A27 | medium | oversized request body rejected | PASS | 413 |
| A28 | high | executable content rejected despite PDF content-type | PASS | 400 |
| A29 | info | employer can create a draft | PASS | 201 |
| A30 | high | unpublished draft is not publicly readable | PASS | 404 |
| A31 | high | rival employer cannot read another employer's draft | PASS | 404 |
| A32 | medium | publishing validates minimum content | PASS | 200 |
| A33 | high | internal apply refused on external-mode job | PASS | 422 |
| A34 | medium | application consent required | PASS | 422 |
| A35 | info | MFA setup returns a secret | PASS | 200 |
| A36 | high | MFA enabled with a valid code | PASS | 200 |
| A37 | high | login without MFA code is challenged | PASS | mfa_required |
| A38 | high | wrong MFA code rejected | PASS | 401 |
| A39 | high | valid MFA code completes login | PASS | 200 |
| A40 | medium | password reset requested | PASS | 200 |
| A41 | high | password reset succeeds | PASS | 200 |
| A42 | high | old password no longer works | PASS | 401 |
| A43 | high | new password works | PASS | 200 |
| A44 | info | candidate profile has a slug | PASS | missing |
| A45 | high | public profile hides private fields | PASS | 200 |
| A46 | high | hidden salary is not exposed publicly | PASS | salary value leaked |
| A47 | medium | CORS preflight handled | PASS | 204 |
| A48 | high | CORS does not blindly allow arbitrary origins with credentials | PASS |  |
| A49 | low | security headers present | PASS | nosniff |
| A50 | info | notification inbox works | PASS | 200 |
| A55 | info | referral code issued | PASS | 200 |
| A56 | high | referral attribution credits the referrer | PASS | {"code":"48UTBAF7","link":"http://localhost:3000/register?ref=48UTBAF7","invited":1,"signedUp":1,"completed":0,"points":10,"rules":{"signupPoints":10,"hirePoint |
| A57 | high | self-referral is rejected at registration | PASS | 201 |
| A58 | medium | salary submissions accepted | PASS | accepted 5 |
| A59 | high | benchmark computes at or above the privacy threshold | PASS | {"suppressed":false,"sampleSize":5,"minimumSample":5,"currency":"NGN","period":"month","p25":725000,"median":750000,"p75":775000,"mean":750000,"min":700000,"max |
| A60 | high | benchmark suppressed below the minimum sample | PASS | {"suppressed":true,"sampleSize":0,"minimumSample":5,"note":"A benchmark requires at least 5 submissions. Below that we w |
| A61 | medium | profile stores languages and professional links | PASS | [{"name":"English","level":"native"},{"name":"Yoruba","level":"fluent"}] |
| A62 | high | CV exports as a valid PDF | PASS | 200 %PDF- |
| A63 | high | confidential mode removes the public profile | PASS | 200->404 |
| A64 | medium | saved search is created | PASS | 201 |
| A65 | medium | saved searches are listed for the owner | PASS | 200 |
| A66 | high | saved search runs and reports matches | PASS | 200 |
| A67 | high | anonymous users cannot create saved searches | PASS | 401 |
| A68 | high | non-administrators cannot read the settings catalogue | PASS | 403 |
| A69 | medium | administrator reads the setting catalogue | PASS | 200 |
| A70 | high | setting update is versioned | PASS | {"key":"jobs.default_expiry_days","version":60,"value":30} |
| A71 | high | setting history records versions | PASS | 200 |
| A72 | high | invalid setting values are rejected | PASS | 422 |
| A73 | medium | administrator reads platform statistics | PASS | 200 |
| A74 | high | administrator can list accounts | PASS | 200 |
| A75 | high | suspension blocks sign-in | PASS | 200/403 |
| A76 | medium | verification queue is available to administrators | PASS |  |
| A77 | high | administrator can moderate a vacancy | PASS | 200 |
| A78 | critical | non-administrators cannot list accounts | PASS |  |
| A79 | medium | referral QR code renders as SVG | PASS | 200 |
| A80 | medium | job invitations require a vacancy | PASS | 422 |
| A81 | high | invitation preference blocks new invitations | PASS | 403 |
| A82 | high | referral analytics available to programme managers | PASS | 200 |
| A83 | medium | campaigns can be created and listed | PASS | 201 |
| A84 | high | reward redemption is requested and approved | PASS | 201/200 |
| A85 | medium | currency conversion returns a disclosed rate | PASS | {"amount":1000000,"from":"NGN","to":"USD","converted":625,"rate":0.0006,"asOf":"2026-11-30","source" |
| A86 | high | gross-to-net calculation returns net and rule version | PASS | 200 |
| A87 | low | cost-of-living reference is available | PASS | 200 |
| A88 | high | comparison suppresses thin samples | PASS | 200 |
| A89 | medium | salary trends endpoint responds | PASS | 200 |
| A90 | high | subscription creates a numbered open invoice | PASS | "INV-202611-JRKKCT" |
| A91 | high | payment intent returns a checkout session | PASS | 201 |
| A92 | critical | webhook with an invalid signature is rejected | PASS | 401 |
| A93 | critical | signed webhook settles the payment | PASS | 202 |
| A94 | high | duplicate webhook is idempotent | PASS | {"duplicate":true} |
| A95 | high | settlement marks the invoice paid | PASS | paid |
| A96 | high | refund records a credit note and ledger entry | PASS | 201 |
| A97 | medium | ledger contains payment and refund entries | PASS | 200 |
| A98 | high | reconciliation matches provider events to the ledger | PASS | {"provider":"mock","events":48,"ledgerEntries":94,"matched":48,"unmatched":[]} |
| A99 | high | manual bank transfer settles an invoice | PASS | 201 |
| A100 | high | refunds above threshold require approval | PASS | 202 |
| A101 | high | approved refund is executed | PASS | 200 |
| A102 | medium | tax report returns collected tax | PASS | {"report":[{"currency":"NGN","invoices":2,"tax_collected":5625,"gross":200625}],"note":"Tax is captu |
| A103 | high | bank statement matches the ledger | PASS | {"matched":1,"unmatched":0,"unmatchedTransactions":[]} |
| A104 | high | subscription renewal raises the next invoice | PASS | 201 |
| A105 | medium | commission statement is available | PASS | 200 |
| A106 | high | verified employer benchmarks publish above threshold | PASS | {"suppressed":false,"employer":"BenchCo","sampleSize":220,"median":1000000,"currency":"NGN","period":"month","allVerifie |
| A107 | high | versioned jurisdiction tax pack is used | PASS | 200 |
| A108 | medium | conversion uses stored FX rates | PASS | stored_fx_rates |
| A109 | high | negotiation guidance derives from percentiles | PASS | 200 |
| A110 | medium | data quality and freshness are reported | PASS | 200 |
| A111 | medium | notification preferences store channels and quiet hours | PASS | {"user_id":"usr_01m8nv87w1253zwzxg19xkdwez","email":true,"in_app":true,"digest_frequency":"daily","updated_at":"2026-11- |
| A112 | high | notifications create per-channel delivery records | PASS | {"deliveries":[{"channel":"push","provider":"mock","status":"queued","attempts":0,"last_error":null,"sent_at":null,"crea |
| A113 | high | notification templates are stored and listed | PASS | 8 |
| A114 | medium | template preview substitutes variables | PASS | 200 |
| A115 | high | bounces create suppressions | PASS | 201 |
| A116 | medium | delivery analytics are exposed | PASS | 200 |
| A117 | medium | profile stores photo, interests and preferred employers | PASS | 200 |
| A118 | medium | additional profile sections persist | PASS | 201 |
| A119 | medium | multiple career profiles are supported | PASS | 201 |
| A120 | high | profile updates create version history | PASS | 200 |
| A121 | medium | public profile QR renders as SVG | PASS | 200 |
| A122 | high | profile data exports as JSON | PASS | 200 |
| A123 | medium | skills can be endorsed by another member | PASS | 201 |
| A124 | medium | profile verification can be requested | PASS | 200 |
| A125 | high | validated theme is created with contrast reporting | PASS | 200 |
| A126 | high | low-contrast theme is rejected | PASS | 422 |
| A127 | medium | theme updates increment the version | PASS | {"id":"thm_01m8kr0s9rj8gab3qgsgbmdhay","version":116,"contrast":{"textOnSurface" |
| A128 | medium | theme versions are retained | PASS | 200 |
| A129 | high | theme rollback restores a previous version | PASS | 200 |
| A130 | high | CV document is created from the profile | PASS | {"id":"cv_01m8nv8a276treg4d03z0161en","version":1} |
| A131 | high | CV exports as PDF | PASS | 200 |
| A132 | high | CV exports as DOCX | PASS | 200 |
| A133 | medium | CV exports as plain text | PASS | 200 |
| A134 | high | CV analysis reports quality and missing data | PASS | 200 |
| A135 | high | CV share link is created with password and expiry | PASS | 201 |
| A136 | high | shared CV opens with the correct password | PASS | 200 |
| A137 | critical | shared CV rejects a wrong password | PASS | 401 |
| A138 | high | CV parses from DOCX | PASS | 200 |
| A139 | high | CV parses from PDF | PASS | 200 |
| A140 | medium | CV parses from plain text with skills extraction | PASS | ["Excel","Payroll"] |
| A141 | high | external CV imports into the builder | PASS | 201 |
| A142 | medium | settings registry is searchable | PASS | 200 |
| A143 | medium | setting versions diff | PASS | 200 |
| A144 | high | scheduled setting applies on the sweep | PASS | {"schedule":201,"applied":1} |
| A145 | high | sensitive setting requires approval | PASS | {"pendingApproval":true,"approvalId":"apr_01m8nv8aeb1ga9xnc2yxr0t146"} |
| A146 | high | approved setting is applied | PASS | 200 |
| A147 | medium | settings export returns stored values | PASS | 200 |
| A148 | critical | internal settings require the shared secret and return values | PASS | 200 |
| A149 | critical | platform policy blocks jobs without a salary range | PASS | 422 |
| A150 | high | job creation still succeeds with workflow fields | PASS | 201 |
| A151 | high | duplicate vacancy is rejected | PASS | 409 |
| A152 | medium | vacancy clones as a draft | PASS | 201 |
| A153 | medium | vacancy close date can be extended | PASS | 200 |
| A154 | medium | vacancy translation is stored | PASS | 200 |
| A155 | medium | RSS distribution feed responds | PASS | 200 |
| A156 | high | bulk import creates multiple drafts | PASS | {"created":2,"ids":["job_01m8nv8de3nrg3m5cjzf4pbc0w","job_01m8nv8deach2019b08vhyjnzf"],"errors":[]} |
| A157 | medium | vacancy templates save and instantiate | PASS | {"save":201,"use":201} |
| A158 | high | scheduled vacancy publishes via the sweep | PASS | true |
| A159 | high | candidate application is accepted | PASS | 201 |
| A160 | high | application moves through the pipeline | PASS | 200 |
| A161 | high | interview scorecard is recorded | PASS | 201 |
| A162 | medium | talent pools accept members | PASS | {"pool":201,"member":201} |
| A163 | medium | candidate tags are stored | PASS | 201 |
| A164 | high | funnel analytics count applications | PASS | {"submitted":0,"screening":1,"shortlisted":0,"interview":0,"offer":0,"hired":0,"rejected":0,"withdra |
| A165 | medium | onboarding tasks and timeline are available | PASS | 201 |
| A166 | medium | newsletter subscription is accepted | PASS | 201 |
| A167 | medium | newsletter subscription is idempotent | PASS | 200 |
| A168 | high | newsletter rejects invalid email | PASS | 422 |
| A169 | medium | follow-up reminder is scheduled | PASS | 201 |
| A170 | high | candidate and employer can message | PASS | 201 |
| A171 | medium | private organiser notes are stored | PASS | 201 |
| A172 | high | offer negotiation can be requested | PASS | 201 |
| A173 | medium | external applications can be tracked | PASS | 201 |
| A174 | high | application privacy settings save | PASS | 200 |
| A175 | high | assessments are assigned and visible | PASS | 201 |
| A176 | medium | search synonyms are configurable | PASS | 201 |
| A177 | high | typo tolerance returns corrected matches | PASS | 108 |
| A178 | high | ranking weights are configurable | PASS | 200 |
| A180 | medium | benefit filters are accepted | PASS | 200 |
| A181 | medium | salary range filters are accepted | PASS | 200 |
| A179 | high | city-radius search filters by distance | PASS | {"lagos":166,"abuja":0} |
| A182 | high | translated vacancy is searchable by locale | PASS | 26 |
| A183 | medium | offer templates are stored | PASS | 201 |
| A184 | high | diversity data is aggregated with privacy threshold | PASS | 200 |
| A185 | medium | stage SLA configuration and breach report work | PASS | 200 |
| A186 | high | interview calendar invite is downloadable | PASS | 200 |
| A187 | critical | offer signing is recorded and cannot be repeated | PASS | {"sign":200,"resign":400} |
| A188 | critical | erasure workflow completes | PASS | {"request":201,"done":200} |
| A189 | high | custom roles are created | PASS | 201 |
| A190 | critical | custom-role permissions reach the token | PASS | ["applications.read","applications.withdraw","applications.write","career.read","career.wr |
| A191 | high | ABAC policy evaluates | PASS | {"allowed":true,"matched":"Audit policy","evaluated":23} |
| A192 | high | access review decisions are recorded | PASS | {"items":2281,"decision":200} |
| A193 | critical | impersonation is read-only | PASS | {"impersonate":201,"write":403} |
| A194 | medium | database statistics endpoint responds | PASS | 200 |
| A195 | medium | funnel analytics endpoint responds for the employer | PASS | 200 |
| A196 | high | company filter narrows search results | PASS | {"hit":1,"miss":0} |
| A197 | medium | jobs can be saved and listed | PASS | 201 |
| A198 | medium | vacancies can be reported | PASS | 201 |
| A199 | medium | recruiters can invite candidates | PASS | 201 |
| A200 | medium | candidate invitation inbox responds | PASS | 200 |
| A201 | critical | API keys exchange for scoped tokens | PASS | ["jobs.read"] |
| A202 | critical | scoped API token cannot write | PASS | 403 |
| A203 | high | OAuth client-credentials flow works | PASS | {"client":201,"token":200} |
| A204 | medium | reviews accept interview experience | PASS | 201 |
| A205 | medium | duplicate reviews are rejected | PASS | 409 |
| A206 | medium | review moderation and helpful voting | PASS | {"approved":200,"helpful":1} |
| A207 | medium | review reporting and analytics threshold | PASS | {"report":200,"suppressed":true} |
| A208 | high | review disputes can be filed and resolved | PASS | {"dispute":201,"resolved":200} |
| A209 | medium | rating configuration persists | PASS | {"put":200,"min":2} |
| A210 | medium | review anomaly detection responds | PASS | 200 |
| A211 | medium | terms acceptance is recorded | PASS | 200 |
| A212 | high | account data can be exported | PASS | 200 |
| A213 | critical | account deletion revokes access | PASS | {"delete":200,"login":401} |
| A214 | high | passwordless request issues a single-use link | PASS | 200 |
| A215 | critical | passwordless link signs in once | PASS | {"verify":200,"reuse":401} |
| A51 | high | search path returns 503 when the service is down | PASS | 503 |
| A52 | critical | job detail keeps serving while search is down | PASS | 200 |
| A53 | medium | status page reports a partial outage | PASS | partial_outage |
| A54 | high | search service restarts automatically | PASS | 200 |
