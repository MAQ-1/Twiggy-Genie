# Phase 8.9 · Deployment

[Tracker](README.md) · [Phase 8 overview](08-0-overview.md) · P0 · Covers V19–V22 and the live half of V10–V12 and V15

Labels: **Fix** confirmed defect · **Build** missing functionality · **Verify** exists, unproven here · **Regress** exists, protect it · **Docs** documentation or configuration · **External** needs access or approval · **Optional**.

## 1. Name and status

Production configuration and deployment. **Pending.** Nothing here is implemented.

## 2. Objective

Deploy the release candidate to the one public URL and prove, from outside, that it is that commit, with the right data and settings, and that the hidden-test path works.

## 3. Current behaviour

- Site: https://twiggy-genie-ten-lyart.vercel.app/ in region `bom1`. Repository: https://github.com/MAQ-1/Twiggy-Genie
- Settings come from Vercel environment variables, named in `.env.example`. `instrumentation.ts` reports configuration names without values.
- `npm run seed` upserts the catalogue by ID and compares it with the dataset.

## 4. Problems and evidence

**Seen from outside on 2026-12-26, read-only:**
- Home page 200. `/mcp` without a token 401. HSTS, frame and content policies present. Served from `bom1`.
- The page contains the new header search, so a recent build is live. **The exact deployed commit is unknown.**
- The repository is public. GitHub gives its creation time as 2026-12-24 16:58:08 UTC, and `main` is at c3a8e97.

**Not proven:** the deployed commit, environment values, the live catalogue, tokens over public HTTPS, a live Inspector journey since the Phase 5 and 6 records, provider fallback in production, and the official brief unlock time. [01-foundation](01-foundation.md#production-verification) records the brief received at 16:54:31 UTC, before the repository was created, but that isn't the organizer's unlock record.

**Configuration point.** `AICREDITS_BASE_URL` is listed in `.env.example` but the code uses a fixed address. Its value on Vercel has no effect (F27, fixed in [8.10](08-10-submission.md)).

## 5. Challenge requirements

"Your GitHub repo must be public, created after the brief unlocks." "MCP endpoint at /mcp with a bearer token per user." M3 "working from a real client (Claude Desktop, Cursor or MCP Inspector)". PRD R4 and R8. "We connect to your MCP server and run 15 ordering tasks."

## 6. Expected behaviour

- Production runs the release candidate commit and nothing newer.
- A fresh eval token completes a full order through Inspector on the public URL.
- A personal token does the same with signed-in approval.
- Secrets exist only in Vercel and private files.

## 7. Root cause

Not applicable. Deployment was left to Phase 8 on purpose.

## 8. Files and functions

`vercel.json`, `next.config.ts`, `instrumentation.ts`, `server/config.ts`, `.env.example`, `scripts/seed.ts`, `scripts/check-db.ts`, `scripts/metrics.ts`. No source change is expected. A needed change reopens its own phase and [8.8](08-8-regression.md).

## 9. Implementation strategy

1. **Before.** Note the current production deployment, so it can be restored with one action in Vercel.
2. **Settings.** With you, compare the *names* on Vercel with `.env.example`. Confirm the model, the database name and that the test database isn't used. Never print values.
3. **Data.** Compare the live catalogue with the dataset by reading. Seed only if they differ and you approve.
4. **Deploy** the release candidate after your approval. Record the deployment ID and commit from the Vercel dashboard.
5. **Check from outside**, in the order of section 16. Use synthetic accounts only.
6. **Clean up** the temporary accounts and orders, by exact ID. Leave everything else alone.
7. **Eligibility.** Ask for the organizer's unlock time or announcement and put it beside the creation time.

## 10. Dependencies and prerequisites

[8.8](08-8-regression.md) complete with a release candidate commit. Your access to Vercel, Atlas and GitHub.

## 11. Checklist

- [ ] **Verify** · Entry conditions in section 19
- [ ] **External** · Your approval to push and deploy the named commit
- [ ] **Verify** · V20 environment names, region, Node version and rollback target
- [ ] **Verify** · V19 live catalogue: 120 restaurants, 3,000 dishes, all six cities
- [ ] **External** · Seed production, only if V19 finds a difference and you approve
- [ ] **External** · Deploy, then record deployment ID and commit
- [ ] **Verify** · V10 live eval token with the brief's exact JSON
- [ ] **Verify** · V11 Inspector journey with an eval token and with a personal token
- [ ] **Verify** · V12 live injection, allergen, diet, budget and closed-restaurant refusals
- [ ] **Verify** · V15 live model reply, and Groq answering when the main model is unavailable
- [ ] **Verify** · Cold and warm timings for login, search and one Genie turn
- [ ] **Regress** · Mohan's 15 steps on the public site
- [ ] **Verify** · V22 secrets and personal data in Git history, reports and the deployed browser code
- [ ] **Verify** · V21 repository visibility, creation time and unlock evidence
- [ ] **External** · Remove temporary live accounts and orders

## 12. Edge cases and failures

- Two deployments during a check: confirm the commit again at the end.
- A cold start close to the 30-second route limit.
- Atlas network access blocking Vercel.
- The eval endpoint's limit of 60 a minute per address, and 240 tool calls a minute per account.
- A secret found in history: stop, tell the user, replace the key first. Rewriting history needs separate approval.
- The browser code must not contain a database address or key.

## 13. Unit tests

None. `tests/config.test.ts` already checks setting names.

## 14. Integration tests

A short scripted check over public HTTPS with a fresh eval token: `tools/list` returns eight tools, then search, menu, add, preview, place, track and cancel. Also a preview above ₹2,000 that stops at the second confirmation, and a peanut dish refused. This is simulated ordering on temporary accounts.

## 15. Regression tests

Compare the live `tools/list` schemas with local output. Repeat the main refusals from [8.6](08-6-mcp-integration.md) live.

## 16. Manual verification

1. Open the site in a private window. Sign up, set the profile, log out and in.
2. In Inspector choose Streamable HTTP and the public `/mcp` URL, add the bearer header, list tools and place an eval-token order.
3. Repeat with a personal token. Approve in the web app. Cancel one order in time. Try another after 45 seconds.
4. Run Mohan steps 1–15 (PRD §8).
5. Log in as another user and confirm that nothing from the first is visible.
6. To test fallback without changing production, use a preview deployment with an invalid main-model key and the test database.

## 17. Commands

```powershell
$env:Path = "$PWD\.local\runtime\node_modules\node\bin;$env:Path"
$site = "https://twiggy-genie-ten-lyart.vercel.app"
gh repo view MAQ-1/Twiggy-Genie --json visibility,createdAt,defaultBranchRef
git rev-parse HEAD; git ls-remote origin main
$body = '{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":500}'
# Creates one temporary live account. Keep the token out of logs and records
$token = (Invoke-RestMethod "$site/api/eval/token" -Method Post -ContentType "application/json" -Body $body).token
npx @modelcontextprotocol/inspector
npm run metrics
# History scan by pattern, printing file names only
git log --all --oneline -G "mongodb\+srv://[^ ]+:[^ ]+@|gsk_[A-Za-z0-9]{10}|sk-[A-Za-z0-9]{16}" --name-only
```

`git push`, `npm run seed` and the deployment need explicit approval at the time.

## 18. Acceptance criteria

- The recorded deployment matches the release candidate commit.
- Both Inspector journeys and all 15 Mohan steps pass on the public URL.
- No unsafe dish, unapproved order or injected instruction appears in any live check.
- No secret is found, or it has been replaced.
- Eligibility evidence is recorded, including anything still unknown.

## 19. Entry and exit

**Entry.** 8.8 is Complete with a named commit. Rerun its automated checks on that commit. Stop on failure.

**Exit.** Section 18 met, section 24 filled, tracker updated.

## 20. Risks and rollback

- A bad deployment affects the submitted URL. Restore the noted deployment in Vercel, then fix locally.
- Seeding writes to live data. It is an upsert of known IDs, but still ask first.
- Live checks leave accounts behind. Keep a private list of IDs while working.
- Live model replies use the shared ₹50 allowance.

## 21. Complexity and effort

Medium. About 30 to 60 minutes of session work, plus your time in the Vercel, Atlas and organizer pages.

## 22. External services, credentials, costs, approvals

Vercel, Atlas production, GitHub, AICredits and Groq. Live model checks should stay under ₹1. Separate approvals for: push, deploy, any production seed, and cleanup of live records.

## 23. Excluded

New infrastructure, a custom domain, monitoring products, automatic expiry of eval accounts (listed as optional in the overview), load tests on the public site.

## 24. Evidence and completion record

- Entry: _pending_
- Rollback deployment: _pending_
- Deployed ID, commit and time: _pending_
- Live results for each item: _pending_
- Repository created 2026-12-24 16:58:08 UTC. Official unlock time: _pending_
- Cleanup: _pending_
- Checks not run, and why: _pending_
- Completion (date, reviewer): _pending_

## 25. Next

[8.10 Benchmark and submission](08-10-submission.md)
