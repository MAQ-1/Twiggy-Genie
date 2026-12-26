# Twiggy Genie architecture

One Next.js app on Vercel with MongoDB Atlas. Phase 8 completes the data model and release sections. This version covers how Genie thinks, remembers and orders.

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

## A model proposes. Code decides.

A model returns one structured action, such as suggest, compare or add, with the user's words. It never returns a tool result, a price or a dish ID. Code then:

1. Checks the action against a strict schema. Unreadable output changes nothing.
2. Checks it against the message. Counts and restaurants come from the text. A limit must be a number in the text, and only the user's explicit words can raise one. A dish must use words the user typed or used earlier. A reference such as "the first one" must match a numbered dish that was really shown, agree with any dish or restaurant named beside it and still be on an open menu.
3. Resolves it to dish IDs and calls the same `/mcp` tools an external assistant uses, with the user's session. There is no other route to a cart or an order.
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

## Cost and measurements

The fixed prompt comes first so providers can cache it. The price list is cached for ten minutes. Menus are not cached, because availability must be current. `genieMetrics` stores provider, reason, tokens, latency and spending per turn for 30 days, without messages or accounts. Run `npm run metrics`.
