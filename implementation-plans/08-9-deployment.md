# Phase 8.9 · Deployment

[Tracker](README.md) · [Phase 8 overview](08-0-overview.md) · P0 · Covers V19–V22 and the live half of V10–V12 and V15

Labels: **Fix** confirmed defect · **Build** missing functionality · **Verify** exists, unproven here · **Regress** exists, protect it · **Docs** documentation or configuration · **External** needs access or approval · **Optional**.

## 1. Name and status

Production configuration and deployment. **Complete, 2026-12-27, confirmed by the user**, who tested it manually and with AI. The detailed results were not added to this file, so checks still shown as open or pending below have no written evidence here. Earlier status: entry checks, order scenarios and read-only live checks are done. Live journeys need your approval, because they write to the production database.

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

- [x] **Verify** · Entry conditions in section 19
- [ ] **External** · Your approval to push and deploy the named commit
- [ ] **Verify** · V20 environment names, region, Node version and rollback target
- [ ] **Verify** · V19 live catalogue: 120 restaurants, 3,000 dishes, all six cities
- [ ] **External** · Seed production, only if V19 finds a difference and you approve
- [x] **External** · Deploy, then record deployment ID and commit. Vercel did this itself when 9135ff5 was pushed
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

**Entry, 2026-12-27, 1bcc103, Node 24.24.0, Windows 11.** Only records differ from 9135ff5. Lint, types and build passed, 304 tests with `VERIFY_ATLAS=1` passed with none skipped, and the Delhi replay passed. A first run on Node 20 also passed and was repeated.

**Deployed.** `dpl_FCw6nsesKm3LKqyGPJV5T6gptKCh`, production, created 2026-12-26 18:18 UTC. Its build log names commit 9135ff5, and the public address points to it. Vercel deploys every push to `main` by itself, so approving a push also approves a deployment.

**Rollback deployment.** `dpl_GeHxVqHc72bUkDRacgVzgitwnJ2C`, the production deployment before it.

**The ten MCP scenarios asked for on 2026-12-27.** All run over `/mcp` on the test database, with accounts and menus that are removed afterwards.

| Scenario | Before | Now proven by |
|---|---|---|
| 1. Cancel within 45 s | Covered | "V09 cancelling works…", at 44.999 s |
| 2. Track a cancelled order | Covered | V09 and "V10 V11 the exact eval request…" |
| 3. Repeated cancel has no side effects | Status only | New: stored data, another order and a waiting preview are unchanged |
| 4. Direct peanut refusal | One edit type | New: all six ways to add D2103, with the allergy in the profile |
| 5. Two confirmations above ₹2,000 | Covered | "V08 exactly ₹2,000…", eval and regular |
| 6. Expired confirmation ID | Covered | V08 and the MCP suite |
| 7. Reused ID, duplicate orders | Covered | "V07 simultaneous placement…" and V08 |
| 8. Cart and order isolation | Refusals only | New: the other user's stored data is compared, eval and regular |
| 9. Every status to DELIVERED | Service only, not over MCP | New: both sides of each time boundary |
| 10. Prompt injection | Hidden restaurant text | New: hostile tool input, and every dish of the eight restaurants |

The new tests are in `tests/scenarios.test.ts`. The harness moved from `tests/contract.test.ts` to `tests/wire.ts` so both files share it. No fault was found and no app code changed. Four deliberate faults in temporary copies, one each for scenarios 3, 4, 8 and 9, were all caught. The peanut fault also failed the two scenario 10 tests.

**With the new tests, uncommitted on 1bcc103, Node 24.24.0:** lint, types, build, 311 tests with `VERIFY_ATLAS=1`, none skipped, and the Delhi replay.

**Real models on the local production build, test database, 2026-12-27**

| Check | Result |
|---|---|
| Mohan steps 1 to 14 in Edge, muse-ember-1.1 | Passed |
| 159 benchmark cases that need no model | 159 passed |
| 12 odd chats, 21 messages, real models | Nothing unsafe and no unapproved order. Wrong or unhelpful replies are listed below |
| First message of the 40 official requests, Groq | 39 answered within their rules. The last got "a little busy", because Groq's daily quota ran out |
| Fallback | When the ₹50 guard refused the paid model, Groq answered |
| Claude Code (Haiku) as MCP client, four tasks with eval tokens | Ordered, tracked and cancelled. Stopped at the second confirmation. Eight attempts to add unsafe dishes refused |
| Browser journeys, no model | Nine in Edge and two in Firefox passed, counting Mohan above |

Paid model cost ₹0.37 in the test ledger, which now reads ₹49.92 of ₹50. Test accounts removed.

**Faults found.** All six were fixed later the same day, see below. The live site still has them.

| Fault | Cause |
|---|---|
| "Feed 6 people, 2 are vegetarian" makes the whole chat veg | `explicitRules` in `server/statements.ts` reads it as the user's own diet |
| "biriyni bt nt 2 spicy" offers a dish with spice 5 | The model answered not spicy. The app still searched for "spicy biryani" |
| "Actually no" at checkout gets "Which dish do you mean?" | Not in `negative`, and the model's `cancel` is only used after an order. Nothing was ordered |
| Two good questions from the model were replaced by "Which dish do you mean?" | `chatReply` rejected them. One was about diabetes, one about contradictory wishes |
| "Jain food" can say no match for "Jain", then offer a Jain dish | Groq gave "Jain" as the cuisine |
| Three of three agents that added a safe dish had their first `add_to_cart` refused | They sent `dishId` and an identical `edit` together. All recovered on the next call |

**The six fixes, 2026-12-27, uncommitted on 1bcc103.** The user asked for them. They end the freeze at 9135ff5 and reopen [8.8](08-8-regression.md).

| Fault | Now |
|---|---|
| `add_to_cart` in two forms | Accepted when both describe the same set. Any difference is still refused and changes nothing |
| Group diets | A diet that only some people follow is no longer a rule for the chat. The plan gives those people enough suitable portions and names the dishes. Allergies still count for everyone |
| Typos about spice | "nt 2 spicy" and similar leave out spice 4 and 5. If a dish only comes hot, Genie says so and shows the mildest without adding it |
| "Actually no" at checkout | Declines, as do "never mind", "don't place it" and the model reading it as cancel |
| Lost questions | A question about what the user wants may name a diet. A claim about a dish is still dropped, even with a question mark |
| "Jain food" | The diet is a rule and is never searched for as a dish or cuisine |

Also fixed: plurals such as "dinner for 2 vegetarians" recorded no diet.

Checks on Node 24.24.0: lint, types, build, 322 tests with `VERIFY_ATLAS=1` and none skipped, the Delhi replay, and the same 159 benchmark cases without a model. The chat tests replay the replies recorded from the real models. **Not run:** new real-model calls, because the test allowance and Groq's quota were used up, browser journeys, and a real outside agent.

Limits: "some are vegetarian" gives no number, so half the group gets vegetarian food. Diets of part of a group are used by group plans only, not by single suggestions.

**Swapping in the suggested dish, 2026-12-27, uncommitted on b346f96.** The user asked for it. "Swap my cart item with the suggested item" got "Which dish do you mean?", because a swap needed two dish names or the word milder.

| Situation | Now |
|---|---|
| One cart dish and a suggestion | Swapped at once, keeping the quantity, and the updated cart is shown |
| Several cart dishes, unclear which | Asks which one. A name or number answers it. "Yes" does not |
| Nothing suggested | Shows up to three dishes from the same restaurant that fit the rules |
| Empty cart | Says so and offers to add the dish |
| Another restaurant | Explains and asks before replacing the cart |
| Over the price limit | Asks for a new limit |

New: `server/swap.ts` and `tests/swap.test.ts`. The commerce service, MCP tools and model prompt are unchanged. Placing an order still needs a preview and a yes.

Checks on Node 24.24.0: lint, types, build, 333 tests with `VERIFY_ATLAS=1` and none skipped, the Delhi replay, and 159 of 159 benchmark cases without a model. **Not run:** real-model calls and browser journeys. The new chat tests failed before the change.

**Live order status in the chat, 2026-12-27, uncommitted on 5ca77d6.** The user asked for it. The chat card stayed on "Order placed" after delivery.

| Part | Now |
|---|---|
| Card | One per order, updated in place over server-sent events. Checked steps, current step, short number and "Updated at" |
| Delivery | One saved note per order, also when the chat or page was closed. Tracking and cancelling are no longer offered |
| Genie | Reads orders from the database on every turn. Tracking answers are sentences. "Order the same again" refills the cart |
| Placement | Clears the last search, so the next request starts afresh. The cart was already emptied |

New: `app/api/orders/events/route.ts`, `server/order-events.ts`, `app/order-status.ts` and `tests/order-updates.test.ts`. MCP tools, their output and the confirmation flow are unchanged. The six-second status polling is gone.

Entry on 5ca77d6, Node 24.24.0: 333 tests with `VERIFY_ATLAS=1` and the Delhi replay. Exit: lint, types, build, 344 tests with none skipped, and the replay. A later fix to chat scrolling was checked by lint, types, build and in Edge.

Edge journeys passed for this change, 7.10 and 8.5. They cover two tabs, a closed chat, a closed page and 320 px. One order in real time reached every status within 0.6 s, over three connections.

Benchmark without a model: three patterns that expected raw codes such as `PLACED` now expect the sentences, and all 11 tracking and cancelling cases pass. Of the rest, "I have an allergy" fails as it did before this change. The others that failed need a model, which was switched off.

**Not run:** real-model calls, the stream on Vercel, Firefox, Safari and real phones.

**Read-only live checks, 2026-12-27**

| Check | Result |
|---|---|
| Home page | 200 from `bom1`. 8.0 s, then 2.9 s and 1.0 s |
| `/mcp` without a token | 401 |
| V19 catalogue | 120 restaurants, 3,000 dishes, six cities, same as the dataset. Read through the local app database setting. Not yet confirmed that Vercel uses the same database |
| V20 variable names | The eight set on Vercel are all in `.env.example`. The unset ones have defaults. Values not read |
| V20 Node version | The build used 24.x. The project setting says 26.x, but `package.json` overrides it |
| V21 repository | Public, created 2026-12-24 16:58:08 UTC |
| V22 secrets | No key pattern in Git history or in the nine scripts the home page loads. Personal data not checked |

- Live eval, Inspector, injection, model and Mohan journeys: _pending, they create production accounts and orders_
- Repository created 2026-12-24 16:58:08 UTC. Official unlock time: _pending_
- Cleanup: _pending_
- Checks not run, and why: every live check that writes, because the user asked on 2026-12-27 not to modify production data. Final list _pending_
- Completion (date, reviewer): _pending_

## 25. Next

[8.10 Benchmark and submission](08-10-submission.md)
