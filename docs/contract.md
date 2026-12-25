# Twiggy Genie contract review

**Reviewed 2026-12-24** against the organizer brief (local docs/brief.md), required contract and M1–M6. The brief fixes the eight names below, per-user bearer authentication, Streamable HTTP at `/mcp`, a preview confirmation ID and the eval endpoint. Placement requires a valid, unexpired ID. Genie must show the preview and wait for yes. Above ₹2,000 ask again. The local app now includes the eval token handler. The local Streamable HTTP route is implemented at `/mcp`.

## Contract and PRD details

Every tool needs a description and typed input and output. Refusals need a machine-readable reason and a user-facing sentence. Input errors name the field and what it expects, never the value sent. The brief leaves tool field names, error envelope, edit semantics and status mapping unspecified.

| Tool | Known behavior | Design details left open |
|---|---|---|
| `search_restaurants` | Search catalogue | See catalogue service below |
| `get_menu` | Use the original restaurant ID such as R001 | See catalogue service below |
| `add_to_cart` | Use dish IDs such as D0001. Keep the existing cart on restaurant conflict. | Explicit set, remove and swap. Set replaces the quantity with a positive integer. |
| `view_cart` | Show items and whole-rupee total | Item fields and empty cart |
| `preview_order` | Recheck restrictions and return items, total, ETA, address, warnings and confirmation ID | Address selection and approval fields |
| `place_order` | Revalidate restrictions, restaurant availability, unchanged cart and consent. Empty the cart on success. | Approval proof, retry response and second confirmation |
| `track_order` | Return current order state | Order lookup and response |
| `cancel_order` | Permit only PLACED or ACCEPTED | Order lookup and repeated cancellation |

Required `POST /api/eval/token` accepts a JSON profile such as `{"diet":"veg","allergens":[],"city":"Mumbai","budget":500}` and returns `{"token":"…"}` for a fresh user, usable as the MCP bearer token. Diet accepts veg, jain, eggetarian or nonveg. The brief supplies no coordinates or address. Decide how to handle ETA and simulated delivery for city-only users. Budget defaults to 500 and allergens to none. City and diet ignore case and accept common variants such as Bangalore or non-veg. Unknown keys are ignored. A 400 names the invalid field. Sign-up stays strict.

## Catalogue service

The [server service](../server/search.ts) takes a trusted profile with city and optional address coordinates. Search defaults to the profile city and open restaurants. A city filter selects the catalogue area. Travel always uses the profile destination. A menu lookup by ID includes closed venues and returns null for an unknown ID. Only `is_open` determines availability.

- `city` and `cuisine` ignore case. The tool schemas list their values, and unknown ones are refused. `restaurantName` and `dishText` use case-insensitive substrings. `vegType` matches veg, egg or nonveg exactly. Set `includeClosed` to true for closed venues in search.
- All filters apply together. Inclusive bounds are `minSpice` and `maxSpice` (integers 0–5), `minPrice` and `maxPrice` (rupees), `minRating` and `maxRating` (restaurant, 0–5), `minDishRating` and `maxDishRating` (dish, 0–5) and `maxEta` (minutes). `priceUnder` and `etaUnder` are exclusive. Prices and minutes must be nonnegative.
- Search returns restaurants with at least one matching dish. Menus can have zero matches. Both use the [catalogue fields](../server/catalogue.ts) with original IDs, dishes grouped by restaurant and whole minutes rounded up in `etaMinutes`. Descriptions and internal fields are excluded. Over MCP each dish also has `allowed`, true when it fits the account's diet and allergies.
- `search_restaurants` returns up to `limit` dishes (default 100, maximum 1,000). Beyond that it trims evenly across restaurants, allowed dishes first. `matches` counts every matching dish and `truncated` says whether any were left out.
- Without an address, use the midpoint of the city's v1 restaurant latitude and longitude ranges. Fixed coordinates are in `centres`. Compare unrounded prep plus three minutes per Haversine kilometre (Earth radius 6,371 km). A cart uses the longest prep and one trip.

## Checkout consent and safety

- A preview ID lasts ten minutes, belongs to one user and unchanged cart, and is single use. Placement retries must never duplicate an order. Default budget overruns and restaurants outside the address city require a warning and acceptance. `acceptBudget` accepts every warning in the preview. Above ₹2,000 the first placement attempt must create no order and request a separate second confirmation.
- Approved 2026-12-24. For regular accounts, require a signed-in Twiggy approval independent of the MCP bearer token, bound to user, preview, unchanged cart, warnings, expiry and stage. Approval cannot place an order. Only place_order can consume it. Above ₹2,000 require a new approval after the first attempt, never two approvals in one request.
- Only fresh simulated accounts issued by POST /api/eval/token may use explicit stage-specific MCP confirmation. Determine eligibility from immutable server-side account provenance, never caller input. Isolate their data and orders from regular accounts and external effects. No conversion or access to real accounts. MCP confirmation trusts the test client and cannot prove human consent. Preserve preview, budget, expiry, replay, second confirmation and all safety checks in both paths.
- Register restrictions directly in the signed-in profile or through the optional `restrictions` argument on search, menu, view or edit. Only received restrictions can be enforced. Unsupported allergens pause ordering and appear in the profile for clarification. Common words such as cashew, paneer or maida map to the seven checked allergens. Approved 2026-12-25. “Seafood” excludes shellfish and pauses ordering, because the dataset has no fish tag. Repeating known restrictions changes nothing and keeps the preview. Eval issuance returns only a token, so check `policy.unsupported` in `view_cart` before ordering.
- Each account has one shared active set of rules across clients. Combine profile and conversation diets by intersection and allergen exclusions by union. Approved 2026-12-25. Only the signed-in profile action **Clear chat restrictions** lifts diets and allergens added in chat or through MCP. It keeps the saved profile. Genie and MCP clients can only add them. A newly stated price or time limit replaces the previous one, in chat and through MCP, even when it is higher. An assistant could therefore raise a limit without asking. The preview still shows the total and needs approval. Apply price to the whole cart and time to unrounded minutes. Browser edits require a valid session and matching version. Recheck the account version when consuming checkout approvals. Address changes also increment this version.
- Browser requests require same-origin JSON. Eval and browser authentication have separate Atlas-backed per-minute counters (60 and 15 respectively) keyed by Vercel's forwarded client address, with one shared local bucket per operation. `/mcp` allows 240 requests per minute for each account. Browser sessions and bearer tokens are distinct credentials. Reissuing either invalidates its predecessor.
- Approved 2026-12-24. Successful placement clears explicit price and ETA limits in the order transaction. Failed attempts, declines and second confirmation challenges preserve both. Diet, allergen protections and the default budget persist. “Under” is exclusive and “up to” is inclusive.
- Preserve all 40 intents and original expectations. Use the observed spice range 0–5. The dataset notes specify a minimum of 25 evals and the PRD requires all 40.

## Phase 4 service boundary

The server passes the authenticated owner's ObjectId to the [checkout service](../server/checkout.ts). Never take an owner ID or account kind from a tool argument. The [MCP handler](../server/mcp.ts) registers eight tools and authenticates each request independently.

- Preview needs the current cart revision. For `add_to_cart` it is optional. Send it to refuse the edit if the cart changed, or omit it to edit the current cart. Send either `edit` or plain `dishId` and `quantity`, which means set. Set specifies the exact final quantity, even for an existing dish. The service supports explicit set, remove (one ID or all) and swap (move a quantity to a replacement dish). One dish is capped at 50. The full resulting cart must be valid, except that an edit that only removes dishes or lowers quantities is always allowed. Preview and placement still check everything. `view_cart` warns when the restaurant has closed or a dish no longer fits. Emptying it advances the revision. Review remains available when restrictions change.
- For regular accounts, copy the confirmation ID into **Review checkout** on the signed-in account page. Check the order and accept any budget warning. Approval authorizes one placement attempt for this stage. Declining invalidates the ID. Above ₹2,000, repeat with the fresh ID returned by the first placement. Both steps share the original expiry.
- Eval accounts supply an explicit evaluation decision with stage, accept and acceptBudget at placement. A regular account cannot use this field. Only the placement service creates orders.
- Order IDs use the initial checkout key. Consumed or foreign IDs are refused. Retrying an ID that already placed an order returns `already_placed` with the order ID. The order snapshot is immutable. Tracking derives status at 20, 45, 90 and 150 seconds after placement. Cancellation is terminal and requires elapsed time below 45 seconds.
- Placement transactions write the account and relevant catalogue records to detect concurrent changes. Cart edits write only the account and cart. The internal checkoutVersion counters are excluded from catalogue responses and seed comparisons. Tests use temporary catalogue collections in the test database.
