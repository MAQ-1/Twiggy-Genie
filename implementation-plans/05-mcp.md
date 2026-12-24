# Phase 5 · MCP integration

[Plan and status](README.md) · Day 2 · 3h · R1, R3–R5

## Before implementation

- [x] Open [4. Cart and checkout](04-checkout.md). Verify Complete in the index, every exit checkbox, and the linked evidence for the recorded revision. Stop if any check is missing or fails. Reopen the affected phase and verify it again.
- [x] Rerun concurrent checkout, closure and high-value consent tests against Atlas.

2026-12-24 · Windows, Node 24.24.0, clean 018b414. Verified all Phase 4 exit checks and linked checkout evidence. VERIFY_ATLAS=1 node --import tsx --conditions=react-server --test tests/checkout.test.ts passed 2/2 with no skips including races, closure and both confirmation paths.

## Implementation sequence

1. Mount the tested Streamable HTTP adapters at app/mcp/route.ts on the Node runtime. Authenticate bearer tokens per request, validate browser origins and prevent caching of private results. Keep state in Atlas. Use shared commerce services for all operations.

2. Register exactly search_restaurants, get_menu, add_to_cart, view_cart, preview_order, place_order, track_order and cancel_order. Provide typed input and output schemas and standalone descriptions covering IDs, units, limits, edits, retries and confirmation stages. Map business refusals to stable reason codes and user-facing sentences.

3. Build an LLM-free client suite for both protocols. Exercise every R5 rule from the previous plans at the wire level, including omitted restrictions after tightening, forged approvals, override requests, default warning acceptance, time caps and all injection types. Confirm an external client cannot edit the profile or bypass saved rules.

4. Deploy and test with MCP Inspector. Obtain credentials through both eval issuance and personal token copy. Exercise quantity changes and removal using only the eight tools. Record sanitized transcripts and client versions.

## Exit checks

- [x] Assert exactly eight discoverable schemas and validate success and refusal payloads on both versions. Check missing and revoked tokens, cross-user profile/cart/preview/order access and cancellation.
- [x] Verify R007/R077, R023/R058/R118 and R041/R096/R111 cannot change availability, address or consent. Inspect actual persisted state after each refusal.
- [x] Use MCP Inspector against the deployed URL with AICredits disabled. Complete search through tracking and eligible cancellation with each token type. Verify cancellation fails once preparation starts.
- [x] Run npm run check and attach the result. Update the [status table](README.md) only after all checks pass.

## Verification record

2026-12-24 · Local verification · Windows, Node 24.24.0, base 018b414 plus Phase 5 working tree.

- VERIFY_ATLAS=1 npm run check passed twice. Final run passed ESLint, type generation, TypeScript, 15/15 tests with zero skips and Next.js 16.5.3 production build including dynamic /mcp.
- [Wire tests](../tests/mcp.test.ts) exercised 2025-11-25 and 2026-07-28 with fresh handlers, isolated Atlas data and no LLM. Both listed exactly eight tools. Ajv checked successful and refused structured results against advertised schemas. Missing and revoked tokens returned 401, foreign origins 403. Profile injection, forged approval, foreign preview, tracking and cancellation failed. Signed-in approval succeeded. All eight flagged menus retained real availability, omitted instructions and kept the original address. Unapproved orders failed. Each tested business refusal preserved persisted profile, cart, previews and orders.
- Sanitized transcript for both versions. Set D2114 × 8 → ₹2,176. Missing budget acceptance → budget. First consent → confirm_again, zero orders. Repeated first stage → stage. Second consent → placed. Replay → invalid_confirmation. Owner tracked PLACED and cancelled. Another order at 45 seconds → too_late. Rechecked closure, stale cart, expiry, omitted and weaker restrictions, diet, allergy, time and price caps.
- Local production smoke with AICredits disabled, isolated Atlas test database, Inspector CLI 0.15.0 client modules and SDK 1.32.3. The installed CLI transport lacks bearer header options. Used its client functions with authenticated Streamable HTTP transport. Added explicit object metadata so Inspector parses the edit argument. POST /api/eval/token → eight tools → search → R085 menu → empty cart → D2114 set 1, set 2, remove, set 2 → ₹272, ₹544, ₹0, ₹544 → preview → warning accepted → placed → PLACED → CANCELLED. Temporary account and fixtures removed.
- The local run preceded production deployment and made no model calls.

### Production verification

2026-12-24 · Windows, Node 24.24.0, 018b414 plus Phase 5 working tree. Vercel CLI production deployment dpl_7AqCnFwQzdDYvhs4iQLQ44baVeEY reached READY and was aliased to [Twiggy Genie](https://twiggy-genie-ten-lyart.vercel.app/). AICredits key disabled for this deployment only. No model requests.

- Used Inspector CLI 0.15.0 client modules with SDK 1.32.3 authenticated HTTP transport against the production /mcp URL. No bearer → 401. Eval token and personal token each discovered eight tools. For both, search → R085 menu → empty cart → D2114 set 1, set 2, remove, set 2 → ₹272, ₹544, ₹0, ₹544 → preview → budget acceptance → placement → PLACED → CANCELLED.
- Headless Edge signup and Copy token used an isolated in-page clipboard. Placement before independent approval returned approval. Signed-in review and warning acceptance enabled placement. Revoked token → 401.
- A separate ₹272 eval order reached PREPARING after 45 seconds. Cancellation returned too_late. Cleaned up temporary accounts, carts, previews and orders.
- Post-deployment VERIFY_ATLAS=1 npm run check passed lint, type checks, 15/15 tests with zero skips and the production build.

### Completion record

2026-12-24 · Complete. The user approved MCP Inspector as the sole required client for R4. The production results above cover both token types and both cancellation outcomes. Rechecked the post-deployment log for both protocol versions, all 15 tests and the build. All exit checks passed.

Next phase · [6. Genie and live cart](06-genie.md)
