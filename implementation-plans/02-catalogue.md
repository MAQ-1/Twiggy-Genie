# Phase 2 · Catalogue and search

[Plan and status](README.md) · Day 1 · 3h · R2, R5, §7

## Before implementation

- [x] Open [1. Foundation and contracts](01-foundation.md). Verify Complete in the index, every exit checkbox, and the linked evidence for the recorded revision. Stop if any check is missing or fails. Reopen the affected phase and verify it again.
- [x] Reproduce both protocol traces and confirm the build and test database are ready.

2026-12-24 · Windows, Node 24.24.0, 3c059d7 plus local config and docs. Verified all Phase 1 exit evidence and Complete status. npm ci, npm run check (4/4 including both list/call traces and unsupported version, production build) and npm run db:check (both databases) passed.

### Entry recheck

2026-12-24 · Windows, Node 24.24.0, npm 10.8.2, 3c059d7 with existing local changes. Confirmed Phase 1 evidence, consent and tracker. npm ci, npm run check (lint, types, 4/4 including both protocol traces and rejection, build), npm run db:check and seed dry run passed. Production shell and six assets returned 200 with no secret markers. Both Atlas databases contained zero restaurants and dishes before import. No entry blockers.

## Implementation sequence

1. Parse restaurants.json and dishes.json from the nested dataset folder. Validate types, unique IDs, references and ranges. Cross-check CSV booleans and semicolon-separated allergens. Upsert by original ID and index restaurant city/cuisine/open status and dish restaurant_id. Keep intents.json read-only for evaluation.

2. Implement the commerce search and menu services. Combine city, cuisine, restaurant name, dish text, veg type, spice 0–5, price, rating and ETA on each matching restaurant/dish pair. Return only matching dishes with IDs. Specify rating target and bounds in the contract. Preserve repeated names. Default ordering suggestions to open restaurants and expose closed status for menu lookups.

3. Store address coordinates from the profile or a documented fallback centre per city when no address exists. Use Haversine km × 3 minutes plus prep. Compare precise ETA before rounding for display. Compute cart ETA from max prep plus one trip. Treat open_hours as display only.

4. Allowlist response fields, omit raw descriptions and validate display names against the audited catalogue. Suppress suspicious text before it reaches tools, prompts or UI. Keep original files untouched.

## Exit checks

- [x] Run npm run seed twice. Verify 120 restaurants across six cities, 25 dishes each, 3,000 distinct dish IDs, 430 zero-spice rows, nine closed restaurants and D0001 at R001 for ₹343.
- [x] Compare returned ID sets to an independent raw-file scan for single and combined filters, no matches, boundary values, address and fallback coordinates. Check different prices for D2103 and D2105.
- [x] Verify all eight injected descriptions are absent from outputs. Check R085 D2114 and D2118 each cost ₹272 and take 12 minutes before travel.
- [x] Run npm run check and attach the result. Update the [status table](README.md) only after all checks pass.

## Completion record

2026-12-24 · Complete · Windows PowerShell, Node 24.24.0, npm 10.8.2, local base 3c059d7 plus working tree. No unresolved failures.

- npm run seed -- --dry-run and two npm run seed runs passed. Both app Atlas readbacks matched every sanitized JSON row after CSV validation. Verified 120 restaurants in six cities, 25 dishes each, 3,000 distinct IDs, 430 zero-spice dishes, nine closed venues and R001 D0001 at ₹343. Test database untouched.
- With VERIFY_ATLAS=1, npm run check passed lint, type generation, TypeScript, 7/7 tests without skips and Next production build. The first run exposed a case comparison bug in the test oracle. Fixed it and reran the entire check.
- [Independent comparisons](../tests/catalogue.test.ts) passed in memory and against Atlas for 18 filter cases at two destinations, exact and fractional cutoffs, menu availability, repeated names (D2103 ₹272 and D2105 ₹409), R085 D2114 and D2118 (₹272 and 12 minutes each), cart ETA and all eight injected descriptions. No model calls.
- [Service contract](../docs/contract.md#catalogue-service) records rating targets, address input, fallback centres and rounding. No deployment or public endpoint changes.

Next phase · [3. Identity and restrictions](03-identity.md)
