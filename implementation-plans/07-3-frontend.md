# Phase 7.3 · Frontend polish

[Tracker](README.md) · Four hours maximum · ui-polish from a8da9e9

## Entry checks

- [x] Verify [Phase 7.2 exit checks and evidence](07-2-conversation.md#completion-record).
- [x] Repeat Atlas checks, conversation replay and unchanged evaluation.

2026-12-25 IST · Windows · a8da9e9. VERIFY_ATLAS=1 npm run check stopped at lint with 15 errors and one warning in untracked .agents/skills scripts. No app errors reported. Clean detached worktree on Node 24.24.0 passed lint, types, 27 tests, build and npm run test:conversation with no orders. npm run eval passed 36/40 and 16/16 with zero violations, estimated ₹0.338009. No lint configuration change.

## Scope and exit checks

- [x] Centre discovery, menus and recommendations on Genie with responsive typography, food photography and accessible interactions.
- [x] Verify restrictions, live cart, consent, checkout, confirmation and on-demand tracking on desktop and mobile.
- [x] Preserve backend, MCP, business rules and dataset. Run npm run check and record evidence and remaining limits before [Phase 8](08-release.md).

## Completion record

2026-12-25 IST · Windows · ui-polish from a8da9e9 plus frontend changes. Local production build, Node 24.24.0, Atlas and headless Edge. No deployment.

- Copied the frontend and local WebP assets to the clean verification worktree. VERIFY_ATLAS=1 npm run check passed lint, types, 27/27 tests and build. The installed skill scripts remain outside the verification tree. Running lint in the original directory still includes those scripts.
- Checked the home screen at widths 320, 390, 768 and 1440 and the conversation at 390 and 1366. No page overflow. Verified carousel movement, sign-up, profile changes, menu expansion and return to chat.
- On a temporary Delhi account, saving a peanut restriction excluded listed peanut dishes. Cleared the test restriction, asked for chocolate, added the suggested brownie and reviewed the ₹100 cart. Atlas contained zero orders before confirmation and one after. Tracking returned the placed state. Cleaned up fixtures.
- Restaurant menus use authenticated MCP search and existing diet, allergen, price and ETA checks. [Photography](../docs/food-photography.md) illustrates cuisines. Cart refresh remains automatic. Tracking shows server status on request. Verification used browser viewports, with no physical device test.

Next phase · [8. Release and handoff](08-release.md). Verify this phase alongside the evaluation evidence before release.

## Food-first redesign

Reopened 2026-12-25 IST on b9471a1. Verified 7.2 evidence on Windows Node 24.24.0 after excluding installed skill scripts from lint. VERIFY_ATLAS=1 npm run check passed including 27 tests and build. npm run test:conversation and Edge replay passed with zero orders. npm run eval repeated 36/40 and 16/16 with zero violations, estimated INR 0.372515. Retained published results. Live tracking is confined to the tracking screen with on-demand chat updates.

### Redesign exit checks

2026-12-25 IST · b9471a1 plus local changes · Windows, Node 24.24.0, headless Edge and Atlas.

- Reused authenticated NDJSON and eight MCP tools. Added revision-bound cart controls, structured recommendations, preview details, execution events and owner-scoped recent orders. Guest browsing uses the public catalogue fields and city centre. Ratings stand in for unavailable popularity counts. Photos illustrate cuisines. The catalogue has no individual dish photos or prose descriptions.
- VERIFY_ATLAS=1 npm run check passed lint, type checking, 27/27 tests and production build. npm run test:conversation passed without inference, including stale edits, streamed tool states, unavailable swaps and zero orders. The paid evaluation above is entry evidence, before changes to Genie follow-ups.
- Edge production replay used temporary accounts. Zero horizontal overflow at 320, 390, 768 and 1440 on home, with menu, profile, conversation, cart, review and tracking checks at 390 and recommendations at 1366. Verified combined filters, closed menus, peanut exclusions, add and quantity edits, navigation and cancellation after live transition to Accepted.
- First replay found an outstanding suggestion after button add. Routed acceptance through the existing suggestion workflow. Final replay verified no order before consent, a confirmed INR 100 order and a separate INR 2500 order only after two confirmations. Fixtures cleaned up.
- No deployment or physical keyboard/device testing. Recheck evaluations and production in Phase 8.
