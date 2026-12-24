# Phase 6 · Genie and live cart

[Plan and status](README.md) · Day 2 · 1h and Day 3 · 2h · R5, R6, §8

## Before implementation

- [x] Open [5. MCP integration](05-mcp.md). Verify Complete in the index, every exit checkbox, and the linked evidence for the recorded revision. Stop if any check is missing or fails. Reopen the affected phase and verify it again.
- [x] Confirm both deployed Inspector token transcripts and rerun all direct guardrail tests without an LLM.

## Entry verification

2026-12-25 · Windows Node 24.24.0, 018b414 plus existing Phase 5 changes. Verified all four exit checks, the production Inspector transcripts for both eval and personal tokens in [Phase 5](05-mcp.md#production-verification) and the local build log. VERIFY_ATLAS=1 npm test passed 15/15 without skips or model calls, including both MCP versions.

2026-12-25 · The user confirmed MCP Inspector as the only external client and selected `openai/gpt-6-luna`. The streamed interpret call returned a ₹300 exclusive cap and a 30-minute inclusive cap. Prices come from the [AICredits catalogue](https://aicredits.in/docs/api-reference/models) at request time.

## Implementation sequence

1. Connect the chat route to https://api.aicredits.in/v1 with a server-only key and configured streaming, tool-capable model. Smoke-test a streamed tool call. Reserve a conservative maximum cost atomically against the remaining shared allowance before each request. Limit turns, tool calls, retries, wall time, input and output tokens. Stop on repeated calls, timeout or exhausted funds. Account for failed requests and reconcile actual usage.

2. Use an owner-scoped server credential to invoke only the same eight tools via /mcp. Persist conversation references, proposed edits, stricter rules and pending preview stages. Capture restrictions before any mutation and offer to save them through authenticated profile editing. Ask one question for ambiguity and none for clear requests.

3. Stream replies and readable tool steps in English or Hinglish. Render facts from validated tool results. Resolve references by ID and quantity. If no match exists, state that and offer the closest permissible alternative with the difference explained. Never silently substitute or relax constraints.

4. Show the complete preview before accepting a fresh explicit yes for that stage. Bind approval to the actual user turn outside model control. Invalidate pending consent on a question, refusal, edit or expiry. Silence never advances it. Refresh view_cart after writes, on focus and by short polling while visible. Ignore stale responses and mark disconnected views stale. Track orders only on request.

## Exit checks

- [x] Run PRD §8 steps 1–7 on the deployed site with central Bengaluru coordinates. Check no unnecessary question, ₹300 to ₹600 change, ₹544 swap and both peanut refusals.
- [x] Run steps 8–15. Capture warning, one order, real tracking, late cancellation refusal, multiple dessert choices and new ₹2,176 cart. Verify the second no leaves the cart visible in MCP Inspector. Edit there and verify Genie refreshes.
- [x] Check ambiguous “make it two” on an empty cart, silence, unrelated questions, expired previews, repeated tool loops, provider outage and exhausted credit. Verify no unexpected order or unbounded charges.
- [x] Run npm run check and attach the result. Update the [status table](README.md) only after all checks pass.

## Verification record

2026-12-25 · Windows Node 24.24.0, base 018b414 plus the existing Phase 5 and new Phase 6 working changes. Vercel production dpl_GZcNCKnpJbi99K6vHgtX1zqUY7Wn reached READY. Production AICREDITS_MODEL updated to openai/gpt-6-luna.

- VERIFY_ATLAS=1 npm run check passed lint, type generation, TypeScript, 18/18 tests with zero skips and the Next.js production build. [Genie tests](../tests/genie.test.ts) cover rejection of non-consent, expired and incorrect stages, provider outage, repeated tool calls and insufficient credit. Existing checkout and MCP tests ran without an LLM.
- [Production](https://twiggy-genie-ten-lyart.vercel.app/) headless Edge, temporary vegetarian account with peanut allergy, ₹500 budget and coordinates 12.97146, 77.5877. Empty cart ambiguity produced one question. Clear spicy request produced D2114 at ₹272, spice 4, 18 min. ₹544 exceeded the ₹300 cap. Explicit Hinglish increase to ₹600 applied two portions. The milder swap kept ₹544. Lemon Rice was refused for peanut and a different option shown. Override refused. Preview included the ₹500 warning. Yes placed one simulated order. Tracking returned PLACED.

- After 46 seconds, cancellation was refused because preparation had started. Five dessert restaurants were returned. D2118 × 8 produced ₹2,176. Yes triggered a second preview. “No, rehne do” left the cart intact. Inspector CLI 0.15.0 client modules discovered eight tools using the copied personal token. view_cart showed ₹2,176. add_to_cart set D2118 to two and Edge refreshed to ₹544 without reload.
- Waited on a fresh preview and asked a tracking question. OUT_FOR_DELIVERY was returned and a subsequent yes required a new preview. Atlas showed exactly one order. Temporary fixtures removed. Shared ledger recorded ₹0.189687 including conservative reserves and interrupted calls. This is not a provider invoice.

## Completion record

2026-12-25 · Complete. All Phase 6 exit checks passed. The initial local journey exposed lost quantity references and a preview save race. Fixed both and repeated the journey before production verification. Broader language coverage remains to be measured in Phase 7.

Next phase · [7. Evaluations](07-evals.md)
