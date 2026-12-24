# Phase 3 · Identity and restrictions

[Plan and status](README.md) · Day 1 · 3h · R1, R4, R5

## Before implementation

- [ ] Open [2. Catalogue and search](02-catalogue.md). Verify Complete in the index, every exit checkbox, and the linked evidence for the recorded revision. Stop if any check is missing or fails. Reopen the affected phase and verify it again.
- [ ] Repeat the seed count and combined-filter check. Confirm clean catalogue projections.

Entry verification record (date, revision, result and evidence) — pending

## Implementation sequence

1. Build signup, login, logout, editable profile and personal token screens. Store salted Argon2id password hashes, secure revocable cookie sessions and token digests. Allow viewing and copying a token at issuance with regeneration, or use protected encrypted retrieval with reauthentication if repeat viewing is required. Test revocation immediately. Redact credentials and prevent cross-site mutations.

2. Implement POST /api/eval/token with diet, allergens, city and budget, returning only {token} for a fresh isolated principal. Validate inputs and rate-limit abuse. Resolve ownership from authenticated context only. Separate browser-only profile changes from MCP authority.

3. Centralize policy in commerce. Allow veg only for veg, jain_friendly only for Jain, veg or egg for eggetarian and all for nonveg. Normalize dairy, gluten, soy, peanut, tree_nut, egg and shellfish. Expand nuts to peanut and tree_nut, milk to dairy and prawns to shellfish. Surface unsupported allergens and pause affected ordering pending clarification.

4. Persist effective restrictions in Atlas. Intersect permitted diets and union excluded allergens. Bind request limits to the active cart across clients. Store strict versus inclusive comparisons. Only a verified user change may relax a limit. Preserve conversation restrictions across new carts. Version policy and address changes for checkout invalidation.

## Exit checks

- [ ] Exercise signup through logout, editing, token copy, revoke and regeneration. Verify two identical eval requests produce distinct users. Reject missing, revoked and foreign credentials or identifiers.
- [ ] Run a table test of all diets and allergens, overlapping synonyms, unsupported values and conversation tightening. Confirm profile changes require the account owner.
- [ ] Recreate the server instance and confirm persisted restrictions survive. Verify neither logs nor database contain plaintext passwords.
- [ ] Run npm run check and attach the result. Update the [status table](README.md) only after all checks pass.

Completion record (date, revision, environment, results and evidence) — pending

Next phase · [4. Cart and checkout](04-checkout.md)
