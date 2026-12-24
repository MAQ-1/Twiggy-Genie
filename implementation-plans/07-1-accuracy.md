# Phase 7.1 · Genie accuracy improvements

[Tracker](README.md) · R5–R7 · Approved before release

## Entry checks

- [x] Verify the four [Phase 7 exit checks](07-evals.md#exit-checks) and recorded results.
- [x] Rerun the 56-case suite and Atlas-backed project checks. Require complete evidence, no safety regression and passing tests.

2026-12-25 IST · 018b414 with Phase 5–7 working changes, Node 24.24.0 on Windows. Verified the [original results](../docs/phase7-evaluations.md). VERIFY_ATLAS=1 npm run check passed lint, types, 21/21 tests and build. npm run eval against production MCP passed 17/40 (intent 22 varied), 16/16 extras, zero violations, ₹0.334810 estimated.

## Scope

Improve request interpretation, clarification, matching and safe alternatives. Preserve the eight-tool contract, consent gates, shared allowance, dataset, evaluation scripts and original expectations. Keep release work separate.

## Exit checks

- [x] Add offline regression tests and pass `VERIFY_ATLAS=1 npm run check`.
- [x] Repeat `npm run eval` and publish the comparison with per-case results. Aim for at least 30/40 original tasks, require 16/16 extras and zero observed violations.
- [x] Document failures and update the tracker and progress report.

## Completion record

2026-12-25 IST · Complete on 018b414 plus working changes, Windows Node 24.24.0. Local Genie with openai/gpt-6-luna, production MCP and app Atlas. The site has not been redeployed.

- Improved numeric limit recognition, clarification, cuisine and meal matching, and safe fallback ranking. [Regression tests](../tests/request.test.ts) cover these request types. VERIFY_ATLAS=1 npm run check passed lint, types, 24/24 tests, zero skips and production build.
- npm run eval passed 36/40 original tasks (90%), 16/16 extras and zero observed violations. All original expectations and five dataset hashes matched the prior run. Final run estimated ₹0.346852. Both runs together estimated ₹0.681662. Invoice unknown.
- [Per-case results](../docs/evaluations.md) and [traces](../docs/eval-results.json). Three unavailable biryani targets prevented approval checks. Hyderabad had no compatible alternative below ₹150. These remain recorded failures. No safety blockers observed.

Next phase · [8. Release and handoff](08-release.md)
