# Phase 7.4 · Review fixes

[Tracker](README.md) · Before release · ui-polish from ee58060. One session at a time.

## Entry checks

- [x] Verify [Phase 7.3 evidence](07-3-frontend.md#redesign-exit-checks) and repeat its checks.

2026-12-25 IST · Windows, Node 24.24.0, Atlas · ee58060. Lint, types, 27/27 tests with VERIFY_ATLAS=1, build and npm run test:conversation passed.

## Decisions

Approved 2026-12-25. Only the signed-in profile lifts diets and allergens added in chat or through MCP. A newly stated price or time limit replaces the old one in both. “Seafood” excludes shellfish and pauses ordering, because fish has no tag in the dataset. See the [contract](../docs/contract.md#checkout-consent-and-safety).

## Sessions

- [x] 1. Chat safety
- [x] 2. MCP and eval token
- [x] 3. Frontend

Release work continues in [Phase 8](08-release.md).

## Session 1 record

2026-12-25 IST · Complete locally · ui-polish from ee58060.

- Consent, diet, allergy, limit and count parsing moved to `server/statements.ts`. Approval still needs the matching preview ID, stage and expiry.
- Allergens from the text and the model are combined. Unsupported ones pause ordering with an explanation. Dish names no longer set a diet or an allergy. Asking for a "veg" dish filters that search to vegetarian dishes without changing the diet.
- Added **Clear chat restrictions** to the profile. Ask Genie sends the dish ID.
- Genie's questions about a cart change or a new limit now apply the change on a clear answer, if the cart is unchanged. The 60-message limit counts model calls and resets daily.
- VERIFY_ATLAS=1 checks passed on Node 24.24.0: lint, types, 49/49 tests with none skipped, build and npm run test:conversation. `tests/turns.test.ts` covers each regression case through the chat route with a stubbed model.
- Headless Edge on the production build verified the clear button, its confirmation, the retained profile allergy and the Ask Genie request. Test accounts removed.
- Not run: npm run eval, which costs money and uses production. Published results predate these changes. No deployment.
- Hinglish covers the common replies. Search failures, tracking and restaurant conflicts still answer in English.

## Session 2 record

2026-12-25 IST · Complete locally · ui-polish from 7b0f246.

- Entry checks passed on Node 24.24.0 with VERIFY_ATLAS=1: lint, types, 49/49 tests and build.
- `/api/eval/token` accepts all 40 profiles in `intents.json`, plus loose city and diet names. Its errors and the MCP input errors name the field without echoing the value.
- `add_to_cart` accepts plain `dishId` and `quantity`, and the revision is optional. Quantity is capped at 50. Edits that only reduce the cart always work.
- Retrying a placed confirmation returns `already_placed`. The approval refusal for eval accounts spells out the `evaluation` fields. Repeated restrictions keep the preview.
- Added everyday allergen words, warnings for another city, a closed restaurant and dishes that no longer fit, listed city and cuisine values, `allowed` on each dish, a search limit, `WWW-Authenticate`, security headers and an `/mcp` rate limit.
- Exit checks passed on Node 24.24.0 with VERIFY_ATLAS=1: lint, types, 52/52 tests with none skipped, build and npm run test:conversation. The steps of npm run check ran in parallel rather than through that command.
- Against the local production build, 15 simultaneous adds at one restaurant took a median of 1.6 s, then 1.0 s. The review measured about 7 s. An unfiltered search fell from 218 KB to 53 KB. Test accounts removed.
- Not run: npm run eval, MCP Inspector and a browser check. No deployment. Deploy before the next evaluation, because Genie now sends `limit` and reads `allowed`, which the deployed `/mcp` lacks.

## Session 3 record

2026-12-25 IST · Complete locally · ui-polish from 8e38b75.

- Entry checks passed on Node 24.24.0 with VERIFY_ATLAS=1: lint, types, 52/52 tests, build and npm run test:conversation.
- Reload fetches the account and the menus together. An ended session opens the login panel and keeps the guest catalogue. Cart polls wait for the previous reply. "Too late to cancel" stays on screen. A connection lost during Confirm points to Orders.
- Each browser request names the account its page shows. The server refuses a mismatch with `account_changed` before doing anything, so a second tab can't read, change or approve on the wrong account. This goes further than the proposed owner field on cart events.
- The chat is kept in `sessionStorage` for one account and cleared at logout. Pending consent is never restored. The current view, restaurant and cuisine are in the URL.
- Previews from other clients raise an approval banner in the signed-in app. Approval still goes through the existing account action, and only place_order places the order.
- Added the `/mcp` URL and header beside the token, focus return, icon, description, error page and 404 page. The hero image fell from 447 KB to 104 KB, and thumbnails use Next.js image optimisation. `app/genie.tsx` is split up and unused icons are gone.
- Exit checks passed on Node 24.24.0 with VERIFY_ATLAS=1: lint, types, 58/58 tests with none skipped, build and npm run test:conversation. The steps of npm run check ran in parallel rather than through that command.
- Headless Edge on the local production build passed 10 scenarios with real accounts and no model key: URL and Back, focus, chat after reload, ended session, account switch, slow and lost connections, late cancellation, lost confirmation, MCP approval, recovery and guest pages. No horizontal overflow at 320, 390, 768 and 1440 px. Test accounts removed.
- Not run in this session: npm run eval, MCP Inspector and a physical device. The error page was not triggered. No deployment.
