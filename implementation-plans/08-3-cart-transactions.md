# Phase 8.3 · Cart transactions

[Tracker](README.md) · [Phase 8 overview](08-0-overview.md) · P1 · Covers F12, F16, V05

Labels: **Fix** confirmed defect · **Build** missing functionality · **Verify** exists, unproven here · **Regress** exists, protect it · **Docs** documentation or configuration · **External** needs access or approval · **Optional**.

## 1. Name and status

Cart consistency and transactional operations. **Pending.** Nothing here is implemented.

## 2. Objective

Adding or replacing several dishes either happens completely or leaves the cart exactly as it was. "Order again" means the same thing everywhere.

## 3. Current behaviour

- `addToCart` in `server/checkout.ts:74` applies one edit in one MongoDB transaction and raises the cart revision by one.
- `edit` in `server/cart.ts:23` allows `set`, `remove`, `swap` and `replace`. Each names one dish. `replace` empties the cart and sets one dish in a single step.
- `addAll` in `server/genie.ts:1021` handles accepted group plans and Order Again. It calls `add_to_cart` once per dish.
- `reorder` (1041) checks today's menu, prices, opening and limits before calling `addAll`.

## 4. Confirmed problems and evidence

- **F12.** In `addAll` the first edit commits with `replace`, and each later dish is its own transaction. If the second fails, because the kitchen closed, a rule changed or another client edited the cart, the old cart is already gone and the new one is incomplete. The code expects this: its `catch` reports the message and still shows the partial cart. Found by reading. It needs a failing test first.
- **F16.** "Order again" on the tracking page (`app/tracking.tsx:160`) only opens the restaurant menu. The same words in Genie refill the cart.

No order is ever created by this path, so the harm is a lost cart, not an unwanted purchase.

## 5. Challenge requirements

M2 carts and closed-restaurant rules. M4 multi-turn edits. PRD R3 "Cart and order", and §6 "Genie has no private route to ordering: anything it can do, an external MCP client can do."

## 6. Expected behaviour

- A plan or past order of any allowed size is applied in one step, with one revision change.
- Any refusal leaves the previous cart, its revision and any preview untouched, and Genie says why.
- Both "Order again" buttons recheck the menu and fill the cart through Genie's existing flow. Neither places an order.
- External MCP clients can use the same operation. Existing calls work unchanged.

## 7. Root cause

The tool has no way to express several dishes in one edit, so Genie loops.

## 8. Files and functions

- `server/cart.ts`: `edit`, `propose`, `reduces`. `quote` already checks a whole cart, so it should need no change
- `server/checkout.ts`: `addToCart`
- `server/mcp.ts`: `add_to_cart` description (123–134)
- `server/genie.ts`: `Change` type, `addAll`, accepted plan (534–545), `reorder`
- `server/genie-tools.ts`: `allow` (132), which raises the per-turn call limit to 60 for these loops
- `app/tracking.tsx`: the button. `app/genie.tsx`: the `again` request it should reuse
- `docs/contract.md`: Phase 4 service boundary

## 9. Implementation strategy

1. **Add one operation inside `add_to_cart`.** Proposed shape: `{ operation: "set_many", revision?, clear?: boolean, lines: [{ dishId, quantity }] }`, with 1 to 25 different dishes, the size of a full menu. Quantities are exact, as with `set`. `clear: true` starts from an empty cart. The tool count stays eight and no existing input changes. This is Q4 in [the overview](08-0-overview.md#decisions-needed-from-you).
2. **`propose`** builds the complete result, rejects duplicate dishes and quantities over 50, and raises the revision once.
3. **`addToCart`** runs the full checks when `clear` is true, as it does for `replace`. Otherwise it keeps the existing reductions rule.
4. **`addAll`** makes one call, sending the revision the user saw. Drop the loop, its partial-progress branch and the raised call limit if nothing else needs it.
5. **Tracking button** sends the existing `again` request with the order ID and opens the chat, so notes and questions are visible.

Rejected: undoing earlier edits from Genie. A crash or timeout between steps would still lose the cart.

## 10. Dependencies and prerequisites

[8.2](08-2-account-isolation.md) complete. Q4 agreed, because it adds to a public tool's input.

**Release order.** After this change local Genie sends `set_many`. The evaluation runner calls the *deployed* `/mcp`, so don't run `npm run eval` until [8.9](08-9-deployment.md) has deployed it.

## 11. Checklist

- [ ] **Verify** · Entry conditions in section 19
- [ ] **Verify** · V05 cart survives reload and a second login, and competing edits resolve cleanly
- [ ] **Fix** · Failing test: second dish refused after the first commits
- [ ] **Fix** · F12 `set_many` in `cart.ts` and `checkout.ts`
- [ ] **Fix** · F12 `addAll` and `reorder` use one call
- [ ] **Fix** · F16 tracking button uses the same Order Again flow
- [ ] **Regress** · `set`, `remove`, `swap`, `replace` and flat `dishId` with `quantity` behave as before
- [ ] **Docs** · Describe `set_many` in `docs/contract.md` and the tool description

## 12. Edge cases and failures

- A later dish is missing, closed, from another restaurant, unsafe, or breaks the price or time limit.
- The same dish twice in `lines`. Zero lines. More than 25. Quantity 51.
- A concurrent edit between plan and yes: `stale`, cart unchanged.
- A retry after a lost response: exact quantities and the revision stop a double add.
- Adding to an existing cart keeps the other lines, and an existing dish gets the intended final quantity.
- An existing preview becomes stale after a successful change and stays valid after a refused one.

## 13. Unit tests

`tests/checkout.test.ts`: `propose` for merge, clear, duplicates, limits and revision. `edit` accepts every old shape.

## 14. Integration tests

With `VERIFY_ATLAS=1`:
- For each refusal in section 12, the stored cart document is identical before and after.
- Success raises the revision by exactly one.
- Two simultaneous `set_many` calls at one revision: one succeeds, one is `stale`.
- Through `/mcp` with both protocol versions, including the schema listing.

## 15. Regression tests

Existing Order Again cases in `multiturn`: empty cart, replace after a yes, changed price, missing dish, ten dishes, limits, closed kitchen, new allergy, someone else's order. Group plans, `new-cart`, `replies`, `mcp`.

## 16. Manual verification

1. Place a two-dish order. Fill the cart from another restaurant. Use Order Again in the chat, then from the tracking page. Both ask before replacing.
2. Repeat, but change the cart in a second tab before saying yes. The cart stays as it was in that tab.

## 17. Commands

```powershell
$env:Path = "$PWD\.local\runtime\node_modules\node\bin;$env:Path"
$env:VERIFY_ATLAS = "1"
node --import tsx --conditions=react-server --test tests/checkout.test.ts tests/mcp.test.ts
# Exit
npm run lint
npm test
npm run typecheck; if ($?) { npm run build }
npm run test:conversation
```

## 18. Acceptance criteria

- No failure leaves a partly changed cart.
- One plan or past order means one `add_to_cart` call and one revision.
- Every earlier input shape still passes its tests. `tools/list` still returns eight tools.

## 19. Entry and exit

**Entry.** 8.2 is Complete with evidence. Rerun its checks. Stop on failure.

**Exit.** Section 18 met, section 24 filled, tracker updated.

## 20. Risks and rollback

- Some clients handle nested unions poorly. The flat form stays the simple path, and `edit` already is a union.
- Roll back by reverting. Stored carts keep the same shape.

## 21. Complexity and effort

Medium. About 25 to 40 minutes of session work.

## 22. External services, credentials, costs, approvals

Atlas test database. No model spending. Approval for Q4.

## 23. Excluded

A ninth tool, carts from several restaurants, reordering without review, saved baskets.

## 24. Evidence and completion record

- Entry: _pending_
- Tests added and results: _pending_
- Checks not run, and why: _pending_
- Completion (date, revision, reviewer): _pending_

## 25. Next

[8.4 Genie correctness](08-4-genie-correctness.md)
