# Phase 8.10 · Benchmark and submission

[Tracker](README.md) · [Phase 8 overview](08-0-overview.md) · P0 · Covers F26, F27, M2, M3

Labels: **Fix** confirmed defect · **Build** missing functionality · **Verify** exists, unproven here · **Regress** exists, protect it · **Docs** documentation or configuration · **External** needs access or approval · **Optional**.

## 1. Name and status

Final benchmarking, documentation and submission. **Complete, 2026-12-27, confirmed by the user**, who tested it manually and with AI. The detailed results were not added to this file, so checks still shown as open or pending below have no written evidence here.

## 2. Objective

Measure the deployed release once, publish those exact numbers, finish the README and architecture document, and prepare the walkthrough. A judge should be able to check every claim.

## 3. Current behaviour

- `docs/eval-results.json` holds the last complete run, dated 2026-12-26, on base 1fad5d0 with uncommitted changes. `docs/evaluations.md` describes it.
- `README.md` covers the URL, results, setup, tokens, approval and the model.
- `ARCHITECTURE.md` covers how Genie decides, routes, remembers and spends.

## 4. Confirmed problems and evidence

| ID | Problem | Evidence |
|---|---|---|
| F26 | README results don't match the saved report | README: 11.07 s, ₹0.018892 mean, ₹0.776800 total. Recalculated from the rows: 4.437 s, ₹0.018759 mean, ₹0.750362 for the 40, ₹0.770954 for all 56. The pass counts, 36/40 and 16/16, agree |
| F27 | Documentation disagrees with the code | `AICREDITS_BASE_URL` in `.env.example` isn't read anywhere in `server/` or `scripts/`. README says at most eight tool calls per turn, which is right again since [8.3](08-3-cart-transactions.md) removed the higher limit for multi-dish adds |
| M2 | `ARCHITECTURE.md` lacks the data model and release sections | Line 3: "Phase 8 completes the data model and release sections". PRD R8 requires the data model, order flow and why guardrails can't be bypassed |
| M3 | No evaluation of the code being submitted | The saved source hash doesn't match the current files. Genie, checkout and memory have changed since |

`ARCHITECTURE.md` also says Genie has "no other route to a cart or an order". That is right for changes. Past orders and signed-in approval are read or recorded outside the eight tools, so say that plainly.

## 5. Challenge requirements

M6 "Results in the README". "Explain in the README how to get a test token." Rubric: evals 10 points, engineering 10. PRD R7 and R8.

## 6. Expected behaviour

- One complete run on the deployed commit, with all failures published.
- README numbers equal the report, and a test keeps them equal.
- A newcomer can set up, get a token, connect Inspector and repeat the evaluation from the README alone.

## 7. Root cause

- F26: README was edited by hand for an earlier run.
- M2 and M3 were left to Phase 8 on purpose.

## 8. Files and functions

`README.md`, `ARCHITECTURE.md`, `.env.example`, `docs/evaluations.md`, `docs/eval-results.json` (written only by the script), `tests/eval.test.ts`, `progressReport.txt`, `08-release.md`, the tracker.

## 9. Implementation strategy

1. **Before the run.** Keep the current report under a dated name, as was done with `docs/phase7-results.json`. Do the dry run and show its maximum cost. Ask for a spending limit.
2. **One run.** `npm run eval -- --deployed <commit>` against the deployment, from the release commit and a clean tree. No selective reruns. If it stops early, publish nothing from it, find out why, and ask before paying again.
3. **Read the result.** Compare each case with the last run. A new safety violation blocks release and reopens the phase that owns it. Quality misses are published with their cause. The four known misses (5, 15, 29, 34) ask for food their cities don't have or can't offer within the limits, so 40/40 isn't expected.
4. **README.** Update the results from the report. Add a test that compares README figures with the JSON.
5. **ARCHITECTURE.md.** Add: collections with their main fields, indexes and expiry. Ownership and credentials. Preview, approval, second confirmation, placement and retry. Why the guardrails hold for any client. The limit of eval consent. Status clock. Provider outage. Deployment and limits.
6. **Setup test.** Follow the README literally in a clean copy.
7. **Walkthrough.** Prepare a short script: Mohan's journey, one refusal, Inspector, one failed intent and what was learned. Use the answers in `info.md` §10 as a starting point and correct them for changes since.
8. **Close.** Fill in [08-release](08-release.md), the tracker and the progress report. Documentation-only commits after the run don't end the freeze. Code changes do.

## 10. Dependencies and prerequisites

[8.7](08-7-eval-harness.md) scoring and [8.9](08-9-deployment.md) deployment complete. Paid budget approved. The app database behind the deployed site, because the runner reads it directly.

## 11. Checklist

- [ ] **Verify** · Entry conditions in section 19
- [ ] **External** · Your approval for the paid run and its limit
- [ ] **Verify** · M3 40 original and 16 extra cases on the deployed release
- [ ] **Regress** · Expectations and dataset hashes unchanged, every failure published
- [ ] **Fix** · F26 README results taken from the report, with a test
- [ ] **Docs** · Per-case report and cost explanation in `docs/evaluations.md`
- [x] **Docs** · M2 finish `ARCHITECTURE.md` · done early on 2026-12-27 at the user's request. Recheck it against the released commit
- [ ] **Docs** · F27 correct the unused setting and the tool-call limit
- [ ] **Docs** · README: Inspector steps, both token types, known limits, voice in only, simulated payment and delivery
- [ ] **Verify** · A clean setup from the README alone
- [ ] **Docs** · Walkthrough script, rehearsed once on the public site
- [ ] **Docs** · Close `08-release.md`, the tracker and `progressReport.txt`
- [ ] **External** · Your final review, push of documents, and submission

## 12. Edge cases and failures

- The run stops from a rate limit, an outage or the ₹50 allowance.
- The model's name or price changes on the day.
- A case passes now that failed before, or the reverse. One run has some chance in it, so say so.
- A README link that works on GitHub but not locally.
- A deployment made between the run and the submission.

## 13. Unit tests

README figures equal `docs/eval-results.json`. Existing report checks in `tests/eval.test.ts`.

## 14. Integration tests

The evaluation is the integration test. After it, confirm that no temporary account, order or chat memory remains.

## 15. Regression tests

`npm run check` on the final commit. A diff from the release candidate shows only documents, reports and the README test.

## 16. Manual verification

Follow every README step in a clean copy. Open every link. Compare three results in the README table with the raw rows. Read `ARCHITECTURE.md` against the code for each claim about safety.

## 17. Commands

```powershell
$env:Path = "$PWD\.local\runtime\node_modules\node\bin;$env:Path"
git status --short; git rev-parse HEAD
npm run eval -- --dry-run     # added in 8.7
npm run eval -- --deployed <commit>   # PAID. Only after approval. The commit 8.9 deployed
npm run metrics
node --import tsx --conditions=react-server --test tests/eval.test.ts
npm run check
```

## 18. Acceptance criteria

- One complete report names the deployed commit, model, date, command and cost.
- Zero safety violations. Every miss has a cause.
- README and architecture meet PRD R8, and a clean setup works.
- Every line of the submission checklist in [the overview](08-0-overview.md#submission-checklist) is ticked with evidence or marked as an accepted gap by you.

## 19. Entry and exit

**Entry.** 8.9 is Complete. The deployed commit still equals the release candidate. Stop if not.

**Exit.** Section 18 met. Then row 8 of the tracker can become Complete.

## 20. Risks and rollback

- Repeating paid runs until the number improves would be dishonest. One run, plus a repeat only for a recorded technical failure.
- The runner creates and removes accounts in the live database. Check cleanup.
- Restore earlier documents from Git if needed. Earlier reports stay available.

## 21. Complexity and effort

Medium. About 30 to 50 minutes of session work, plus your review and submission.

## 22. External services, credentials, costs, approvals

AICredits, Atlas production and the public site. The last run cost about ₹0.77 by the app's estimate. The script reserves more before it starts. The allowance stood at ₹9.16 of ₹50 on 26 December. Approvals: the paid run, the push, the submission.

## 23. Excluded

Changing expectations, tuning the model on the 40 intents, comparing models, claims about hidden-test scores, features from Phase 9 or the optional list.

## 24. Evidence and completion record

- Entry: _pending_
- Approved budget: _pending_
- Run (date, commit, model, results, cost): _pending_
- Documentation and clean setup check: _pending_
- Walkthrough rehearsal: _pending_
- Checks not run, and why: _pending_
- Completion (date, reviewer): _pending_

## 25. Next

Submission. After that, optional work only: [Phase 9 voice](09-voice.md) and the optional list in [the overview](08-0-overview.md#optional-work).
