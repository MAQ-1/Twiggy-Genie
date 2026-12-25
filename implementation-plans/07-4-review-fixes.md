# Phase 7.4 · Review fixes

[Tracker](README.md) · Before release · ui-polish from ee58060. One session at a time.

## Entry checks

- [x] Verify [Phase 7.3 evidence](07-3-frontend.md#redesign-exit-checks) and repeat its checks.

2026-12-25 IST · Windows, Node 24.24.0, Atlas · ee58060. Lint, types, 27/27 tests with VERIFY_ATLAS=1, build and npm run test:conversation passed.

## Decisions

Approved 2026-12-25. Only the signed-in profile lifts diets and allergens added in chat or through MCP. A newly stated price or time limit replaces the old one in both. See the [contract](../docs/contract.md#checkout-consent-and-safety).

## Sessions

- [x] 1. Chat safety
- [ ] 2. MCP and eval token
- [ ] 3. Frontend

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
