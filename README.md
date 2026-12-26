# Twiggy Genie

[Live Twiggy Genie](https://twiggy-genie-ten-lyart.vercel.app/)

The app includes Genie chat, a live cart, accounts, restrictions, catalogue search and eight authenticated MCP tools for simulated orders. Production ordering was verified with MCP Inspector client modules. See the [phase tracker](implementation-plans/README.md) and [catalogue contract](docs/contract.md#catalogue-service).

## Evaluations

On 26 December 2026 IST, `npm run eval` with `meta/muse-ember-1.1` at minimal effort passed **36/40 original tasks (90%)** and **16/16 supplemental cases** with zero observed constraint violations. Baseline cases averaged 3.575 tool calls, 11.07 seconds and an estimated ₹0.018892. The full 56-case run used an estimated ₹0.776800. Provider invoice totals are unknown. The run disables the Groq backup, so every model answer is Muse's own.

The [first report](docs/phase7-evaluations.md) recorded 16/40, and `openai/gpt-6-luna` later reached the same 36/40. The four remaining misses involved unavailable dishes. Three requests could not reach checkout, and one had no compatible alternative under the price limit. Phase 7.2 tested the updated local agent against deployed tools. Site deployment remains pending.

Run `npm run eval -- --dry-run` first. It prints the plan and the maximum cost without using the database, the network or a model. For a paid run use `npm run eval -- --deployed <commit>`, naming the commit the deployed site runs. It refuses to start when the working tree has changes, unless you add `--trial`, which never replaces the published report.

A paid run needs Node 24, Git, the extracted dataset, AICredits configuration and access to the seeded production Atlas database. It incurs model charges and creates temporary accounts and simulated orders. It runs the local Genie code against the deployed [MCP endpoint](https://twiggy-genie-ten-lyart.vercel.app/mcp). Each case uses its own account. The runner inspects and removes its fixtures, leaving shared usage and expiring rate counters.

The command writes [machine-readable results](docs/eval-results.json) after a complete run. Incomplete checkpoints stay in `docs/eval-results.partial.json`. See the [recorded per-case report](docs/evaluations.md) for scoring, missing targets, failed expectations, costs and latency. Run `npm run check` to reconcile the saved totals and test the scorer offline.

## Local development

Use Node 24 and npm. Run `npm ci`, then `npm run dev` and open http://localhost:3000. Run `npm run check` for lint, type generation, TypeScript, tests and production build. These commands require no database or model keys.

## Genie

Copy the model settings from `.env.example` into .env.local and the deployment environment. Set `GROQ_API_KEY` and `AICREDITS_API_KEY`. The other settings are optional, and an invalid one is reported by name when the server starts. Muse Ember 1.1 on AICredits answers at minimal reasoning effort, and Groq stands in when it fails. Clear messages use no model. See [how Genie works](ARCHITECTURE.md).

The paid model reserves funds in Atlas before each call. The shared ₹50 allowance includes failed requests with unknown usage. Groq limits each key by requests a day and tokens a minute. When neither can answer, Genie says so, and simple messages, the cart, checkout and MCP keep working.

Sign in and ask for a dish. When Genie offers a single dish and invites you to add it, “yes” or “add that to my cart” adds one. The offer applies to the next reply, expires after ten minutes and requires an unchanged cart. Say “preview” to review the cart before ordering. Genie displays each tool step, the cart total and delivery estimate. The cart refreshes on focus and every five seconds while visible. To approve a displayed preview, reply with a fresh “yes” or “haan”. Any warning is included in that approval. Totals over ₹2,000 require a separate second reply. A different message ends the pending approval.

Run `npm run test:conversation` with the seeded test database to replay the Delhi chat through the local API. The command disables model access, creates a temporary account, verifies cart and checkout state and removes the fixture.

Genie remembers the conversation for the current login, so "with chicken", "go back to the first one" and "pehle wala dikhao" work, even after a refresh. Say "forget this chat" to clear it. Your cart and food restrictions stay.

Reopen Genie within ten minutes and the chat is as you left it. After that it starts afresh and shows one card: your cart, the previous chat or your last order. The previous chat is offered until the end of the day. An order on its way has a live card above the chat. Order Again checks today's menu, prices and your restrictions, then fills the cart. You still confirm before anything is ordered.

Tap the mic in the Genie window to speak instead of typing. The message is sent when you stop talking. The stop button discards it. Voice uses the browser's own speech recognition, so Chrome sends the audio to Google and other browsers may use their own service. Twiggy receives only the text. Browsers without speech recognition show no mic button. Recognition is set to Indian English.

Only the server selects tool calls and renders validated results. The model proposes an action and writes a short conversational reply. The server drops any reply that states a price, an unknown dish, food safety or an action. A turn has a 30-second deadline, at most eight distinct tool calls and two model calls, including any fallback. Each account has 60 model turns a day. The shared aiAllowance record uses integer micro-rupees. The app adds 10% to catalogue prices, rounds up per token and reconciles reported token counts. Interrupted calls keep their full reservation. The ledger measures conservative usage in this app and cannot see unrelated spending on the same key. Run `npm run metrics` for calls, tokens, latency and cost by provider.

## Accounts

Use Node 24.7 or later in the 24.x line for built-in Argon2id. Configure Atlas before signing in. The account service needs permission to create indexes. With VERIFY_ATLAS=1 the test suite creates temporary accounts in the test database, removes them after the test, and leaves short-lived rate counters to expire.

The home page leads to restaurants, menus, checkout and order tracking. Genie opens from the button in the corner of every screen and shares the same cart.

At /, create an account with your delivery address, diet, allergens and budget. You can enter coordinates for delivery estimates. Sign-in replaces the previous seven-day browser session. Under Personal MCP token, generate and copy the token immediately. Leaving the page or saving settings hides the token. Regenerate or revoke it there. Logging out only ends browser access.

For an isolated simulated account, POST JSON to /api/eval/token with Content-Type application/json.

```json
{"diet":"veg","allergens":["nuts"],"city":"Mumbai","budget":500}
```

Budget defaults to 500 and allergens to none. An error names the field to fix.

Each successful request returns only `{"token":"…"}`. Keep it private. Use the token only with the matching Twiggy environment.

## MCP orderingZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZ

Connect a Streamable HTTP client to `http://localhost:3000/mcp` locally. Set the private header `Authorization: Bearer <token>` for each request. Never include credentials in chat, URLs or committed client settings. The production endpoint is `https://twiggy-genie-ten-lyart.vercel.app/mcp`. Browser requests must come from the same origin.

1. Use `search_restaurants` and `get_menu` for restaurant and dish IDs. Send stated restrictions immediately. For example, `view_cart` with `{"restrictions":{"allergens":["nuts"],"price":{"value":600,"inclusive":false}}}` excludes nuts and requires a total under ₹600. Search filters alone apply only to that search.
2. Call `add_to_cart` with `{"dishId":"D2114","quantity":2}` to set a quantity. To remove or swap, send `edit`, such as `{"edit":{"operation":"remove","dishId":"D2114"}}`. The `replace` operation empties the cart and sets one dish in a single step. To change several dishes at once, send `{"edit":{"operation":"set_many","lines":[{"dishId":"D2114","quantity":2},{"dishId":"D2118","quantity":1}]}}`. Either every dish is set or the cart stays as it was. Add `"clear":true` to start from an empty cart. Add the `revision` from `view_cart` to refuse the edit if the cart changed meanwhile. Set replaces the quantity. Remove takes a dish ID or "all". Swap takes a dish ID, replacement ID and quantity.
3. Send the latest revision to `preview_order`. Show the items, total, ETA, address and warnings. Signed-in users enter the confirmation ID in **Review checkout** and approve there. Call `place_order` with only that confirmation ID. Simulated eval clients also call it with only the confirmation ID when the preview has no warnings. To accept a warning or to decline, they add `evaluation` with the returned stage, accept and acceptBudget.
4. Above ₹2,000, `confirm_again` requires another decision with the new confirmation ID. Both stages expire ten minutes after preview. If a placement response is lost, retry it. `already_placed` returns the order ID for `track_order`. Use `cancel_order` only when requested before preparation starts at 45 seconds.

Read tool data from `structuredContent.result`. On refusal, show its message and use its reason to decide what to do next. See the [consent and safety contract](docs/contract.md#checkout-consent-and-safety).

## Atlas and seed

Copy `.env.example` to `.env.local`. Set the Atlas SRV URI and separate app and test database names. Configure the same server variables in Vercel for the intended environment. Keep credentials out of public variables and logs. AICredits credentials are required for natural-language inference. Automated checks mock the provider.

- `npm run db:check` pings Atlas and checks read access to both databases.
- Extract the [organizer dataset](https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797832421911-twiggy_genie_v1.zip) into `1797832421911-twiggy_genie_v1/twiggy_genie_v1/` so that the JSON files are directly inside that directory. The raw files are excluded from Git and deployment. Seed Atlas locally.
- `npm run seed -- --dry-run` validates the JSON and CSV, including audited names, field ranges, counts and references without connecting.
- `npm run seed -- --test` targets the test database. `npm run seed` targets the app database. Each creates unique ID indexes and replaces or inserts matching restaurant and dish documents. Neither clears unrelated documents or reads eval expectations.
- Each seed verifies the entire stored catalogue against the sanitized import. Extra rows fail verification. With the dataset extracted, `npm run check` includes raw-file comparisons. Set `VERIFY_ATLAS=1` to repeat them against the seeded app database. Without the dataset the offline suite skips the raw-file test.
