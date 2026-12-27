# Phase 8 overview

[Tracker](README.md) · [Release gate](08-release.md) · Planned 2026-12-26 against c3a8e97 · 8.1 to 8.10 are complete, with 8.8 to 8.10 confirmed by the user on 2026-12-27

Phase 8 fixes what the audit found, proves what was never proven on the current code, then deploys, measures and submits. The stack, the architecture and the eight tools stay as they are.

**Where things stand.** 28 confirmed defects, 3 missing mandatory pieces and 22 features that exist but aren't proven on this code. Counts and IDs are listed under [Findings](#findings).

## Subphases in execution order

| Plan | Priority | Needs | Covers | Effort | Status |
|---|---|---|---|---|---|
| [8.1 Safety capture and limits](08-1-safety-capture.md) | P0 | Phases 1–7.10 | F01–F07, M1 | 35–50 min | [Complete](08-1-safety-capture.md#24-evidence-and-completion-record) |
| [8.2 Account isolation and privacy](08-2-account-isolation.md) | P0 | 8.1 | F08–F11, V01–V04 | 30–45 min | [Complete](08-2-account-isolation.md#24-evidence-and-completion-record) |
| [8.3 Cart transactions](08-3-cart-transactions.md) | P1 | 8.2 | F12, F16, V05 | 25–40 min | [Complete](08-3-cart-transactions.md#24-evidence-and-completion-record) |
| [8.4 Genie correctness](08-4-genie-correctness.md) | P1 | 8.1, 8.3 | F13–F15, V13–V15 | 40–60 min | [Complete](08-4-genie-correctness.md#24-evidence-and-completion-record) |
| [8.5 Frontend sync](08-5-frontend-sync.md) | P1 | 8.2, 8.3, 8.4 | F17–F21, F28 | 45–70 min | [Complete](08-5-frontend-sync.md#24-evidence-and-completion-record) |
| [8.6 MCP and integration](08-6-mcp-integration.md) | P0 | 8.1–8.5 | V06–V12, V16 | 30–45 min | [Complete](08-6-mcp-integration.md#24-evidence-and-completion-record) |
| [8.7 Evaluation harness](08-7-eval-harness.md) | P1 | 8.6 | F22–F25 | 20–30 min | [Complete](08-7-eval-harness.md#24-evidence-and-completion-record) |
| [8.8 Regression and release candidate](08-8-regression.md) | P1 | 8.1–8.7 | V17, V18 | 45–75 min | [Complete](08-8-regression.md#24-evidence-and-completion-record) |
| [8.9 Deployment](08-9-deployment.md) | P0 | 8.8 | V19–V22, live V10–V12, V15 | 30–60 min | [Complete](08-9-deployment.md#24-evidence-and-completion-record) |
| [8.10 Benchmark and submission](08-10-submission.md) | P0 | 8.7, 8.9 | F26, F27, M2, M3 | 30–50 min | [Complete](08-10-submission.md#1-name-and-status) |

Effort is AI session time, about 5.5 to 9 hours in total. It excludes your reviews, approvals and dashboard work. It can't be compared with the builder hours used for phases 1 to 8 in the tracker.

**Priorities.** P0 blocks submission. P1 should be done before the release candidate. P2 can slip with your agreement. P3 is optional.

**If time runs short,** keep 8.1, 8.2, 8.3, 8.6, F22 in 8.7, a shortened 8.8, 8.9 and 8.10. Inside 8.5, F18, F21 and F28 are P2.

**Why this differs from the suggested order.** Evaluation work is split. Scorer fixes (8.7) come before the code is frozen, and the paid run (8.10) comes after deployment, because the runner calls the deployed `/mcp`. Documentation joins the final run, because the README reports its numbers.

## Decisions needed from you

| | Question | Recommended | Needed by |
|---|---|---|---|
| Q1 | "I might be allergic to nuts." What should happen? | Exclude the possible foods straight away and ask one question. The other option is to pause all ordering until answered. With the first, a wrong guess can be cleared only in the profile, as already approved. **Answered 2026-12-26: recommended option** | 8.1 |
| Q2 | May an eval account place an order by sending only the confirmation ID, as the brief describes? | Yes, for eval accounts with no warnings. The second confirmation above ₹2,000 stays. The other option keeps today's required `evaluation` field, and a hidden test that doesn't send it can't finish an order. **Answered 2026-12-26: recommended option** | 8.6 |
| Q3 | "Swap it for something less spicy" with two in the cart: both or one? | Both, as named swaps do. "Swap one" still moves one. **Answered 2026-12-26: both** | 8.4 |
| Q4 | May `add_to_cart` gain a `set_many` operation, so several dishes change in one step? | Yes. It adds an input option and changes no existing one. **Answered 2026-12-26: yes** | 8.3 |
| Q5 | Approvals: test database use, commits, push and deploy, a paid run (last one about ₹0.77) | Ask at each point | 8.1, 8.8, 8.9, 8.10 |
| Q6 | Do you have the organizer's official unlock time? | Save the message or page | 8.9 |

## Findings

**Evidence.** *Ran* means the behaviour was observed on 2026-12-26 by running the project's own code or scripts offline. *Read* means it follows from the source, and the plan starts with a failing test.

### Confirmed defects

| ID | Defect | Evidence | Plan |
|---|---|---|---|
| F01 | Reaction and intolerance statements not recognised | Ran | 8.1 |
| F02 | "No cashews" and similar ignored | Ran | 8.1 |
| F03 | Allergy lost on some provider failures | Read | 8.1 |
| F04 | Allergy lost once the daily model limit is reached | Read | 8.1 |
| F05 | A negated limit replaces the real one | Ran | 8.1 |
| F06 | A question sets a limit | Ran | 8.1 |
| F07 | All-in and "don't go over" limits not read | Ran | 8.1 |
| F08 | Page data not tied to the account | Read | 8.2 |
| F09 | Recent orders panel has no account check | Read | 8.2 |
| F10 | Address and confirmation ID in saved chats | Ran | 8.2 |
| F11 | Address in chat memory and model context | Ran | 8.2 |
| F12 | Multi-dish changes can stop halfway | Read | 8.3 |
| F13 | "Under N minutes" judged on rounded time | Ran | 8.4 |
| F14 | No-match fallback drops spice silently | Read | 8.4 |
| F15 | Two rules for swap quantity | Read | 8.4 |
| F16 | Tracking page "Order again" only opens the menu | Read | 8.3 |
| F17 | Rule changes leave old previews and menus on screen | Read | 8.5 |
| F18 | One order polled twice | Read | 8.5 |
| F19 | Orders from other clients can stay hidden | Read | 8.5 |
| F20 | Order state read from sentences | Read | 8.5 |
| F21 | Tool steps repeated, failures hidden | Read | 8.5 |
| F22 | Evaluation can lose cost with several model calls | Read | 8.7 |
| F23 | Hard-coded availability, alternatives counted like fulfilled tasks | Read | 8.7 |
| F24 | Report can't show which code it measured | Ran | 8.7 |
| F25 | Chat memory left after evaluation and replay | Read | 8.7 |
| F26 | README results don't match the saved report | Ran | 8.10 |
| F27 | Unused setting and wrong tool-call limit in documents | Read | 8.10 |
| F28 | Unused import, one lint warning | Ran | 8.5 |

### Missing mandatory pieces

| ID | Missing | Plan |
|---|---|---|
| M1 | A question for an uncertain allergy, with ordering held back meanwhile | 8.1 |
| M2 | Data model, order flow and release sections in `ARCHITECTURE.md` | 8.10 |
| M3 | Evaluation of the code being submitted | 8.10 |

No M1–M6 component, tool or endpoint from the brief is absent.

### Implemented but not proven on this code

| ID | Feature | Plan |
|---|---|---|
| V01 | Sign-up, login, logout and session expiry | 8.2 |
| V02 | Profile saving and simultaneous edits | 8.2 |
| V03 | Token issue, rotation and revocation | 8.2 |
| V04 | Separation between two users | 8.2 |
| V05 | Cart persistence and competing edits | 8.3 |
| V06 | Confirmation owner, expiry, replay and changes | 8.6 |
| V07 | Simultaneous checkout | 8.6 |
| V08 | Second confirmation above ₹2,000 | 8.6 |
| V09 | Cancellation at the 45-second boundary | 8.6 |
| V10 | Exact eval token contract | 8.6, live 8.9 |
| V11 | Eight tools, both protocols, a real external client | 8.6, live 8.9 |
| V12 | Prompt injection resistance, including side effects | 8.6, live 8.9 |
| V13 | Five conditions at once | 8.4 |
| V14 | Long chats and references | 8.4 |
| V15 | Provider fallback and outage | 8.4, live 8.9 |
| V16 | Turn lock after a timeout | 8.6 |
| V17 | Theme, small screens and keyboard | 8.8 |
| V18 | Clean install and production build on Node 24 | 8.8 |
| V19 | Production catalogue | 8.9 |
| V20 | Deployed commit and settings | 8.9 |
| V21 | GitHub eligibility: public and creation time seen, unlock time unknown | 8.9 |
| V22 | No secrets or personal data in history and reports | 8.9 |

## Audit coverage

Every item from the request and from [info.md](../info.md), which is a local, untracked file.

| Audit item | IDs | Plan |
|---|---|---|
| Allergy and intolerance detection | F01–F04 | 8.1 |
| Uncertain allergy clarification | M1 | 8.1 |
| Negated budgets, budget and time persistence | F05–F07 | 8.1 |
| Combined constraints | F13, F14, V13 | 8.4 |
| Account switching and late responses | F08, F09, V04 | 8.2 |
| Sensitive information in history | F10, F11 | 8.2 |
| Atomic multi-dish replacement, Order Again | F12, F16 | 8.3 |
| Unavailable food | F14, V14, F23 | 8.4, scoring 8.7 |
| Multi-turn references | F15, V14 | 8.4 |
| Recommendation correctness | F13, F14 | 8.4 |
| Stale previews, cart and external MCP sync | F17, F19 | 8.5 |
| Duplicate polling and requests | F18 | 8.5 |
| Authentication and sessions | V01–V03 | 8.2 |
| Skipped database suites | V01–V16 | 8.2–8.6, all in 8.6 |
| Eval token, eight tools, external client | V10, V11 | 8.6, 8.9 |
| Confirmation expiry, ownership, replay, concurrency, ₹2,000 | V06–V08 | 8.6 |
| Prompt injection | V12 | 8.6, 8.9 |
| Provider fallback | F03, V15 | 8.1, 8.4, 8.9 |
| Production database | V19 | 8.9 |
| Theme and responsive regression | V17 | 8.8 |
| Uncommitted release files | Resolved in 3c8feec and c3a8e97, proven by V18 | 8.8 |
| Clean install and build | V18 | 8.8 |
| Scoring, cost and latency reporting | F22–F24, F26 | 8.7, 8.10 |
| 40 intents and 16 extra cases | M3 | 8.10 |
| README and ARCHITECTURE.md | F26, F27, M2 | 8.10 |
| GitHub eligibility and deployment | V20–V22 | 8.9 |
| Walkthrough | Task in 8.10 | 8.10 |

**Audit points left as they are.** The size of `turn()`, two similar response parsers, repeated menu reads and generic food photos cause no known fault. Changing them now adds risk. Ordering from another city and letting a client raise a price limit are approved rules, to be listed as known limits in 8.10. `search_restaurants` returns unsafe dishes marked `allowed: false`, which the contract describes. Saved chats stay after a session expires, as approved in 7.10.

## Requirement coverage

| Brief | Proven or completed by |
|---|---|
| Eval token, tool names, `/mcp`, public repository | 8.6, 8.9 |
| M1 Accounts and profile | 8.2 |
| M2 Commerce API | 8.3, 8.6 |
| M3 MCP server | 8.6, 8.9 |
| M4 Genie | 8.4, 8.5, 8.8 |
| M5 Guardrails | 8.1, 8.6, 8.9 |
| M6 Evaluation | 8.7, 8.10 |
| Engineering: deployment, README, architecture, tests | 8.8, 8.9, 8.10 |

## Testing and verification

| Check | Where | Cost and access |
|---|---|---|
| Lint, types, offline tests, build | Exit of every subphase | None. Offline tests take about 9 seconds |
| Full suite with `VERIFY_ATLAS=1`, none skipped | Exit of every subphase | Test database. About 3 minutes |
| Delhi replay, `npm run test:conversation` | 8.1, 8.3, 8.4, 8.6, 8.7, 8.8 | Test database, no model |
| Browser journeys | 8.2, 8.5, 8.8 | Test database |
| Inspector, local | 8.5, 8.6 | Test database |
| Inspector and Mohan's 15 steps, public | 8.9 | Live site, small model cost |
| Evaluation, 56 cases | 8.10 | Paid |

To save time, run single suites while working. At exit run lint and tests side by side, then types, then build. Never run browser checks beside the Atlas suite.

## Starting and finishing a subphase

**Start**
1. Do one subphase per session, after an explicit instruction. Read [AGENTS.md](../AGENTS.md), the tracker, the plan and the end of `progressReport.txt`.
2. Check the previous subphase's evidence. Rerun its checks on the current commit. Stop if one fails.
3. Settle the decisions listed for it. Set its status to In progress here and in the tracker.
4. Check that line numbers still match. They were taken at c3a8e97.

**Finish**
1. Every checklist box is ticked with evidence, or its gap is accepted by you in writing.
2. Fill in section 24: date, commit, Node version, commands, results and checks not run.
3. Set the status to Complete here and in the tracker, with a link to the record.
4. Add a dated entry to `progressReport.txt`. Leave out secrets.
5. Stop. Commit, push or deploy only when asked.

A later failure reopens the subphase that owns it and pauses everything after it.

## Submission checklist

- [x] Allergies, diets and limits hold with no model available · 8.1
- [x] No account can see another's data, in the server or the page · 8.2
- [x] Failed cart changes leave the cart alone · 8.3
- [x] Long chats, unavailable food and combined conditions behave · 8.4
- [x] The page follows changes made by other clients · 8.5
- [x] All Atlas suites pass with none skipped · 8.6
- [x] Evaluation cost, scoring and provenance are right · 8.7
- [ ] A clean copy installs, builds and passes on Node 24 · 8.8, repeat after the six fixes
- [ ] The deployed commit is the release candidate · 8.9, repeat after the six fixes
- [ ] Inspector works publicly with both token types · 8.9
- [ ] Mohan's 15 steps pass on the public site · 8.9
- [ ] Repository public, created after unlock, no secrets · 8.9
- [ ] 40 + 16 cases run on the deployed release, failures published · 8.10
- [ ] README and ARCHITECTURE.md complete and followed once from scratch · 8.10
- [ ] Walkthrough rehearsed · 8.10

## Optional work

Not needed for submission. Start only after 8.10, and only if you ask.

- [Phase 9 voice](09-voice.md): voice in is built and its device checks are open. Voice out isn't built.
- CI for lint, types, offline tests and build.
- Expiry for eval accounts, which today stay until removed.
- Pushed order updates, suggestions from past orders, group links, weather or time suggestions. PRD §5 puts these out of scope, so each needs a scope change first.
