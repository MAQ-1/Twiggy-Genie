# Phase 7.5 · Genie understanding

[Tracker](README.md) · Before release · ui-polish from 49edb70. One session at a time.

## Entry checks

- [x] Verify [Phase 7.4 evidence](07-4-review-fixes.md#session-3-record) and repeat its checks.

2026-12-25 IST · Windows, Node 24.24.0, Atlas · 49edb70. Lint, types, 58/58 tests with VERIFY_ATLAS=1, build and the Delhi replay passed.

## Why

The [behaviour benchmark](../temp/tests/record.md) found that Genie orders safely but misreads everyday messages. 150 of 250 cases were reliable.

## Decisions

Approved 2026-12-25.

- One model interprets the message. Fixed rules handle clear replies. Guardrails stay in code, and a model never approves or loosens anything.
- A signed-in user can lift a price or time limit in chat. Diets and allergens still need the profile.
- “Vegan” means vegetarian without dairy or egg. Genie says it can’t check other animal ingredients.
- When unsure, Genie asks one specific question. Removing dishes and ordering always need a clear request.

## Sessions

- [x] 1. Fix misread messages in code
- [x] 2. Handle common short replies and cart questions without the model
- [x] 3. Give the model the cart, last suggestion and last search, and ask specific questions when unsure

Exit: VERIFY_ATLAS=1 checks pass, no benchmark case that passed before fails, and the unsafe and wrong-change failures stay at zero.

## Session 1 record

2026-12-25 IST · Complete locally · ui-polish from 49edb70.

- Restaurant names are read from the text, so "Sweet Corner 85" is no longer a ₹85 limit. Zero is never a limit. "Make it 0" removes the dish.
- "Remove the limit" lifts the limit and finishes a change that was waiting for it. Remove only acts on a dish the message refers to. "Clear my cart" and similar phrases empty it.
- "Main anda nahi khata", "I don't eat meat" and "I am vegan" are recorded. Questions such as "is this vegetarian?" change nothing.
- More ways of cancelling an order work. A question, a "don't" or a waiting preview never cancels an earlier order.
- With two dishes in one message Genie adds the first and names the next. Counts above 50 are refused with a reason. Full dish names can be swapped.
- Blank or zero model fields are dropped. Reply language and checkout follow the user's text, not the model.
- Exit checks on Node 24.24.0 with VERIFY_ATLAS=1: lint, types, 70/70 tests with none skipped, build and the Delhi replay, run in parallel rather than through npm run check.
- [Benchmark](../temp/tests/record.md) on the 65 cases measured before and after: gpt-5.4-nano 30 to 54, gpt-6-luna 35 to 56. No regressions, no wrong changes and no lost restrictions in the 92 cases rerun.
- The user set the local model to openai/gpt-5.4-nano. Production, `.env.example` and the published evaluation still use openai/gpt-6-luna.
- Not run: npm run eval, the other benchmark groups and a browser check. Not committed or deployed.

## Session 2 and 3 record

2026-12-25 IST · Complete locally · same working tree as session 1. The user approved ₹5 more for testing.

- `server/replies.ts` reads whole short messages without a model: accepting a suggestion with a count, one more or one less, cart, total and time questions, checkout, bare limits, comparisons, choices from a list and greetings. None of them approve an order.
- Questions about a dish are answered only from catalogue tags. Genie says when it can't check something and suggests asking the restaurant about severe allergies.
- "Below 300" and "something else" continue the last search for ten minutes. "One more" uses the dish the last chat edit changed. Otherwise Genie names the likely dishes and asks.
- The model now sees the cart, the current suggestion and the last search. A dish the user did not type is accepted only if it is one of those.
- Unreadable model output gets "I didn't catch that, so nothing changed" instead of an error.
- Exit checks on Node 24.24.0 with VERIFY_ATLAS=1: lint, types, 81/81 tests with none skipped, build and the Delhi replay, run in parallel rather than through npm run check.
- [Benchmark](../temp/tests/record.md) on the original 250 cases: gpt-6-luna 150 to 249, gpt-5.4-nano 245. No unapproved orders.
- Many simultaneous orders at one restaurant are slow, up to 16.7 s for 18 at once. Every order was saved once. Placement code is unchanged.
- Not run: npm run eval, a browser check and MCP Inspector. Not committed or deployed.

## Session 4 record: fixes after the user's own test

2026-12-25 IST · Complete locally. The user reported that "add that" after a search made Genie ask which dish, and that "suggest me something sweet" returned another kind of dish. Both were reproduced on the session 3 code with a Delhi, nut-allergy account.

- A suggestion now lasts through questions, limits, greetings and a page refresh. This replaces the Phase 7.2 rule that it applied only to the next reply. It still ends after ten minutes, when the cart changes, or when Genie shows something else. Emptying the cart keeps it.
- After another message, a bare "ok" gets "Should I add X?" instead of adding. "Add that" with nothing current shows the last dish again and asks.
- "Add that dish", "the same one" and "wahi add kar do" are read without the model. "Add butter chicken" takes the butter chicken on screen.
- Sweet and spicy cravings are read without the model. A name such as "sweet" from the model is dropped. Desserts never fall back to another kind of food.
- "Something else" shows a different kind of dish before another version of the same one.
- Checks with VERIFY_ATLAS=1: lint, types, 84/84 tests, build and Delhi replay. All 169 benchmark cases that need no model passed. Seven Delhi chats passed on gpt-6-luna. A headless Edge check on the test database covered the refresh and the sweet chat.
- Not run: the benchmark cases that need a model, after these changes. Not committed or deployed.
