# Phase 4 · Cart and checkout

[Plan and status](README.md) · Day 2 · 4h · R3, R4, R5

## Before implementation

- [ ] Open [3. Identity and restrictions](03-identity.md). Verify Complete in the index, every exit checkbox, and the linked evidence for the recorded revision. Stop if any check is missing or fails. Reopen the affected phase and verify it again.
- [ ] Repeat the two-user isolation and diet matrix tests. Confirm policy versions survive restart.

Entry verification record (date, revision, result and evidence) — pending

## Implementation sequence

1. Implement owner-scoped carts with restaurant, dish IDs, positive integer quantities and monotonic revision. Map the approved add_to_cart edits to set, remove and swap operations. Validate the full proposed cart before writing, preserve it on failure and reject stale revisions. Calculate whole rupees without extras.

2. At edit, preview and placement reload the catalogue, effective policy and is_open. Reject forbidden items, second restaurants, explicit total or ETA breaches and stale carts. Show correction options. A default budget overrun produces a warning requiring acceptance.

3. Persist a ten-minute one-use preview bound to owner, cart revision, prices, ETA, policy, address and warnings. Return items, total, ETA, address, warnings and confirmation ID. Check expiry on use. Apply the agreed consent mechanism. Above ₹2,000 the first placement only issues a distinct second challenge. Bind a fresh approval to it. A retry of the first request cannot advance consent.

4. Use an Atlas transaction with conditional writes on the current cart, policy and restaurant versions to serialize changes with checkout. Consume approval, insert one immutable order snapshot with unique checkout key and clear the cart together. On duplicates return the prior outcome or a used-ID refusal. Never run model calls inside a retryable transaction.

5. Derive status from persisted placement time, for example PLACED at 0s, ACCEPTED at 20s, PREPARING at 45s, OUT_FOR_DELIVERY at 90s and DELIVERED at 150s. Atomically allow cancellation only before preparation and keep CANCELLED terminal.

## Exit checks

- [ ] Test D2114 × 2 under ₹300 then up to ₹600, swap one for D2118, reject peanut rice and a second restaurant without mutation. Check ₹544, max prep ETA and the ₹500 warning.
- [ ] Reject wrong owner, missing approval, stale or edited-back cart, changed policy/address, closure after preview, expired at 600s and replay. Race placements and simulate transaction failure. Assert one order and empty cart on success, no partial writes on failure.
- [ ] Test ₹2,000 versus ₹2,001 using isolated policy tests and ₹2,176 with real dishes. Check repeated first calls and second refusal create nothing. Advance a fake clock across every status and cancellation boundary.
- [ ] Run npm run check and attach the result. Update the [status table](README.md) only after all checks pass.

Completion record (date, revision, environment, results and evidence) — pending

Next phase · [5. MCP integration](05-mcp.md)
