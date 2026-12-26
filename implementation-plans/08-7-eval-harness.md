# Phase 8.7 · Evaluation harness

[Tracker](README.md) · [Phase 8 overview](08-0-overview.md) · P1 · Covers F22–F25

Labels: **Fix** confirmed defect · **Build** missing functionality · **Verify** exists, unproven here · **Regress** exists, protect it · **Docs** documentation or configuration · **External** needs access or approval · **Optional**.

## 1. Name and status

Evaluation accuracy, offline part. **Pending.** Nothing here is implemented. The paid run is in [8.10](08-10-submission.md).

## 2. Objective

Make the evaluation script report honest cost, scoring and provenance **before** the release candidate is frozen, so the final run measures the code that is submitted.

This part is split from benchmarking because the scorer is part of the release, while the paid run must follow deployment.

## 3. Current behaviour

- `npm run eval` runs 40 intents and 16 extra cases, eight at a time. Genie runs locally and sends tool calls to the deployed `/mcp`. Results are judged from the database.
- `scripts/scoring.ts` checks lines against the dataset. `scripts/eval.ts` scripts follow-ups, collects traces and writes `docs/eval-results.json` only after a complete run.
- Groq is turned off, so one model is measured.
- `tests/eval.test.ts` checks that the saved report adds up and that expectations match `intents.json`.

## 4. Confirmed problems and evidence

| ID | Problem | Evidence |
|---|---|---|
| F22 | A case with more than one model call can lose cost | `usage = m` at `scripts/eval.ts:216` overwrites earlier calls. How much was lost in saved runs is unknown |
| F23 | Availability is a fixed list and weakens a check | `[5, 6, 15, 20, 29, 34]` at lines 356 and 440. The list matches the PRD's known gaps, but it isn't derived from data. Those cases use the "alternative" branch, so intent 20 passed with Pani Puri for a dessert request. That is a safe alternative, reported the same as a fulfilled task |
| F24 | The report can't show what was measured | `workingTree: true` is a constant (516). `sourceHash` covers five files and leaves out `llm.ts`, `statements.ts`, `policy.ts`, `checkout.ts`, `mcp.ts` and more. The deployed revision isn't recorded. Recomputed at c3a8e97, the saved hash doesn't match |
| F25 | Cleanup leaves chat memory behind | Lines 417–419 remove accounts, carts, previews, orders and Genie state, not `genieTurns`. `scripts/replay-conversation.ts:116` has the same gap. Rows expire after seven days |

**Checked, still true.** Both saved reports hold all 40 original IDs with unchanged expectations. Recalculated today: 36/40 and 16/16, zero recorded violations, original cases averaging 3.575 calls, 4.437 s and ₹0.018759.

**Known narrowness, to state rather than hide.** The runner uses signed-in accounts, not eval tokens. It bypasses the browser. One question mark counts as one question, whether or not it is relevant. For intent 6, exposure to injected text is inferred from R007 appearing in results.

## 5. Challenge requirements

M6: "a script that runs at least 25 of the sample intents end to end and reports task success, constraint violations, average tool calls, latency and cost." Rubric: "Reproducible script, honest numbers" (10 points). PRD R7: all 40, judged from cart and order state, expectations not edited.

## 6. Expected behaviour

- A case's cost is the sum of all its model calls. If any call has unknown usage, the case says so.
- Availability comes from the dataset. The report separates "did what was asked", "safely offered an alternative" and "failed".
- The original pass or fail score stays comparable with earlier reports.
- The report names both revisions, whether the tree was clean, and a hash of all server and script sources.
- Cleanup removes everything the run created.

## 7. Root cause

The runner was written for one call per turn, one known dataset gap list and quick local use.

## 8. Files and functions

- `scripts/eval.ts`: `run` (59), usage (85, 216, 473), follow-ups and `unavailable` (333–385, 440), cleanup (413–420), `aggregate` (482), `metadata` (513–538)
- `scripts/scoring.ts`, `scripts/replay-conversation.ts:116`, `server/llm.ts` meter events (read only)
- `tests/eval.test.ts`. `docs/evaluations.md` method notes

## 9. Implementation strategy

1. **Cost.** Check in `server/llm.ts` whether each meter event is a call total or an update, then sum per call. Keep the saved fields valid for `tests/eval.test.ts:86`, and add a call count.
2. **Availability.** Compute it with the dataset and `inspectLines`: does an open restaurant in the city have the requested food within the constraints? Assert that the result equals the PRD's six intents, so a change is noticed.
3. **Outcome label.** Add `outcome: "fulfilled" | "alternative" | "question" | "unmet"`. Leave `success` as it is.
4. **Provenance.** Read the dirty state from Git. Hash every file in `server/` and `scripts/` in a fixed order. Take the deployed revision from a required input, and refuse to run when the tree is dirty unless a flag marks the run as a trial.
5. **Cleanup.** Delete `genieTurns` for the owner in both scripts.
6. **Dry run.** Add `--dry-run`: load data, derive availability, print the plan and maximum cost, then stop before any database, network or model use.

Never edit `docs/eval-results.json` or `intents.json` by hand.

## 10. Dependencies and prerequisites

[8.6](08-6-mcp-integration.md) complete, so response shapes are settled. No paid access.

## 11. Checklist

- [ ] **Verify** · Entry conditions in section 19
- [ ] **Fix** · F22 cost summed over all calls
- [ ] **Fix** · F23 derived availability and separate outcome label
- [ ] **Fix** · F24 clean state, full source hash and deployed revision
- [ ] **Fix** · F25 chat memory removed after evaluation and replay
- [ ] **Build** · `--dry-run` with no side effects
- [ ] **Regress** · Saved reports still pass their checks, unchanged
- [ ] **Docs** · Method and known narrowness in `docs/evaluations.md`

## 12. Edge cases and failures

- Two calls, one with unknown usage. A fallback call. No model call, which costs ₹0.
- An alternative of another food type for a dessert request.
- A refusal with no alternative when nothing safe exists (intent 34).
- An unrelated question containing one question mark.
- An interrupted run keeps the last complete report and writes only the partial file.
- Source or dataset changed during a run.

## 13. Unit tests

In `tests/eval.test.ts`, with invented traces: two-call cost, unknown usage, dessert answered with a non-dessert, a clean and a dirty tree, and hash order. Derived availability equals 5, 6, 15, 20, 29 and 34.

## 14. Integration tests

The Delhi replay leaves no `genieTurns` rows for its account. The dry run opens no connection.

## 15. Regression tests

`tests/eval.test.ts` against both saved reports without editing them. The full suite.

## 16. Manual verification

Run the dry run. Read the plan, the maximum cost and the six unavailable intents. Confirm that `git status` shows no change to the reports.

## 17. Commands

```powershell
$env:Path = "$PWD\.local\runtime\node_modules\node\bin;$env:Path"
node --import tsx --conditions=react-server --test tests/eval.test.ts
npm run eval -- --dry-run   # new in this phase. Before it exists this command starts a PAID run
git status --short docs
# Exit
npm run lint
$env:VERIFY_ATLAS = "1"; npm test
npm run typecheck; if ($?) { npm run build }
npm run test:conversation
```

## 18. Acceptance criteria

- F22–F25 each have a test that failed before the fix.
- Both saved reports are unchanged and still pass.
- The dry run costs nothing and changes nothing.

## 19. Entry and exit

**Entry.** 8.6 is Complete with evidence. Rerun its checks. Stop on failure.

**Exit.** Section 18 met, section 24 filled, tracker updated.

## 20. Risks and rollback

- A stricter scorer could look like a worse agent. Keep `success` comparable and explain the new label.
- Running `npm run eval -- --dry-run` before the flag exists would spend money. Write and test the flag first.
- Revert the commit to roll back.

## 21. Complexity and effort

Low to medium. About 20 to 30 minutes of session work.

## 22. External services, credentials, costs, approvals

Atlas test database for the replay. No paid calls.

## 23. Excluded

The paid run, changed expectations, a judge model, scoring for hidden tests, new benchmark cases beyond the 16.

## 24. Evidence and completion record

- Entry: _pending_
- Tests added and results: _pending_
- Dry run output: _pending_
- Checks not run, and why: _pending_
- Completion (date, revision, reviewer): _pending_

## 25. Next

[8.8 Regression and release candidate](08-8-regression.md)
