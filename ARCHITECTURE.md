# Twiggy Genie architecture

One Next.js app on Vercel with MongoDB Atlas. It has three parts: the commerce core, the MCP server and Genie, Twiggy's own chat.

[Commerce core](#commerce-core) · [MCP server](#mcp-server) · [Order flow](#order-flow) · [Guardrails](#why-the-guardrails-cant-be-bypassed) · [Genie](#a-model-proposes-code-decides) · [Order status](#live-order-status) · [Memory](#memory) · [Accounts](#accounts-and-access) · [Data model](#data-model) · [Deployment](#deployment-and-release)

```mermaid
flowchart TD
  U[Browser chat] --> R["/api/genie"]
  X[External AI assistant] --> M
  R --> T["turn() in server/genie.ts"]
  T -->|clear message| D[Rules, no model]
  T -->|anything else| C[Context: verified state + memory]
  C --> L["think() in server/llm.ts"]
  L -->|default| P[Muse Ember 1.1 on AICredits]
  L -->|Muse failed or out of funds| G[Groq gpt-oss-20b]
  G --> V[Validate the proposed action]
  P --> V
  D --> E[Resolve to dish IDs, limits and quantities]
  V --> E
  E --> M["MCP server, eight tools"]
  M --> S[Commerce services and guardrails]
  S --> A[(Atlas)]
  T <-->|turns, search, offers| A
```

## Commerce core

`server/` holds the rules, and nothing in it depends on the model or the page.

| Concern | How it works | Code |
|---|---|---|
| Search | City, cuisine, veg type, spice, price, rating and delivery time all apply together. Open restaurants only, unless a caller asks for closed ones | [search.ts](server/search.ts) |
| Delivery time | Preparation minutes + 3 minutes per straight-line kilometre. A cart uses its slowest dish and one trip. Without saved coordinates, the distance is measured from a fixed city centre | [search.ts](server/search.ts) |
| Cart | One restaurant per cart. Each successful edit raises `revision`. A refused edit changes nothing | [cart.ts](server/cart.ts) |
| Closed restaurants | `is_open` alone decides. Checked when a dish is added, at preview and at placement | [cart.ts](server/cart.ts) |
| Checkout | Preview, approval, placement, tracking and cancellation | [checkout.ts](server/checkout.ts) |

There are no separate REST routes for search, carts or orders. Clients use the tools at `/mcp`.

## MCP server

`POST /mcp` speaks Streamable HTTP through the official TypeScript SDK. It is stateless: each request authenticates its bearer token and gets its own server object, so any Vercel instance can answer.

- Zod schemas validate every input and output and are published as the tools' JSON Schemas.
- The owner comes from the token. No tool accepts a user ID.
- A refusal returns `isError` with a `reason` code and a `message`. Validation errors name the field but never repeat what was sent.
- Each account may send 240 requests a minute. Requests from another website's origin are refused.
- Genie calls the same handler inside the server process, with a one-time credential tied to the user's browser session. It skips the network and the 240-request limit, and a turn may make at most eight tool calls.

The tools are listed in the [README](README.md#tools), and their exact behaviour is in the [contract](docs/contract.md).

### User guide

`/docs/mcp` is a static Fumadocs site, written in `content/docs/mcp`. `server/tool-list.ts` asks the real MCP handler for its tools at build time, so the reference and `/llms.txt` show the same schemas clients receive. `app/(site)` and `app/docs` have separate root layouts, so their styles never mix.

Each tool also carries annotations such as `readOnlyHint`. They only help a client decide when to ask the user. The checks in the commerce core don't depend on them.

## Order flow

```mermaid
flowchart TD
  A["preview_order"] --> B["Confirmation ID, valid for ten minutes"]
  B --> C{"Approved?"}
  C -->|no| X["Refused or declined. No order"]
  C -->|yes| D["place_order opens a transaction"]
  D --> E{"Same cart, rules, menu and price as the preview?"}
  E -->|no| S["Refused as stale. Preview again"]
  E -->|yes| F{"Above ₹2,000 and first approval?"}
  F -->|yes| G["No order. New ID for a second approval"]
  G --> C
  F -->|no| H["Delete the ID, empty the cart, save one order"]
```

1. **Preview.** The server prices the cart, checks every rule and saves a snapshot under a random ID. The ID belongs to one user.
2. **Approval.** How consent is recorded depends on the account:

   | Client | Approval |
   |---|---|
   | Genie | The user's "yes" or Confirm button, recorded under their browser session |
   | Outside assistant, personal token | The user approves the ID in **Review checkout** on Twiggy. The token alone can't approve |
   | Test token from `/api/eval/token` | The ID is enough when the preview has no warnings. Otherwise the client must send `evaluation` |

3. **Placement.** One Atlas transaction builds the snapshot again and compares it with the preview. It then deletes the ID, empties the cart and saves the order. If any step fails, none of them happen.
4. **Second confirmation.** Above ₹2,000 the first approval creates no order. It returns a new ID with the original expiry, which needs its own approval.
5. **Retry.** A used ID can't order again. It returns `already_placed` with the order ID.

A successful order clears the user's one-off price and time limits. Diet, allergies and the default budget stay. An order can be cancelled for the first 45 seconds, before preparation starts.

## Why the guardrails can't be bypassed

- **One gate.** Adding, previewing and placing all run the same `quote` function. It reads dishes, prices and allergens from Atlas and never from the caller. Genie, outside assistants and the cart buttons all pass through it.
- **Checked again at the end.** A restriction, price or menu that changes after the preview makes placement fail as `stale`. Placement also writes to the account, restaurant and dish records, so a simultaneous change conflicts with it.
- **Rules only tighten.** Chat and MCP can add diets and allergies. Only the signed-in profile can remove them. An allergen Twiggy can't check stops ordering.
- **Hidden instructions never arrive.** Seeding drops restaurant descriptions, so they are not in the database, tool results or prompts. Restaurant and dish names must match a known pattern.
- **Tested without a model.** The safety tests call the services and tools directly. The [README](README.md#guardrails) links each rule to its test.

Some things code can't guarantee. Twiggy can't enforce an allergy that an outside assistant never passes on. An outside assistant can replace a price or time limit, although the user still has to approve the total. A test token trusts its client, so it doesn't prove that a person agreed.

## A model proposes. Code decides.

A model returns one structured action, such as suggest, compare or add, with the user's words. It never returns a tool result, a price or a dish ID. Code then:

1. Checks the action against a strict schema. Unreadable output changes nothing.
2. Checks it against the message. Counts and restaurants come from the text. A limit must be a number in the text, and only the user's explicit words can raise one. A dish must use words the user typed or used earlier. A reference such as "the first one" must match a numbered dish that was really shown, agree with any dish or restaurant named beside it and still be on an open menu.
3. Resolves it to dish IDs and calls the same `/mcp` tools an external assistant uses, with the user's session. Every cart and order change goes through them. Two things don't: recording the user's approval, and reading past orders and live status for the page and chat.
4. Writes every price, dish, comparison and explanation from the tool result. The model writes only the conversational sentence. `chatReply` drops it if it contains a number, a menu dish not yet shown, a safety claim, a completed action or any script other than Latin. It is a word filter, so an unusual phrasing or an off-menu food name could get past it. That would only be text.

Diet, allergen, budget, availability, revision and confirmation checks run inside the commerce services, so no model or client can skip them.

## Which path answers

| Message | Path | Model calls |
|---|---|---:|
| Buttons, cart, tracking, quantities, yes or no, checkout, a menu name | Rules | 0 |
| Everything else: conversation, follow-ups, Hinglish, references, groups | Muse | 1 |
| Muse fails, is unreadable or its funds run out | Muse, then Groq | 2 at most |

- `MAX_LLM_CALLS_PER_TURN` counts retries and fallbacks. A fallback happens before any tool changes anything, so it can't repeat a change.
- After a rate limit, Groq is paused for every server instance until the time it gave. Paid calls stop at the ₹50 ledger, and each account has 60 model turns a day. Setting `PRIMARY_LLM_PROVIDER=groq` puts Groq first, sends only complex requests and Groq failures to the paid model and caps those at 100 a day. With no provider left, Genie says it is busy and rules keep working.
- Muse is sent `reasoning_effort: "minimal"`. At its default effort it spent the whole output limit on reasoning and never returned an action.
- The paid ledger reserves the most a call can cost before sending it, then settles to reported tokens. It is never reset.

## Live order status

- There is no separate simulator process. The stored placement time decides the status, so it stays correct across server instances and restarts.
- `server/order-events.ts` reads the user's orders, sends what changed and wakes for the next scheduled change. Every three seconds it also looks for cancellations and orders made elsewhere.
- The page never moves a status backwards. Each order has one card in a chat. The delivery note is added to that chat once and saved with it in the browser.
- Before each message is interpreted, Genie loads the user's orders. A model sees the restaurant, items, status and short number of the active and last closed order, never the full order ID.

## Memory

| Layer | Where | Kept |
|---|---|---|
| Last three exchanges | `genieTurns` | In the context while under two hours old |
| Current search, suggestion, listed options, waiting change, plan, open question, language | `genie`, one row per account | Two hours, or ten minutes for a suggestion |
| Older exchanges and every dish shown, in order | `genieTurns` | Seven days, deleted by a TTL index |
| Diet, allergies, limits, cart, orders | Their own collections | Memory never holds or changes these |

- Older turns are found by word overlap and words such as "earlier" or "pehle". This needs no model call or vector store.
- The context starts with active rules, the cart and the current search. If `MAX_CONTEXT_TOKENS` is reached, old chat is dropped first and rules never are.
- Memory belongs to one chat in one login. The browser sends a chat ID, and the server stores turns under the login and that ID. A new chat starts with none of the old one's context, and going back to a chat restores it. Signing in again deletes every earlier chat. "Forget this chat" deletes them at once.
- The browser keeps the messages it shows in `localStorage` until logout. They are only for display and never go to the model. Saved messages hold no delivery address and no confirmation ID, and neither do the remembered replies in `genieTurns`. After ten minutes away it starts a new chat and offers the old one back for the rest of that day.

## Accounts and access

- **Passwords** are hashed with Argon2id and a random salt.
- **Browser sessions** last seven days in an `HttpOnly`, `Secure`, `SameSite=Strict` cookie. Signing in again ends the previous session.
- **MCP tokens** are 256-bit random values, separate from the browser session. A user has one at a time and can replace or revoke it.
- Atlas stores only SHA-256 digests of sessions and tokens.
- **Isolation.** Carts are stored under the owner's account ID. Previews and orders are always looked up by ID and owner together, so another user's ID behaves like one that doesn't exist.
- **Test accounts** have `kind: "eval"`, set by the server when they are created. They can't sign in or become regular accounts.
- Sign-up and login allow 15 attempts a minute per address, and test tokens allow 60. Browser requests that change data must come from Twiggy's own page.

## Data model

All state is in MongoDB Atlas. The [README](README.md#api-reference-and-data-model) has the entity diagram.

| Collection | Main fields | Indexes besides `_id` | Expires |
|---|---|---|---|
| `restaurants` | `id`, `city`, `cuisine`, `rating`, `lat`, `lng`, `is_open` | `id` unique, `city + cuisine + is_open` | No |
| `dishes` | `id`, `restaurant_id`, `veg_type`, `jain_friendly`, `allergens`, `spice_level`, `price`, `prep_minutes` | `id` unique, `restaurant_id` | No |
| `accounts` | `kind`, `email`, `password`, `session`, `tokenDigest`, `profile`, `rules`, `version` | `email`, `session.digest` and `tokenDigest`, each unique | No |
| `carts` | `_id` is the account ID, `revision`, `restaurantId`, `lines` | None | No |
| `previews` | `_id` is the confirmation ID, `owner`, `checkoutKey`, `snapshot`, `stage`, `approved` | `owner + expires` | Ten minutes |
| `orders` | `_id`, `owner`, `snapshot`, `placed`, `cancelled`, `confirmationId` | `owner + placed` | No |
| `genie` | `_id` is the account ID, current search, suggestion and pending confirmation | None | Row stays. Its contents go stale as described in [Memory](#memory) |
| `genieTurns` | `owner`, `session`, message, reply and dishes shown | `owner + session + at` | Seven days |
| `genieMetrics` | Provider, tokens, latency and cost per turn | None | 30 days |
| `identityRates` | Request count per minute | None | About two minutes |
| `aiAllowance`, `aiStatus` | Model spending, Groq pause | None | No |

Collections that expire also have a TTL index on `expires`. Atlas deletes expired rows with a short delay, so checkout checks a preview's expiry itself.

- `revision` changes with the cart and `version` with the profile or rules. A preview is valid only while both match.
- An order keeps its full snapshot, so later menu changes don't alter past orders.

## Cost and measurements

The fixed prompt comes first so providers can cache it. The price list is cached for ten minutes. Menus are not cached, because availability must be current. `genieMetrics` stores provider, reason, tokens, latency and spending per turn for 30 days, without messages or accounts. Run `npm run metrics`.

## Deployment and release

- Vercel builds `main` and runs the app in Mumbai (`bom1`). Atlas is the only other place that holds state, so instances can start and stop freely.
- Database and model keys are server-side environment variables. Files that use them import `server-only`, which fails the build if browser code includes them.
- The app creates its own indexes. The seed script creates the catalogue's. It checks the JSON against the CSV and stops if the IDs or names differ from the original dataset.
- `npm run check` runs lint, types, tests and the production build. There is no CI service, so it is run by hand before a release. Atlas tests also need `VERIFY_ATLAS=1` and use a separate database.
- To undo a release, promote the previous deployment in Vercel. This doesn't undo data changes.
- If the model providers fail, rules still handle carts, tracking and checkout, and `/mcp` works fully. If Atlas fails, requests are refused as `unavailable`.

Setup steps are in the [README](README.md#deployment). Eval method and results are in [docs/evaluations.md](docs/evaluations.md). Known gaps are under [Known limitations](README.md#known-limitations).
