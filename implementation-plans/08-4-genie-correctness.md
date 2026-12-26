# Phase 8.4 · Genie correctness

[Tracker](README.md) · [Phase 8 overview](08-0-overview.md) · P1 · Covers F13–F15, V13–V15

Labels: **Fix** confirmed defect · **Build** missing functionality · **Verify** exists, unproven here · **Regress** exists, protect it · **Docs** documentation or configuration · **External** needs access or approval · **Optional**.

## 1. Name and status

Genie intelligence and conversational correctness. **Pending.** Nothing here is implemented.

## 2. Objective

Genie's suggestions meet every condition the user gave, or it says which one can't be met. References such as "the second one" and "make it two" land on the right dish across a long chat.

## 3. Current behaviour

- The dish search in `server/genie.ts:1359–1560` builds `safe` dishes from diet, allergens, price and time, then applies name, cuisine and spice in `match`.
- When nothing matches, it says so and offers the best of `safe` as "a different option" (1476–1501).
- Short replies are read by rules in `server/replies.ts` and `server/statements.ts`. Others go to one model call. Code resolves the dish.
- Memory gives the model recent exchanges, shown dishes and active rules.
- If the main model fails, Groq is tried within a limit of two calls per turn.

## 4. Confirmed problems and evidence

| ID | Problem | Evidence |
|---|---|---|
| F13 | "Under N minutes" is judged on rounded time in Genie and on the menu page, but on exact time in commerce | `within(d.etaMinutes, …)` at `server/genie.ts:980,1065,1366` and in `app/page.tsx`. `quote` uses raw `eta`. For "under 30 minutes" from the city centre, this hides 15 dishes in Bengaluru, 29 in Mumbai, 18 in Delhi, 8 in Hyderabad, 17 in Pune and 22 in Chennai before other filters. The contract says unrounded |
| F14 | The no-match fallback forgets spice | `candidates` comes from `safe`, which has no spice test. "Something spicy" can be answered with a mild dish, and a failed "less spicy" swap can offer one that isn't milder. The reply doesn't say that spice was the condition dropped |
| F15 | "Swap it for something less spicy" moves one portion, while a swap to a named dish moves all of them | `quantity: input.quantity ?? 1` at line 1506, against `quantity: old.quantity` at 1381 |

F14 and F15 were found by reading and need failing tests first. F13's counts were computed offline from the dataset.

"Up to N minutes" is unaffected by F13: rounding up never crosses a whole-minute inclusive limit.

**Unverified.** These helper gaps leave the phrase to the model, so test them in a full chat before changing anything: "Replace it with something less spicy", "Actually, show me something cheaper", "Add that one instead", "Preview my order", "my usual". Each returned no rule-based match offline.

## 5. Challenge requirements

M4 "Multi-turn ('make it two', 'swap the paneer for something less spicy')", one clarifying question, preview then yes. The brief's own example combines spice, price, time, allergen and diet. PRD R6: "When nothing matches, Genie says so and offers the closest permitted alternative."

## 6. Expected behaviour

- The five-condition request returns a dish meeting all five wherever one exists. Counts from the city centre: Bengaluru 4, Mumbai 6, Delhi 15, Hyderabad 4, Pune 8, Chennai 6.
- With no match, Genie names the condition that failed and offers the closest dish. Diet, allergens and stated price or time limits are never relaxed. Spice may be, but only when stated in the reply.
- A milder swap offers only milder dishes. If none exist, the cart stays as it is.
- A swap with no count moves the whole line. "Swap one" moves one (Mohan step 5).
- A missing dish, such as pizza (there are none in the dataset), is named as unavailable. Nothing is invented.

## 7. Root cause

- F13: MCP returns whole minutes, and Genie applies a strict comparison to a rounded-up number.
- F14: spice is treated as a search word, not a condition.
- F15: the generic path was written for "swap one" and its default was never aligned with the named path.

## 8. Files and functions

- `server/genie.ts`: `allowed` (1362), `suits` and `match` (1398–1412), no-match branch (1442–1505), swap return (1506), `reorder` time check (1065), `planMeal` filter (980)
- `server/policy.ts`: `within`. `app/page.tsx`: the time warning
- `server/replies.ts`, `server/request.ts`, `server/conversation.ts`: only if section 11 finds a real failure
- `server/llm.ts`: read only
- Tests: `tests/turns.test.ts`, `tests/multiturn.test.ts`, `tests/request.test.ts`, `tests/llm.test.ts`

## 9. Implementation strategy

1. **Time.** Add one helper for displayed minutes: for "under N", accept rounded minutes up to N. This equals the exact comparison except at exactly N minutes, which commerce still refuses. Use it in Genie and the menu page. The MCP output stays the same.
2. **Fallback.** Carry the spice wish into the fallback. Look first for dishes that keep it, then without it. State the dropped condition in one short sentence. For a swap, only offer dishes that satisfy the comparison, and keep accepting it as a *swap*, not an add.
3. **Swap count.** Use the stated number, otherwise the whole line. This is Q3 in [the overview](08-0-overview.md#decisions-needed-from-you).
4. **Conversations.** Write the two chats in section 14 as tests, with the model's answers scripted. Fix only what fails, in the smallest place.
5. **Fallback providers.** Existing `llm` tests cover routing. Add turn-level checks that a provider failure never repeats or loses a cart change.

## 10. Dependencies and prerequisites

[8.1](08-1-safety-capture.md) for limits, [8.3](08-3-cart-transactions.md) for swaps and plans. Q3 answered.

## 11. Checklist

- [ ] **Verify** · Entry conditions in section 19
- [ ] **Fix** · F13 exact meaning of "under N minutes"
- [ ] **Fix** · F14 keep or name the spice condition, milder swaps only offer milder
- [ ] **Fix** · F15 one rule for swap quantity
- [ ] **Verify** · V13 five-condition request in all six cities, and with an impossible time
- [ ] **Verify** · V14 the ten-turn chat with real dishes, and the audit's pizza version as a negative test
- [ ] **Verify** · V15 provider fallback, both providers down, and spent allowance at turn level
- [ ] **Regress** · Vague requests get one question, clear requests get none
- [ ] **Regress** · Similar food never replaces a missing dish without being named as different

## 12. Edge cases and failures

- "Under 30 minutes" with a dish at 29.2 and one at exactly 30.
- A cart dish with spice 0: nothing is milder.
- "Make it two" with an empty cart, with two dishes, and after a swap.
- "The second one" after a new search, after ten minutes, and when only one dish was shown.
- "Something cheaper" compares with the dish on screen, else the cart dish.
- Both models down: menu names, cart, checkout and tracking still work.
- A model that names a dish the user never mentioned.

## 13. Unit tests

The time helper at 29.2, 30 and 30.1 for "under 30" and "up to 30". Spice-aware fallback ordering with small fixtures. Swap quantity with 1, 2 and a stated count.

## 14. Integration tests

With `VERIFY_ATLAS=1` and scripted model answers. After each message, check dish IDs, quantities, total, spice and order count.

1. *Real dishes.* Show three vegetarian South Indian dishes → add the second one → make it two → replace it with something less spicy → show me something cheaper → add that one instead → preview my order → no, wait → remove one → yes. **Zero orders.**
2. *Pizza.* The audit's version starting with "Show me three vegetarian pizzas". Genie says there are none, and "add the second one" adds only a dish it actually listed.
3. *Five conditions* in each city, then with "in 5 minutes". The second case names time as the reason and relaxes nothing.
4. *Provider faults* before a cart change: one change at most, and a clear message.

## 15. Regression tests

All of `turns`, `multiturn`, `request`, `replies`, `new-cart`, `conversation`, `memory`, `llm`. The Delhi replay. Compare saved suggestions for the 40 intents only in [8.10](08-10-submission.md).

## 16. Manual verification

In the local app run Mohan steps 2 to 8 (PRD §8). Then ask for "something spicy under 5 minutes" and check that the reply names the time limit. With an approved small model budget, try ten messages from `temp/tests/cases.ts` that no rule handles.

## 17. Commands

```powershell
$env:Path = "$PWD\.local\runtime\node_modules\node\bin;$env:Path"
node --import tsx --conditions=react-server --test tests/request.test.ts tests/replies.test.ts tests/llm.test.ts
$env:VERIFY_ATLAS = "1"
node --import tsx --conditions=react-server --test tests/turns.test.ts
node --import tsx --conditions=react-server --test tests/multiturn.test.ts
# Exit
npm run lint
npm test
npm run typecheck; if ($?) { npm run build }
npm run test:conversation
```

## 18. Acceptance criteria

- Genie, the menu page and commerce agree on every time limit.
- No suggestion breaks a stated condition without saying so. Diet, allergens and stated limits are never broken.
- Both ten-turn chats end with the expected cart and zero orders.
- One question for a vague request, none for a clear one.

## 19. Entry and exit

**Entry.** 8.3 is Complete with evidence. Rerun its checks. Stop on failure.

**Exit.** Section 18 met, section 24 filled, tracker updated.

## 20. Risks and rollback

- `turn()` is one long function, so a small change can shift another path. Keep edits local and rely on the regression suites. Don't split the function in this phase.
- More precise fallbacks may offer fewer alternatives. That is right when none fit.
- Revert the commit to roll back.

## 21. Complexity and effort

High. About 40 to 60 minutes of session work, mostly tests.

## 22. External services, credentials, costs, approvals

Atlas test database. No model spending for the exit checks. The ten live messages are optional and need approval. They cost well under ₹1 at the last run's ₹0.019 per case.

## 23. Excluded

Ranking from past orders, "my usual", weather or time-based suggestions (PRD §5), new models, prompt rewrites without a failing test, splitting `turn()`.

## 24. Evidence and completion record

- Entry: _pending_
- V13–V15 results: _pending_
- Tests added and results: _pending_
- Checks not run, and why: _pending_
- Completion (date, revision, reviewer): _pending_

## 25. Next

[8.5 Frontend sync](08-5-frontend-sync.md)
