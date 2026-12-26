# Phase 7.9 · Genie cart card

[Tracker](README.md) · Before release · working tree on 1fad5d0.

Genie answers a cart change with an interactive card instead of plain text.

## Entry check

2026-12-26, Windows, Node 20.19.3: lint, types and 159/159 tests with VERIFY_ATLAS=1 passed before any change. The Phase 7.8 browser journeys were not repeated at entry.

## Decisions

- **Preview Cart opens `/?view=checkout`.** The user chose this over the cart drawer. It closes Genie and does not start an order preview.
- **The server says what changed.** Replies that change the cart carry `updated`, with `added`, `changed` or `removed` and the stored cart. The address and policy are left out because the browser saves replies.
- **Only the newest card is live.** It shows the same cart as the header, drawer and checkout, so other edits appear in it. Earlier cards shrink to one line. None is live once the order is placed.
- **The title stays true.** "Added to Cart" is used only for additions. Others say "Cart Updated", "Removed from Cart", "Your Cart" or "Your Cart is Empty".
- **Thumbnails are the existing cuisine photos.** The dataset has no dish photos.
- Rows reuse `Lines`, `Quantity` and `Photo`. Every backend warning goes in the banner, not only the budget one.
- MCP tools, routes, cart rules and checkout are unchanged. The text reply stays for chat memory, without the "Say preview" line.

## Exit checks

- [x] Lint, types, build and all tests with VERIFY_ATLAS=1
- [x] Browser journeys on the production build at 1280, 390 and 320 px
- [x] Quantity changes on the card, and edits in another tab, reach every cart view
- [x] No order without confirmation

## Record

2026-12-26, Windows, Node 20.19.3, Atlas test database, no model provider.

- 161/161 tests, run in parallel parts. Two are new. One more assertion was then added for swaps, and its case was rerun and passed.
- Edge: add, budget banner, card stepper, an edit from another tab, Preview Cart, reload, then one confirmed order. No sideways scrolling or cut-off text. Test accounts removed.
- `npm run eval` with Muse alone, against the live `/mcp`: 36/40 and 16/16, zero violations, about ₹0.77. Same score and same four misses (5, 15, 29, 34) as the previous run. Mean time per original case was 4.4 s, down from 11.1 s. The card cannot explain that. The Mumbai region move is the likely cause but was not isolated. [Results](../docs/evaluations.md).
- One browser run stalled at login and did not recur. The cause was not found.
- Known before this change: opening the chat in the moment before the account loads closes it again, because `Genie` is keyed by account in `app/home.tsx`.
- Not run: the Delhi replay, live model replies in the browser, Node 24, Safari, Firefox and real phones. The code is on main as bbb7cad. The card has not been checked on the live site.
