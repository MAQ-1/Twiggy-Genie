# Phase 7.10 · Chat continuity

[Tracker](README.md) · Before release · working tree on 6fa2164.

Genie picks up where the user left off, starts afresh after a break and offers the one next step that matters most.

## Entry check

2026-12-26, Windows, Node 20.19.3: lint, types and 161/161 tests with VERIFY_ATLAS=1 passed before any change. The Phase 7.9 browser journeys were not repeated at entry.

## Decisions

- **Ten minutes counts from when the chat was last on screen**, not from its last message. It is checked when the chat opens and when the user returns to the tab. A chat that stays on screen is never swapped out.
- **The live order card is pinned in both places.** Approved by the user 2026-12-26. Simulated orders finish in 2.5 minutes, so a card only on the welcome screen would almost never be seen. The messages below it are unchanged. This adds live status to the chat, which PRD §5 had left out.
- **The next day offers no way back to the old chat.** Approved by the user 2026-12-26. "Next day" is the calendar day on the user's device. A chat under ten minutes old still resumes across midnight.
- **One card at a time:** active order, then cart, then previous chat, then Order Again. A previous chat or order without a card becomes a small chip.
- **Chats are kept in this browser** (`localStorage`) until logout, and open tabs share them. Before this they lived in one tab.
- **Each chat has an ID, and the server keeps their memory apart.** A new chat gives the model nothing from the old one. Going back restores it. Diet, allergies, limits, the cart, the address and orders belong to the account and carry over.
- **The summary is built from the messages**, with no model call.
- **Order Again adds to the cart and never orders.** The server reads the past order, then checks it with `get_menu` and adds it with `add_to_cart`. An unchanged order goes into an empty cart directly. A new price, a missing dish or a cart to replace needs a yes first.
- MCP tools, cart rules, checkout and consent are unchanged. An approval never survives a break or a restored chat.

## Exit checks

- [x] Lint, types, build and all tests with VERIFY_ATLAS=1
- [x] Each scenario in the browser on the production build, at 1280, 390 and 320 px
- [x] No order without a fresh confirmation, from Order Again or a restored chat
- [x] Phase 7.9 cart card journeys still pass

## Record

2026-12-26, Windows, Node 20.19.3, Atlas test database, no model provider.

- 170/170 tests, run in parallel parts. Nine are new: chat timing and summaries, separate memory for each chat, and Order Again with a new price, a missing dish, ten dishes, a limit, a closed kitchen, a new allergy and someone else's order.
- Edge, with the saved time or the browser clock moved to pass the ten minutes and the day: resume after 9 minutes and a reload, fresh start after 10, cart card, continue, dismiss, live card, delivery, next day, Order Again, two tabs, forgetting and logging out. Test accounts removed.
- Fixed on the way: a search from an old chat or an earlier login stayed stored and came back on the second message of the new one. The chat no longer closes when it is opened before the account loads, which 7.9 had listed.
- `npm run test:conversation` passed.
- Known limits: chats stay in one browser. After two hours the model sees older messages of a restored chat only when the new one refers to them. The estimated time is the one given at checkout, while the simulated order arrives sooner. Order Again shows only for restaurants in the user's current city.
- Not run: `npm run eval`, live model replies in the browser, Node 24, Safari, Firefox and real phones. Not committed or deployed.
