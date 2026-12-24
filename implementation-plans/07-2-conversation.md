# Phase 7.2 · Genie conversation follow-ups

[Tracker](README.md) · R5–R6

## Entry checks

- [x] Verify [Phase 7.1 exit evidence](07-1-accuracy.md#completion-record) and the recorded accuracy and safety results.
- [x] Rerun Atlas-backed checks and the unchanged evaluation on 39bfa2e.

2026-12-25 IST · Windows Node 24.24.0, 39bfa2e. VERIFY_ATLAS=1 npm run check passed lint, types, 24 tests and build. npm run eval against deployed MCP passed 36/40 original and 16/16 supplemental cases, no violations, estimated ₹0.379576.

## Scope

Address the reported Delhi conversation. Keep a single suggestion tied to its cart, recognise natural requests to add it and show a fresh preview, and offer relevant permitted alternatives. Keep cart edits distinct from checkout approval. Preserve the eight tools, evaluation expectations and source dataset.

## Exit checks

- [x] Replay the reported messages, including misspellings. Verify the suggested ID, cart total, preview and absence of premature orders.
- [x] Test ambiguous, stale, interrupted and repeated replies. Verify consent and refusal behavior.
- [x] Run the unchanged evaluation and Atlas-backed project checks. Record results, limits and next steps.

## Completion record

2026-12-25 IST · Windows Node 24.24.0, 39bfa2e plus working changes. Local Next.js and Atlas. No site deployment.

- Headless Edge and `npm run test:conversation` verified a temporary Delhi account. The API replay disables model access. Chocolate led to a ₹100 brownie. Biryani led to ₹184 egg fried rice. The explicit follow-up added that exact dish. The misspelled preview request returned a real preview. Genie explained the different restaurant for D1104 and preserved the rice. After explicit removal, two separate accepted suggestions updated the visible total to ₹170 and ₹340. No order was placed. Fixtures removed.
- Suggestions expire after ten minutes, apply only to the next reply and require the displayed offer and current cart revision in the browser. Repeated, declined and stale replies left the cart unchanged. Checkout still requires its own confirmation.
- `npm run eval` passed 36/40 and 16/16 against deployed MCP with zero violations, estimated ₹0.328127. [Results](../docs/evaluations.md) retain the same four unavailable targets. `VERIFY_ATLAS=1 npm run check` passed lint, types, 27/27 tests and build. No open blockers.

Next phase · [8. Release and handoff](08-release.md)
