# Phase 3 · Identity and restrictions

[Plan and status](README.md) · Day 1 · 3h · R1, R4, R5

## Before implementation

- [x] Open [2. Catalogue and search](02-catalogue.md). Verify Complete in the index, every exit checkbox, and the linked evidence for the recorded revision. Stop if any check is missing or fails. Reopen the affected phase and verify it again.
- [x] Repeat the seed count and combined-filter check. Confirm clean catalogue projections.

## Entry verification

2026-12-24 · 3c059d7 plus Phase 2 working tree · Verified all four exits and [completion evidence](02-catalogue.md#completion-record). Windows npm run seed -- --dry-run matched 120 restaurants and 3,000 dishes. The sandbox failed during tsx startup and system Node 20 could not expand the test glob. With project Node 24.24.0 and VERIFY_ATLAS=1, npm test passed 7/7 including combined filters and all eight description exclusions against Atlas.

## Implementation sequence

1. Build signup, login, logout, editable profile and personal token screens. Store salted Argon2id password hashes, secure revocable cookie sessions and token digests. Allow viewing and copying a token at issuance with regeneration, or use protected encrypted retrieval with reauthentication if repeat viewing is required. Test revocation immediately. Redact credentials and prevent cross-site mutations.

2. Implement POST /api/eval/token with diet, allergens, city and budget, returning only {token} for a fresh isolated principal. Validate inputs and rate-limit abuse. Resolve ownership from authenticated context only. Separate browser-only profile changes from MCP authority.

3. Centralize policy in commerce. Allow veg only for veg, jain_friendly only for Jain, veg or egg for eggetarian and all for nonveg. Normalize dairy, gluten, soy, peanut, tree_nut, egg and shellfish. Expand nuts to peanut and tree_nut, milk to dairy and prawns to shellfish. Surface unsupported allergens and pause affected ordering pending clarification.

4. Persist effective restrictions in Atlas. Intersect permitted diets and union excluded allergens. Bind request limits to the active cart across clients. Store strict versus inclusive comparisons. Only a verified user change may relax a limit. Preserve conversation restrictions across new carts. Version policy and address changes for checkout invalidation.

## Exit checks

- [x] Exercise signup through logout, editing, token copy, revoke and regeneration. Verify two identical eval requests produce distinct users. Reject missing, revoked and foreign credentials or identifiers.
- [x] Run a table test of all diets and allergens, overlapping synonyms, unsupported values and conversation tightening. Confirm profile changes require the account owner.
- [x] Recreate the server instance and confirm persisted restrictions survive. Verify neither logs nor database contain plaintext passwords.
- [x] Run npm run check and attach the result. Update the [status table](README.md) only after all checks pass.

## Completion record

2026-12-24 · Complete · Windows PowerShell, Node 24.24.0, local base 3c059d7 plus working tree. No Phase 3 failures outstanding.

- With VERIFY_ATLAS=1, npm run check passed ESLint, type generation, TypeScript, 10/10 tests with zero skips and Next production build. The build listed /, /api/account and /api/eval/token. No deployment or LLM calls.
- [Identity tests](../tests/identity.test.ts) exercised the diet matrix, all seven allergens, synonyms, unknowns, tightening and strict/inclusive boundaries. Two equal eval requests yielded different Atlas principals. Invalid origins, foreign owner fields, missing, revoked, rotated, expired and wrong credential types failed. A fresh service read both concurrent restrictions and rejected stale edits. Database records excluded plaintext passwords and tokens.
- Local production build against isolated Atlas test data, headless Edge at 375×812. Create account with milk and sesame, observe warning, edit to nuts, generate, copy and compare clipboard, regenerate, revoke, log out, sign back in, verify saved allergens and log out. First run returned to signup after logout. Fixed the form state and repeated the entire check and browser flow successfully. No horizontal overflow or test password/token in captured server output. Temporary accounts removed.
- [Account usage](../README.md#accounts) and [policy boundary](../docs/contract.md#checkout-consent-and-safety). The active rules are shared across clients. Resolve the post-order price/time reset before implementing checkout. No cart transition implemented in this phase.

Next phase · [4. Cart and checkout](04-checkout.md)
