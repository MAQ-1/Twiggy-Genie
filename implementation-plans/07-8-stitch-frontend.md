# Phase 7.8 · Stitch frontend

[Tracker](README.md) · Before release · ui-polish, uncommitted Phase 7.7 working tree on 49edb70.

Move the five Google Stitch designs in `stitch/` into the existing app. Stitch decides how it looks. The existing app decides what it does.

## Entry checks

- [x] Verify [Phase 7.7 evidence](07-7-hybrid-agent.md#record) and repeat its checks

2026-12-26 IST · Windows, Atlas. Lint (Node 20), types, build and 136/136 tests with VERIFY_ATLAS=1 passed before any change. The Delhi replay was not run at entry.

## Mapping

| Stitch file | Where it lives | Components |
|---|---|---|
| Home_Discovery.html | `/` | `landing.tsx`, `chat.tsx` |
| Reasturents_filters.html | `/?view=explore` | `explore.tsx`, `filters.tsx` |
| Reastaurent_menu.html | `/?view=explore&restaurant=ID` | `menu.tsx` |
| Cart+checkout.html | Cart drawer and `/?view=checkout` | `orders.tsx`, `checkout.tsx` |
| live_order_tracking.html | `/?view=orders&order=ID` | `tracking.tsx` |

Every screen uses `/api/account` and `/api/genie` as before. `/?view=genie` still works and opens the chat window.

## Decisions

- Genie is a floating button and window on every screen. It shares one cart with the site.
- Checkout asks for a preview, then a separate confirmation. Orders above ₹2,000 need a second one. Both go through the existing Genie path and MCP tools.
- The Stitch photos sit behind a Google sign-in, so the app keeps its own cuisine photos.
- The catalogue has no menu categories, so menu sections group dishes by name. Moods are filters over dish names and spice.
- Nothing claims "pure veg kitchen" or "verified peanut-free", because the data can't support it.
- `server/`, the API routes, MCP, `tests/` and `scripts/` are unchanged in this phase.

## Exit checks

- [x] Lint, types, build, the Delhi replay and all tests pass with VERIFY_ATLAS=1
- [x] Browser journeys pass on the production build
- [x] No sideways overflow or cut-off text from 360 to 1920 px
- [x] No order without confirmation and no change to the spending ledger from the journeys

## Record

2026-12-26 IST · Windows, Node 24.24.0, Atlas test database, no model provider configured.

**Checks.** Lint, types, build, the Delhi replay and 136/136 tests passed with none skipped. They ran side by side rather than through npm run check.

**Browser.** Five journeys passed in Edge on the development server, then on the production build with no unexpected console or network errors.

- Guest: city, search, filters, sorting, empty results, a closed kitchen, old links and the 404 page.
- Order: add, change, remove, review, decline, confirm, track and cancel. A triple click placed one order.
- Genie: suggestion, cart changes in both directions, chat kept across pages and refresh, checkout and tracking by chat.
- Limits on a phone: peanut dishes blocked, two confirmations above ₹2,000, offline and back online.
- Trouble: approval of another assistant's order, a connection lost while confirming, an ended session.

Widths checked: 1920, 1440, 1280, 768, 430, 390 and 360 px on the home, restaurants, menu, checkout, tracking and chat screens. The filters, cart drawer, empty results and profile were checked at a subset. Loading, a failed account request, reduced motion and a scan of the browser code for secrets passed too.

**Fixed along the way.** Dish cards had misplaced prices, the phone header wrapped, a fast second click sent a second request and Genie's window could cover the Confirm button.

**Limits.**

- No real phone or real Safari. WebKit, the engine Safari uses, stood in for it on Windows.
- Not deployed. The live site still runs the older version, so this version is unverified on Vercel.
- Not supported by the backend, so shown as unavailable or left out: delivery instructions, payment methods, fees, rider details, live map, dish customisation, a photo per dish and a "ready for pickup" stage.
- The mocked model tests write simulated costs to the test ledger. Those tests will fail once it is full.

## Follow-up checks

2026-12-26 IST · Same setup. Lint, types, build, the Delhi replay and 136/136 tests passed again after the fix below.

**Browsers.** All five journeys passed on the production build in Edge, Firefox and WebKit. One exception: the phone journey in WebKit finished, but its profile width check failed. Playwright's iPhone emulation on Windows reports a narrower window than it draws, and the other WebKit width checks passed without it. That emulation also misplaces taps, so WebKit used clicks.

**Fixed.** Tab labels were cut off at 360 px in Firefox.

**Live Genie in the new window.** Nine messages with Groq and the paid model available. In the main six-message chat, three used Groq, one used the paid model and two needed none, with no failed call, page error, order or cart change. Which model answered the other three was not recorded. The test ledger now reads ₹49.52 of ₹50, including simulated test costs.

**Open problems, both in the server and not changed here.**

- **Allergy missed.** "Peanuts make me swell up" was sent twice and never saved peanut as an allergen. Genie asked an unrelated question instead. "I'm allergic to peanuts" and "my throat closes if I eat dairy" were saved.
- **Group plan.** A dinner request for five people was searched as South Indian, which nobody asked for, and found nothing.
