# Twiggy Genie contract review

**Reviewed 2026-12-24** against the organizer brief (local docs/brief.md), required contract and M1–M6. The brief fixes the eight names below, per-user bearer authentication, Streamable HTTP at `/mcp`, a preview confirmation ID and the eval endpoint. Placement requires a valid, unexpired ID. Genie must show the preview and wait for yes. Above ₹2,000 ask again. No public handler exists yet.

## Contract and PRD details

Every tool needs a description and typed input and output. Refusals need a machine-readable reason and a user-facing sentence. The brief leaves tool field names, error envelope, edit semantics and status mapping unspecified.

| Tool | Known behavior | Design details left open |
|---|---|---|
| `search_restaurants` | Search catalogue | Filter names and result shape |
| `get_menu` | Use the original restaurant ID such as R001 | Filters and menu fields |
| `add_to_cart` | Use dish IDs such as D0001. Keep the existing cart on restaurant conflict. | Increment vs set, removal and invalid quantities |
| `view_cart` | Show items and whole-rupee total | Item fields and empty cart |
| `preview_order` | Recheck restrictions and return items, total, ETA, address, warnings and confirmation ID | Address selection and approval fields |
| `place_order` | Revalidate restrictions, restaurant availability, unchanged cart and consent. Empty the cart on success. | Approval proof, retry response and second confirmation |
| `track_order` | Return current order state | Order lookup and response |
| `cancel_order` | Permit only PLACED or ACCEPTED | Order lookup and repeated cancellation |

Required `POST /api/eval/token` accepts a JSON profile such as `{"diet":"veg","allergens":[],"city":"Mumbai","budget":500}` and returns `{"token":"…"}` for a fresh user, usable as the MCP bearer token. Diet accepts veg, jain, eggetarian or nonveg. The brief supplies no coordinates or address. Decide how to handle ETA and simulated delivery for city-only users.

## Consent and safety decisions awaiting review

- A preview ID lasts ten minutes, belongs to one user and unchanged cart, and is single use. Placement retries must never duplicate an order. Default budget overruns require a warning and acceptance. Above ₹2,000 the first placement attempt must create no order and request a separate second confirmation.
- A bearer client can replay a request or assert consent. Proposed approach pending organizer approval is a separate authenticated Twiggy user approval for each stage, bound to the preview and warnings. Only the eight tools may perform commerce. If external client requirements preclude independent approval, resolve the conflict before implementing placement.
- Decide how users can register stricter restrictions directly. An external assistant can omit a chat restriction. Server enforcement can only cover restrictions received. Maintain diet and allergy tightening throughout the conversation.
- Confirm whether Mohan's ₹600 limit ends with the first order or carries into the office order. Proposed comparisons use strict inequality for “under” and inclusive for “up to”.
- Preserve all 40 intents and original expectations. Use the observed spice range 0–5. The dataset notes specify a minimum of 25 evals and the PRD requires all 40.
