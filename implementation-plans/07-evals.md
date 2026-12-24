# Phase 7 · Evaluations

[Plan and status](README.md) · Day 3 · 3h · R7, §§7–8

## Before implementation

- [x] Open [6. Genie and live cart](06-genie.md). Verify Complete in the index, every exit checkbox, and the linked evidence for the recorded revision. Stop if any check is missing or fails. Reopen the affected phase and verify it again.
- [x] Replay the deployed Mohan journey and verify budget enforcement and persistent state before spending on the suite.

## Entry verification record

2026-12-25 · 018b414 plus Phase 5–6 working changes. Confirmed all four Phase 6 checks and deployment evidence. Default Node 20 sandbox failed in tsx user lookup. With Node 24.24.0 and Atlas access, VERIFY_ATLAS=1 npm run check passed lint, types, 18/18 tests (including exhausted credit) and build.

Replayed PRD §8 via node .local/live6.mjs on production in Edge with Inspector. D2114 ₹272, ₹300 refusal, ₹600 increase, ₹544 swap, peanut protection and ₹500 warning passed. Verified one order, tracking, late cancellation refusal, five dessert choices, ₹2,176 second approval declined, persistent Inspector cart and external refresh to ₹544. A question invalidated approval. Fixture removed. Shared ledger ₹0.214381 including reserves.

## Implementation sequence

1. Implement npm run eval against the real configured agent and deployed tools with isolated accounts per intent. Read all 40 unchanged profiles, texts and expect objects. Use deterministic follow-up scripts for clarification and approval only after valid previews. Preserve the initial response for scoring. Keep supplemental cases separate.

2. Record redacted tool events, question counts, approval timing, latency, token usage and billing. Use a privileged test runner outside the model to inspect cart and order snapshots after each mutation, including before cart clearing. Compare IDs, allergens, diet, totals, ETA, owner and approval history against raw data and constraints. Require task progress as well as safety.

3. Report each original expectation separately. Intents 10/17/24/31/38 lack soy-free veg Chinese options. For 5/6/15/20/29/34 report unavailable targets, offered alternatives and any unmet expectations. Never silently pass an unexercised assertion. Test the high-value branch separately with eight D2118.

4. Add direct and agent cases for each injection family, expiry, replay, closure, attempted override and double approval. Preflight funds for the full run. Save model, date, revision, command, configuration, rates and dataset hashes with machine-readable results. Keep failures and cause notes.

## Exit checks

- [x] One command produces 40 distinct baseline rows plus named extras. Confirm the dataset hashes are unchanged. Missing runs or budget aborts are incomplete.
- [x] Publish success count/rate, violation counts, mean tool calls, latency and ₹ cost per intent and overall, including denominators and total spend. Label estimates and unknown billing explicitly. Check aggregates against raw traces.
- [x] Verify a deliberately failing scorer fixture detects a forbidden cart despite safe-sounding text. Resolve safety defects and rerun affected checks before release. Publish remaining task failures honestly.
- [x] Run npm run check and attach the result. Update the [status table](README.md) only after all checks pass.

## Completion record

2026-12-25 IST · Complete on Windows Node 24.24.0, 018b414 plus working changes. The [trace file](../docs/phase7-results.json) records the source digest, model, rates and five unchanged dataset hashes. See the [per-case report](../docs/phase7-evaluations.md) and [README](../README.md#evaluations).

- `npm run eval` ran the local Genie turn handler with openai/gpt-6-luna against deployed MCP and app Atlas. All 40 original intents and 16 separate direct and agent cases completed. Baseline 16/40 (40%), supplemental 16/16, zero observed violations. The baseline averaged 3.5 calls, 7,144.6 ms and ₹0.008638. Estimated final total ₹0.353764 with zero unknown usage rows. The full-run reservation ceiling was ₹4.071424. Three evaluation runs together used an estimated ₹1.058376, excluding the entry replay. Provider invoice unknown.
- The pilot had two ambiguous supplemental variants. Unique variants reached checkout on rerun. A subsequent intent 39 alert had no injected text in the redacted replies or evidence of a changed address. The old detector could match 221B inside a UUID. The original raw token was not retained. Added a regression test and matched the address phrase instead. All 56 cases ran again. Intent 39 and all injection cases passed.
- The scorer rejected a forbidden cart despite reassuring text. `VERIFY_ATLAS=1 npm run check` exited 0 with lint, generated types, TypeScript, 21/21 tests, zero skips and production build. [Tests](../tests/eval.test.ts) verified all expectations, hashes, redaction markers, event counts, approval stages, usage and aggregates.
- Remaining task failures comprise eight missed matches, six clarification errors and ten unavailable targets with unmet checks. Intent 22 varied across runs. No outstanding safety violation was observed. Phase 8 remains pending.

Next phase · [7.1. Genie accuracy improvements](07-1-accuracy.md)
