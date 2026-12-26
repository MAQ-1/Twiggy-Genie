# Phase 8.5 · Frontend sync

[Tracker](README.md) · [Phase 8 overview](08-0-overview.md) · P1 · Covers F17–F21, F28

Labels: **Fix** confirmed defect · **Build** missing functionality · **Verify** exists, unproven here · **Regress** exists, protect it · **Docs** documentation or configuration · **External** needs access or approval · **Optional**.

## 1. Name and status

Frontend integration and state synchronization. **Pending.** Nothing here is implemented.

## 2. Objective

The page shows the server's cart, rules, preview and orders soon after they change, including changes from another MCP client. It makes no duplicate requests and reads results from data, not from sentences.

## 3. Current behaviour

- `app/use-cart.ts` reads the cart every 5 seconds, and on focus, reconnect and tab return. It ignores an older revision.
- `app/use-active-order.ts` checks the newest unfinished order every 6 seconds. `app/tracking.tsx` runs its own 6-second loop.
- `app/preview.ts` decides whether a preview card is live from its ID, revision and expiry. The server checks everything again.
- `app/genie.tsx` turns streamed events into chat lines, activity steps and toasts.
- Menus and past orders come from the server page and change only when it refreshes.

## 4. Confirmed problems and evidence

All found by reading the code. Each needs a failing test or a recorded browser reproduction before the fix.

| ID | Problem | Evidence |
|---|---|---|
| F17 | A rule change without a cart change leaves old state on screen | `quote()` returns `policyVersion`, but the MCP `cart` schema (`server/mcp.ts:19`) leaves it out. `cardState` checks only the revision. A preview can look live after an allergy is added elsewhere, and menus keep old warnings. The server refuses it, so this misleads but can't place an order |
| F18 | One order is polled twice | On the tracking page both loops run for the same order, about 20 requests a minute instead of 10 |
| F19 | An order placed by another client can stay hidden | `app/genie.tsx:101–110` refreshes only after seeing the cart go from full to empty. If the page loaded with an empty cart, or missed the full state between polls, the order doesn't appear |
| F20 | Placement and decline are detected by matching sentences | `app/genie.tsx:279` matches "Order placed · ID", and line 287 matches "No order placed" or "Order place nahi hua". A wording or language change breaks the card and the toast |
| F21 | Tool steps are repeated and failures hidden | Every answer line gets a copy of all completed steps, and steps that didn't complete are filtered out (`app/genie.tsx:273`) |
| F28 | Unused import | `npm run lint` reports `AnimatePresence` at `app/ui.tsx:4`, the only warning |

## 5. Challenge requirements

"Genie web app: streaming chat, visible tool calls, a live cart panel." PRD R6: "A cart panel always matches the server's cart, including changes made from another client" and "Each tool call appears as a short, readable step." G1 readable tool trace.

## 6. Expected behaviour

- Any cart, rule or order change from another client shows within one poll, about 5 seconds.
- A preview made out of date by a rule change says so and offers a new one.
- One visible order means one status loop.
- Cards and toasts depend on typed fields.
- Each turn shows its steps once, including a failed step.

## 7. Root cause

- The revision was treated as the only version, though rules have their own.
- The order loop was added twice, for the live card and for tracking.
- The stream has no field for "placed" or "declined", so the page reads the text.

## 8. Files and functions

- `server/mcp.ts` `cart` (19), `server/genie.ts` `Emit` events and the placement and decline replies, `app/api/genie/route.ts` cart and track branches, `server/checkout.ts` `pastOrders` and `waiting`
- `app/use-cart.ts` `update`, `app/preview.ts` `cardState`, `app/use-active-order.ts`, `app/tracking.tsx` `Live`, `app/genie.tsx` (95–110, 255–290), `app/thread.tsx`, `app/stream.ts` `Update`, `app/ui.tsx:4`
- Tests: `tests/preview.test.ts`, `tests/client.test.ts`, `tests/mcp.test.ts`, `tests/turns.test.ts`

## 9. Implementation strategy

1. **Expose `policyVersion`** as an added output field of `cart`. `preview` extends it. Inputs don't change.
2. **Compare both versions.** `useCart` keeps the newer of (revision, policy version). `cardState` gets the live policy version and turns the card off with "Your restrictions changed". When only the policy version changes, call the existing `reload()` once to refresh menus and the account.
3. **Typed results.** Add `placed: { orderId }` and `declined: true` to the stream events, beside the current text. Use them in `genie.tsx` and delete both text matches.
4. **External orders.** Have the cart read return the newest order ID with the cart. The `orders` index on owner and placed time already supports it. Reload when that ID is new.
5. **One status loop.** Let the shared hook own statuses and give tracking the status, last-checked time, error and cancel action. Keep the immediate refresh after cancelling.
6. **Activity.** Attach steps to the turn's last line once, and keep refused or failed steps with their label.
7. Remove the unused import.

Keep polling. A push channel is optional (see 23).

## 10. Dependencies and prerequisites

[8.2](08-2-account-isolation.md), because both edit the page data match. [8.3](08-3-cart-transactions.md) for the tracking button. A production build and a test account for browser checks. Read the relevant guide in `node_modules/next/dist/docs/` before editing pages or routes.

## 11. Checklist

- [ ] **Verify** · Entry conditions in section 19
- [ ] **Fix** · F17 `policyVersion` in the cart output, cart hook and preview card
- [ ] **Fix** · F20 typed placement and decline events
- [ ] **Fix** · F19 new orders from other clients appear
- [ ] **Fix** · F18 one status loop per order
- [ ] **Fix** · F21 each step shown once, failures included
- [ ] **Fix** · F28 unused import, so lint is clean
- [ ] **Regress** · Cart card, chat continuity, delivery toast, cancel and offline behaviour

## 12. Edge cases and failures

- A rule changes while the confirm button is being pressed: the server refuses and the card explains.
- Responses that arrive out of order, from before and after a change.
- The tab is hidden, offline, or asleep for ten minutes.
- An order delivered or cancelled in another tab.
- Two unfinished orders at once: tracking shows the chosen one, the live card shows the newest.
- Cancelling just as preparation starts.
- An older saved chat line without the new fields still renders.

## 13. Unit tests

- `preview.test.ts`: same revision with a newer policy version turns the card off and offers a retry.
- `client.test.ts`: version comparison for cart updates. Loops never overlap.
- A pure function that maps events to a line: steps appear once, and failures are kept.

## 14. Integration tests

With `VERIFY_ATLAS=1`: the cart output includes `policyVersion` and passes the listed schema in both protocol versions. It rises after a restriction-only `view_cart`. A turn that places or declines sends the typed event in English and Hinglish.

## 15. Regression tests

`client`, `preview`, `theme`, `mcp`, `turns`, `multiturn`. The cart card and chat continuity journeys from [7.9](07-9-cart-card.md) and [7.10](07-10-chat-continuity.md).

## 16. Manual verification

On the production build, with the browser on one side and MCP Inspector on the other, using a personal token:

1. Open a preview in Genie. In Inspector call `view_cart` with a new allergen. The card turns off within about 5 seconds and menus update.
2. With the web cart empty since page load, place an order through Inspector with web approval. It appears in the app without a reload.
3. On the tracking page, the network panel shows one status request every 6 seconds.
4. Ask in Hinglish, then place and decline an order. Cards behave as they do in English.

## 17. Commands

```powershell
$env:Path = "$PWD\.local\runtime\node_modules\node\bin;$env:Path"
node --import tsx --conditions=react-server --test tests/preview.test.ts tests/client.test.ts tests/theme.test.ts
# Exit
npm run lint
$env:VERIFY_ATLAS = "1"; npm test
npm run typecheck; if ($?) { npm run build }
npm run start   # browser checks, after the Atlas suite has finished
npx @modelcontextprotocol/inspector   # needs approval if it must be downloaded
```

## 18. Acceptance criteria

- The four manual checks pass and are recorded.
- No text match decides order state.
- Lint has no warnings.

## 19. Entry and exit

**Entry.** 8.4 is Complete with evidence. Rerun its checks. Stop on failure.

**Exit.** Section 18 met, section 24 filled, tracker updated.

## 20. Risks and rollback

- An added output field could upset a client that rejects unknown fields. It is listed in the output schema, so this is unlikely. Check in Inspector.
- Merging the loops touches cancel. Test its timing.
- If time is short, F17, F19 and F20 matter most. F18 and F21 can follow.
- Revert the commit to roll back. No stored data changes.

## 21. Complexity and effort

Medium to high. About 45 to 70 minutes of session work, including browser checks.

## 22. External services, credentials, costs, approvals

Atlas test database. Inspector download if it isn't cached. No model spending.

## 23. Excluded

Redesign, a push channel (G3, SSE or WebSocket), a second state library, voice, changes to MCP inputs.

## 24. Evidence and completion record

- Entry: _pending_
- Reproductions before the fix: _pending_
- Tests and browser results: _pending_
- Checks not run, and why: _pending_
- Completion (date, revision, reviewer): _pending_

## 25. Next

[8.6 MCP and integration](08-6-mcp-integration.md)
