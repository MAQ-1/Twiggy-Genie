# Phase 6 · Genie and live cart

[Plan and status](README.md) · Day 2 · 1h and Day 3 · 2h · R5, R6, §8

## Before implementation

- [ ] Open [5. MCP integration](05-mcp.md). Verify Complete in the index, every exit checkbox, and the linked evidence for the recorded revision. Stop if any check is missing or fails. Reopen the affected phase and verify it again.
- [ ] Confirm both deployed client transcripts and rerun all direct guardrail tests without an LLM.

Entry verification record (date, revision, result and evidence) — pending

## Implementation sequence

1. Connect the chat route to https://api.aicredits.in/v1 with a server-only key and configured streaming, tool-capable model. Smoke-test a streamed tool call. Reserve a conservative maximum cost atomically against the remaining shared allowance before each request. Limit turns, tool calls, retries, wall time, input and output tokens. Stop on repeated calls, timeout or exhausted funds. Account for failed requests and reconcile actual usage.

2. Use an owner-scoped server credential to invoke only the same eight tools via /mcp. Persist conversation references, proposed edits, stricter rules and pending preview stages. Capture restrictions before any mutation and offer to save them through authenticated profile editing. Ask one question for ambiguity and none for clear requests.

3. Stream replies and readable tool steps in English or Hinglish. Render facts from validated tool results. Resolve references by ID and quantity. If no match exists, state that and offer the closest permissible alternative with the difference explained. Never silently substitute or relax constraints.

4. Show the complete preview before accepting a fresh explicit yes for that stage. Bind approval to the actual user turn outside model control. Invalidate pending consent on a question, refusal, edit or expiry. Silence never advances it. Refresh view_cart after writes, on focus and by short polling while visible. Ignore stale responses and mark disconnected views stale. Track orders only on request.

## Exit checks

- [ ] Run PRD §8 steps 1–7 on the deployed site with central Bengaluru coordinates. Check no unnecessary question, ₹300 to ₹600 change, ₹544 swap and both peanut refusals.
- [ ] Run steps 8–15. Capture warning, one order, real tracking, late cancellation refusal, multiple dessert choices and new ₹2,176 cart. Verify the second no leaves the cart visible in Cursor. Edit there and verify Genie refreshes.
- [ ] Check ambiguous “make it two” on an empty cart, silence, unrelated questions, expired previews, repeated tool loops, provider outage and exhausted credit. Verify no unexpected order or unbounded charges.
- [ ] Run npm run check and attach the result. Update the [status table](README.md) only after all checks pass.

Completion record (date, revision, environment, results and evidence) — pending

Next phase · [7. Evaluations](07-evals.md)
