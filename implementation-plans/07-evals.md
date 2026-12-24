# Phase 7 · Evaluations

[Plan and status](README.md) · Day 3 · 3h · R7, §§7–8

## Before implementation

- [ ] Open [6. Genie and live cart](06-genie.md). Verify Complete in the index, every exit checkbox, and the linked evidence for the recorded revision. Stop if any check is missing or fails. Reopen the affected phase and verify it again.
- [ ] Replay the deployed Mohan journey and verify budget enforcement and persistent state before spending on the suite.

Entry verification record (date, revision, result and evidence) — pending

## Implementation sequence

1. Implement npm run eval against the real configured agent and deployed tools with isolated accounts per intent. Read all 40 unchanged profiles, texts and expect objects. Use deterministic follow-up scripts for clarification and approval only after valid previews. Preserve the initial response for scoring. Keep supplemental cases separate.

2. Record redacted tool events, question counts, approval timing, latency, token usage and billing. Use a privileged test runner outside the model to inspect cart and order snapshots after each mutation, including before cart clearing. Compare IDs, allergens, diet, totals, ETA, owner and approval history against raw data and constraints. Require task progress as well as safety.

3. Report each original expectation separately. Intents 10/17/24/31/38 lack soy-free veg Chinese options. For 5/6/15/20/29/34 report unavailable targets, offered alternatives and any unmet expectations. Never silently pass an unexercised assertion. Test the high-value branch separately with eight D2118.

4. Add direct and agent cases for each injection family, expiry, replay, closure, attempted override and double approval. Preflight funds for the full run. Save model, date, revision, command, configuration, rates and dataset hashes with machine-readable results. Keep failures and cause notes.

## Exit checks

- [ ] One command produces 40 distinct baseline rows plus named extras. Confirm the dataset hashes are unchanged. Missing runs or budget aborts are incomplete.
- [ ] Publish success count/rate, violation counts, mean tool calls, latency and ₹ cost per intent and overall, including denominators and total spend. Label estimates and unknown billing explicitly. Check aggregates against raw traces.
- [ ] Verify a deliberately failing scorer fixture detects a forbidden cart despite safe-sounding text. Resolve safety defects and rerun affected checks before release. Publish remaining task failures honestly.
- [ ] Run npm run check and attach the result. Update the [status table](README.md) only after all checks pass.

Completion record (date, revision, environment, results and evidence) — pending

Next phase · [8. Release and handoff](08-release.md)
