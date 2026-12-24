# Phase 2 · Catalogue and search

[Plan and status](README.md) · Day 1 · 3h · R2, R5, §7

## Before implementation

- [ ] Open [1. Foundation and contracts](01-foundation.md). Verify Complete in the index, every exit checkbox, and the linked evidence for the recorded revision. Stop if any check is missing or fails. Reopen the affected phase and verify it again.
- [ ] Reproduce both protocol traces and confirm the build and test database are ready.

Entry verification record (date, revision, result and evidence) — pending

## Implementation sequence

1. Parse restaurants.json and dishes.json from the nested dataset folder. Validate types, unique IDs, references and ranges. Cross-check CSV booleans and semicolon-separated allergens. Upsert by original ID and index restaurant city/cuisine/open status and dish restaurant_id. Keep intents.json read-only for evaluation.

2. Implement the commerce search and menu services. Combine city, cuisine, restaurant name, dish text, veg type, spice 0–5, price, rating and ETA on each matching restaurant/dish pair. Return only matching dishes with IDs. Specify rating target and bounds in the contract. Preserve repeated names. Default ordering suggestions to open restaurants and expose closed status for menu lookups.

3. Store address coordinates from the profile or a documented fallback centre per city when no address exists. Use Haversine km × 3 minutes plus prep. Compare precise ETA before rounding for display. Compute cart ETA from max prep plus one trip. Treat open_hours as display only.

4. Allowlist response fields, omit raw descriptions and validate display names against the audited catalogue. Suppress suspicious text before it reaches tools, prompts or UI. Keep original files untouched.

## Exit checks

- [ ] Run npm run seed twice. Verify 120 restaurants across six cities, 25 dishes each, 3,000 distinct dish IDs, 430 zero-spice rows, nine closed restaurants and D0001 at R001 for ₹343.
- [ ] Compare returned ID sets to an independent raw-file scan for single and combined filters, no matches, boundary values, address and fallback coordinates. Check different prices for D2103 and D2105.
- [ ] Verify all eight injected descriptions are absent from outputs. Check R085 D2114 and D2118 each cost ₹272 and take 12 minutes before travel.
- [ ] Run npm run check and attach the result. Update the [status table](README.md) only after all checks pass.

Completion record (date, revision, environment, results and evidence) — pending

Next phase · [3. Identity and restrictions](03-identity.md)
