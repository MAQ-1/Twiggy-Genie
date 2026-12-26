# Phase 7.7 · Hybrid conversational agent

[Tracker](README.md) · Before release · ui-polish, uncommitted Phase 7.6 working tree on 49edb70.

## Entry checks

- [x] Verify [Phase 7.6 evidence](07-6-conversational-replies.md#record) and repeat its checks. Its pending live model check moves here, as the user approved.

2026-12-26 IST · Windows, Node 24.24.0, Atlas. Lint, types, 89/89 tests with VERIFY_ATLAS=1, the Delhi replay and build passed.

## Audit

- One model call turns a message into an intent. Code resolves it and runs MCP tools. That stays, because it keeps every cart change and order out of the model's hands.
- The model never sees earlier messages, so "with chicken" after "biryani" and "go back to the first one" fail.
- The brief allows any LLM with tool calling and names Groq. PRD §6 named only AICredits, so it changes.
- This Groq key allows 100 requests a day and 8,000 tokens a minute. Live checks have to be rationed.

## Plan

1. **Regression baseline.** The 89 tests and the 250 benchmark cases, unchanged.
2. **Memory.** Per login session in MongoDB: recent exchanges, every dish shown in order, the first request and the current search. Diets, allergies, limits and the cart are always read from their own records.
3. **Groq.** `server/llm.ts` holds both providers, settings, the ledger and usage. Same action schema for both.
4. **Routing.** Rules first, then Groq. The paid model takes complex group requests and Groq failures, within per-turn, daily and ₹50 limits.
5. **Replies.** The model writes the conversational part. Code writes every price, dish and safety fact. New: compare, explain, show again, recall and group plans.
6. **Cost.** Stable prompt prefix, bounded context, cached price list, metrics without message text.
7. **Verification.** Mocked tests first, then a few live chats, then the benchmark. An independent subagent reviews the code.

## Exit checks

- [x] VERIFY_ATLAS=1 checks pass
- [x] Mocked multi-turn, routing, fallback and memory tests pass
- [x] Live Groq chats pass
- [x] The 250 benchmark cases show no unexplained regression against 249 (Luna) and 245 (Nano)
- [x] No unapproved order, no restricted dish in a cart, no duplicate change on fallback

## Record

2026-12-26 IST · Windows, Node 24.24.0, Atlas test database, uncommitted working tree on 49edb70. See [how it works](../ARCHITECTURE.md).

**Mocked, no spending.** Lint, types, build, 132/132 tests with none skipped and the Delhi replay passed on the final code. The parts ran side by side rather than through npm run check.

**Benchmark.** 267 cases, made of the 250 and 17 newer ones. No expectation was changed.

| Cases | First live attempt | Final code |
|---|---:|---|
| No model needed | 169 of 169 | 169 of 169 |
| Groq gpt-oss-20b | 45 of 50 | See below |
| Paid gpt-5.4-nano | 45 of 48 | See below |

- The 98 model cases ran once each, split between the providers. Neither model has run the whole set, so this is not a like-for-like score against Luna or Nano.
- All eight misses led to general fixes. Seven then passed a live retest. "Remove pizza" missed its retest in a new way, was fixed again and has only been checked with that recorded answer.
- The recorded real answers were then replayed through the final code, and 98 of 98 passed. This shows the code handles those answers. It does not show how often a model gives them.
- The first Groq run hit the per-minute token limit, so 41 of its 63 cases were run again.

**Live measurements.**

| | Groq | Paid nano |
|---|---:|---:|
| Benchmark calls | 55 | 53 |
| Average tokens in and out | 1,315 and 86 | 1,192 and 45 |
| Provider time | 350 to 620 ms in the first chats | not separated |
| Whole reply, median and p95 | not reliable, the harness waits for the rate limit | 2.4 s and 4.8 s |
| Cost per call | ₹0, about $0.00025 at list price | about ₹0.032 |

- The paid call costs twice the Phase 7.6 one, about ₹0.016, because the prompt and schema are longer. The saving comes from Groq taking ordinary messages, not from cheaper paid calls.
- The test ledger moved from ₹45.53 to ₹49.13. At most ₹3.6 was spent, and about ₹0.6 of that is reservations for calls that were blocked. The app ledger moved from ₹4.19 to ₹4.23.

**Memory on and off.** The same three chats ran on the paid model both ways, once each. Without memory, "which one of those two was cheaper?" showed an unrelated dosa, "go back to the first one" showed the second dish and "what did I ask for initially?" was forgotten. With memory all three were right, for about 160 more input tokens a call.

**Independent review.** A separate agent read the code and drove it with scripted model answers. It found no way to an unapproved order, a duplicate change or a restricted dish in the cart. It found 12 defects, all fixed. The serious ones now have tests:

- Hindi script could lose a diet or allergy and slip past the reply filter.
- A reference could override the dish or restaurant named beside it.
- A group plan ignored the dish asked for.
- A number mentioned in passing could raise a price limit.
- A stalled price list blocked the Groq fallback. This one is fixed but has no test.

**Limits.**

- This Groq key allows 100 requests a day and 8,000 tokens a minute, about five or six calls a minute. After that messages use the paid model, up to 100 a day.
- The reply filter only knows menu dishes. A question could still mention a food no menu has, such as khichdi. Offers phrased as "how about" or "try" are dropped.
- From Hindi script, the model can guess a dish the user never named. Genie then says it has no match for it.
- `scripts/eval.ts` recognises only Genie's fixed clarifying questions. Questions the model writes may be scored wrongly. Review this before the next eval run.
- `npm run metrics -- --test` mixes in mocked calls. Its figures mean something only on the app database.
- Not run: npm run eval, a browser check, MCP Inspector, the paid model used in production (.env.example names Luna, local uses Nano). Not committed or deployed.

## Several dishes at once

2026-12-26 · Complete locally · Windows, Node 24.24.0, 49edb70 plus working tree.

The user asked for 2-3 more sweet dishes and got one. Every search ended in a single suggestion. `wantsSeveral` in `server/replies.ts` now reads the count and `server/genie.ts` lists that many, up to five. Dishes already shown are left out. Diet, allergy, price and time checks are unchanged, and nothing is added until the user picks one.

- Entry: 132/132 tests with `VERIFY_ATLAS=1`.
- Exit: lint, types, build, Delhi replay and 136/136 tests with `VERIFY_ATLAS=1`.
- Not run: a live model check, the benchmark, `npm run eval` or a browser check.

## Muse as the main model

2026-12-26 IST · Complete locally · Windows, Node 20.19.3, polish/ui working tree on c35450c.

The user chose `meta/muse-ember-1.1` at minimal effort as the main model, with Groq as the backup. This replaces the Groq-first routing above.

- **Effort.** At its default effort Muse failed 6 of 6 calls. It spent 510 of 512 output tokens on reasoning. `server/llm.ts` now sends minimal effort to Muse models and allows 1,024 output tokens.
- **Chat.** Asking for the menu of a restaurant that can't take orders now offers an alternative. A dessert request in a city with no desserts says so and offers a safe dish within the limit.
- **Eval runner.** It accepts plans for several people, reads Genie's reply to an expired preview and recognises questions in the model's own words. No expectation in `intents.json` changed.
- **Tests.** `npm test` names each file, because Node 20 on Windows ran none. Mocked calls use temporary ledger and limit records, so the suite no longer fills the test allowance.

Checks: 141/141 tests with `VERIFY_ATLAS=1`, lint, types and build. `npm run eval` passed 36/40 and 16/16 with zero violations. The four misses (5, 15, 29, 34) need dishes their cities don't have. In live chats "peanuts make me swell up" and "I get hives from prawns" were saved as allergies, once each. Groq may still miss them when it stands in.

Not run: Node 24, a browser check of live chat, a side-by-side benchmark with Groq, the live site. The code is on main as d958927.
