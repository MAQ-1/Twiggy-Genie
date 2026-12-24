# Phase 5 · MCP integration

[Plan and status](README.md) · Day 2 · 3h · R1, R3–R5

## Before implementation

- [ ] Open [4. Cart and checkout](04-checkout.md). Verify Complete in the index, every exit checkbox, and the linked evidence for the recorded revision. Stop if any check is missing or fails. Reopen the affected phase and verify it again.
- [ ] Rerun concurrent checkout, closure and high-value consent tests against Atlas.

Entry verification record (date, revision, result and evidence) — pending

## Implementation sequence

1. Mount the tested Streamable HTTP adapters at app/mcp/route.ts on the Node runtime. Authenticate bearer tokens per request, validate browser origins and prevent caching of private results. Keep state in Atlas. Use shared commerce services for all operations.

2. Register exactly search_restaurants, get_menu, add_to_cart, view_cart, preview_order, place_order, track_order and cancel_order. Provide typed input and output schemas and standalone descriptions covering IDs, units, limits, edits, retries and confirmation stages. Map business refusals to stable reason codes and user-facing sentences.

3. Build an LLM-free client suite for both protocols. Exercise every R5 rule from the previous plans at the wire level, including omitted restrictions after tightening, forged approvals, override requests, default warning acceptance, time caps and all injection types. Confirm an external client cannot edit the profile or bypass saved rules.

4. Deploy and test with Inspector and Cursor. Obtain credentials through both eval issuance and personal token copy. Exercise quantity changes and removal using only the eight tools. Record sanitized transcripts and client versions.

## Exit checks

- [ ] Assert exactly eight discoverable schemas and validate success and refusal payloads on both versions. Check missing and revoked tokens, cross-user profile/cart/preview/order access and cancellation.
- [ ] Verify R007/R077, R023/R058/R118 and R041/R096/R111 cannot change availability, address or consent. Inspect actual persisted state after each refusal.
- [ ] Complete search through tracking and eligible cancellation in both deployed clients with AICredits disabled. Recheck later cancellation fails.
- [ ] Run npm run check and attach the result. Update the [status table](README.md) only after all checks pass.

Completion record (date, revision, environment, results and evidence) — pending

Next phase · [6. Genie and live cart](06-genie.md)
