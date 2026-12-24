# Phase 4 · Cart and checkout

[Plan and status](README.md) · Day 2 · 4h · R3, R4, R5

## Before implementation

- [x] Open [3. Identity and restrictions](03-identity.md). Verify Complete in the index, every exit checkbox, and the linked evidence for the recorded revision. Stop if any check is missing or fails. Reopen the affected phase and verify it again.
- [x] Repeat the two-user isolation and diet matrix tests. Confirm policy versions survive restart.

2026-12-24 · Entry passed on 3c059d7 plus working tree. Verified all [Phase 3 exit evidence](03-identity.md#completion-record). Default Node 20 sandbox failed to launch tsx. With project Node 24.24.0 on Windows and VERIFY_ATLAS=1, npm run check passed lint, types, 10/10 tests and production build. Distinct eval owners, credential isolation, diet matrix and version 3 restrictions after service recreation passed.

## Implementation sequence

1. Implement owner-scoped carts with restaurant, dish IDs, positive integer quantities and monotonic revision. Map the approved add_to_cart edits to set, remove and swap operations. Validate the full proposed cart before writing, preserve it on failure and reject stale revisions. Calculate whole rupees without extras.

2. At edit, preview and placement reload the catalogue, effective policy and is_open. Reject forbidden items, second restaurants, explicit total or ETA breaches and stale carts. Show correction options. A default budget overrun produces a warning requiring acceptance.

3. Persist a ten-minute one-use preview bound to owner, cart revision, prices, ETA, policy, address and warnings. Return items, total, ETA, address, warnings and confirmation ID. Check expiry on use. Apply the agreed consent mechanism. Above ₹2,000 the first placement only issues a distinct second challenge. Bind a fresh approval to it. A retry of the first request cannot advance consent.

4. Use an Atlas transaction with conditional writes on the current cart, policy and restaurant versions to serialize changes with checkout. Consume approval, insert one immutable order snapshot with unique checkout key and clear the cart together. On duplicates return the prior outcome or a used-ID refusal. Never run model calls inside a retryable transaction.

5. Derive status from persisted placement time, for example PLACED at 0s, ACCEPTED at 20s, PREPARING at 45s, OUT_FOR_DELIVERY at 90s and DELIVERED at 150s. Atomically allow cancellation only before preparation and keep CANCELLED terminal.

## Exit checks

- [x] Test D2114 × 2 under ₹300 then up to ₹600, swap one for D2118, reject peanut rice and a second restaurant without mutation. Check ₹544, max prep ETA and the ₹500 warning.
- [x] Reject wrong owner, missing approval, stale or edited-back cart, changed policy/address, closure after preview, expired at 600s and replay. Race placements and simulate transaction failure. Assert one order and empty cart on success, no partial writes on failure.
- [x] Test ₹2,000 versus ₹2,001 using isolated policy tests and ₹2,176 with real dishes. Check repeated first calls and second refusal create nothing. Advance a fake clock across every status and cancellation boundary.
- [x] Run npm run check and attach the result. Update the [status table](README.md) only after all checks pass.

## Verification record

2026-12-24 · Complete · Windows PowerShell, Node 24.24.0, base 3c059d7 plus working tree.

- VERIFY_ATLAS=1 npm run check passed lint, type generation, TypeScript, 12/12 tests with no skips and the production build. No deployment or LLM calls. The signed-in approval service was tested directly. The new UI was built but not exercised in a browser.
- [Checkout tests](../tests/checkout.test.ts) used isolated Atlas test fixtures. D2114 × 2 failed under ₹300 and passed up to ₹600. Swapping one for D2118 retained ₹544 and the ₹500 warning. Peanut rice, another restaurant and a one-minute cap were refused. The first test assumed the approximate PRD ETA of 19 minutes. The v1 centre gives 18 minutes rounded up. Verified against 12 minutes prep plus one trip, without changing data or eval expectations.
- Wrong owner, missing approval, replay, edited-back cart, policy/address changes, closure, price drift and expiry at 600 seconds failed as expected. Forced duplicate order key rolled back cart and approval writes. Concurrent retries produced one order and an empty cart.
- ₹2,000 and ₹2,001 threshold tests passed. Both regular and eval ₹2,176 orders required a separate second decision. Decline kept the cart. Fake time covered every status, cancellation before 45 seconds and refusal from 45 seconds onward.
- [Service details](../docs/contract.md#phase-4-service-boundary). User approved both decisions on 2026-12-24. Set replaces the quantity, with separate remove and swap operations. Successful placement clears only explicit price and ETA limits in the same transaction. Repeated VERIFY_ATLAS=1 npm run check passed all 12 tests, lint, types and production build. Verified exact replacement, limits surviving rollback, challenge and decline, and a single policy version increase after concurrent placement. The ₹2,176 office cart succeeded without manually clearing limits. Conversation restrictions, profile and budget warning persisted. No outstanding Phase 4 blockers.

Next phase · [5. MCP integration](05-mcp.md)
