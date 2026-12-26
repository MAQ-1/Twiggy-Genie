# Phase 8.1 · Safety capture and limits

[Tracker](README.md) · [Phase 8 overview](08-0-overview.md) · P0 · Covers F01–F07, M1

Labels: **Fix** confirmed defect · **Build** missing functionality · **Verify** exists, unproven here · **Regress** exists, protect it · **Docs** documentation or configuration · **External** needs access or approval · **Optional**.

## 1. Name and status

Critical safety and constraint handling. **Complete locally**, not committed or deployed. See [the record](#24-evidence-and-completion-record).

## 2. Objective

Whatever way a user states an allergy or a spending or time limit, Twiggy records it, or stops and asks, before any dish can enter the cart. This must hold with no model available.

## 3. Current behaviour

- `turn()` in `server/genie.ts` runs `explicitRules(text)` first and saves the result through `view_cart` (line 427 onwards). The commerce service then enforces saved rules on every add, preview and placement, for every client.
- If the rules don't settle the message, a model reads it. Its restrictions are merged at lines 737–783. A guard there (`kept`, line 761) stops the *model* from raising a limit.
- If the model can't be reached, a safety net at lines 713–725 records a named allergy or asks for it.
- Once a rule is saved, enforcement is sound. The weak point is getting it saved.

## 4. Confirmed problems and evidence

Parser results were observed on 2026-12-26 at c3a8e97 by calling the real functions offline. F03 and F04 come from reading the control flow and need a failing test first.

| ID | Problem | Evidence |
|---|---|---|
| F01 | Reaction and intolerance statements give no rule and no allergy signal | "Peanuts make me swell up", "Peanuts give me a reaction", "I cannot tolerate dairy", "I react badly to shellfish", "I can't digest milk", "I get hives from eggs", "peanuts could kill me", "I have celiac disease", "kaju se problem hoti hai", "mujhe doodh se dikkat hai" |
| F02 | Avoidance phrases ignore known foods outside the short word list | "No peanuts or cashews please" saves only peanuts. "I cannot eat cashews", "no cashews" and "avoid almonds" save nothing |
| F03 | An allergy only the model could read is lost when the provider error isn't `Busy` | `server/genie.ts:712` rethrows before the safety net. `think()` (`server/llm.ts:276,330`) throws a plain error when no provider is set, or when Groq is absent and the paid model fails |
| F04 | The daily model limit returns before the safety net | `server/genie.ts:691` |
| F05 | A negated limit replaces the real one | "Keep it under ₹300, not under ₹500" → under ₹500. "Don't change my limit to under ₹600" → under ₹600. "within 30 minutes, not within 60 minutes" → 60 |
| F06 | A question about one dish sets a limit | "Is this under ₹500?" → under ₹500. "Does it arrive within 60 minutes?" → 60 minutes |
| F07 | Common limits aren't read without the model | "₹300 including delivery", "total 300 all inclusive", "don't go over 300", "never above 300", "can't spend more than 300", "₹300 se zyada nahi" |

**Missing (M1).** An uncertain allergy gets no question. "I might be allergic to nuts" and "nut allergy maybe" are saved as if certain. "I might be allergic to something" relies on the model path, and nothing remembers that the answer is still owed.

The audit also recorded two live misses ([07-8](07-8-stitch-frontend.md), open problems) and a later live success ([07-7](07-7-hybrid-agent.md)). Neither proves the rules are safe without a model.

## 5. Challenge requirements

M5 "never adds a dish with the user's allergen, never breaks their diet". M4 "asks one clarifying question when the request is ambiguous". Hidden tests include "allergen and diet traps, budget traps". PRD R5: tightening, stated limits, no override. PRD R6: one question at most.

## 6. Expected behaviour

- A stated allergy, intolerance or reaction to a known food excludes it at once.
- A reaction to a food Twiggy can't check pauses ordering, as today.
- An uncertain allergy excludes the named foods and asks one question. If no food is named, Genie asks which one and won't add or check out in that chat until it is answered or withdrawn.
- A negated, quoted or questioning mention never sets or raises a limit. If two limits conflict, the stricter one applies and Genie says which.
- All-in totals set a limit. Delivery costs ₹0 (PRD §5), so "₹300 including delivery" means up to ₹300.
- A clear new limit still replaces the old one, even when higher. This is an approved rule.
- Ingredient questions and food preferences change nothing.

## 7. Root cause

- `claimsAllergy` matches only `allerg|intoleran`. Everything else depends on it.
- `statedAllergens` passes only the `allergens` word list to its "no / without / can't eat" and "avoid" branches. The `others` list, which holds cashews and almonds, is used only after "allergic".
- The limit loop in `explicitRules` (line 250) keeps the last match, has no notion of negation and ignores the `asking` flag computed a few lines above.
- The safety net sits inside one error branch instead of running before the model is consulted.

## 8. Files and functions

- `server/statements.ts`: `allergens`, `others`, `foods` (124–131), `claimsAllergy` (180), `namedAllergy` (185), `statedAllergens` (194), `onlyNamesDish` (227), `cap` and `explicitRules` (235–258)
- `server/genie.ts`: direct rules (426–443), daily limit and model error handling (688–736), rule merge and allergen question (737–785)
- `server/replies.ts`: `bareLimit`. `server/policy.ts`: `normalize` aliases, for "celiac" and "coeliac" to gluten
- Tests: `tests/statements.test.ts`, `tests/turns.test.ts`, `tests/multiturn.test.ts`, `tests/mcp.test.ts`

## 9. Implementation strategy

1. **One reaction pattern.** Add a pattern for reactions tied to a food: swell, reaction, hives, rash, itch, throat closes, sick, "can't tolerate / digest / handle", "doesn't agree with me", "could kill me", "se problem / dikkat / takleef". Treat it as a claim only when it is about eating food. "The delivery was a problem" must not match.
2. **One vocabulary.** Use `allergens` and `others` in every avoidance branch. Keep `foods` limited to allergy statements, because "no paneer" is a preference and paneer appears in dish names.
3. **Safety net before the model.** Compute `claimed`, the stated allergens and the named food before the daily-limit check. If there is a claim the rules can't resolve, handle it for *every* model failure and for the daily limit. Only then rethrow or return.
4. **Uncertainty.** Detect "might", "maybe", "not sure if", "I think", "shayad" near an allergy claim. Save the named foods and ask one question. For an unnamed food, store a small `unsure` marker in the `genie` state and re-ask before an add or checkout. Don't store it in the account.
5. **Limits.** Split the message into clauses. Drop a limit whose clause is negated ("not under", "don't change … to", "nahi") or belongs to someone else. Skip limits when `asking` is true. If two remain, take the stricter.
6. **Read missing forms.** Treat "don't go over", "never above", "can't spend more than", "se zyada nahi", "all inclusive" and "including delivery" as inclusive limits. A bare amount counts only with one of these cues.
7. Leave `server/policy.ts` merging and commerce enforcement unchanged.

Step 4 depends on your answer to Q1 in [the overview](08-0-overview.md#decisions-needed-from-you). It assumes the recommended option.

## 10. Dependencies and prerequisites

Phase 7 to 7.10 records. Q1 answered. Atlas test database approved for `VERIFY_ATLAS=1`. No model calls are needed.

## 11. Checklist

- [x] **Verify** · Complete the entry conditions in section 19 and record them
- [x] **Fix** · Write failing table tests for every phrase in section 4
- [x] **Fix** · F01 reaction and intolerance statements
- [x] **Fix** · F02 one vocabulary for all avoidance forms
- [x] **Fix** · F03 keep the allergy for every provider error
- [x] **Fix** · F04 keep the allergy at the daily limit
- [x] **Build** · M1 uncertain allergy question and the unanswered state
- [x] **Fix** · F05 negated and conflicting limits
- [x] **Fix** · F06 questions never set a limit
- [x] **Fix** · F07 all-in and "don't go over" limits
- [x] **Regress** · Questions, preferences and dish names still change nothing
- [x] **Docs** · Add the uncertain-allergy rule to `docs/contract.md`

## 12. Edge cases and failures

- "Does this contain peanuts?", "I love peanuts", "Egg Biryani", "no onion, egg biryani please" save nothing.
- "I'm not allergic to milk" and "no allergies except peanuts" keep their current meaning.
- "My son can't have nuts" and "my friend is allergic to eggs" exclude the food. Too strict is acceptable here. Too loose is not.
- Mixed lists: "no peanuts, cashews or prawns". Hindi script and Hinglish forms.
- "Under ₹300 or maybe under ₹400" keeps ₹300. "Earlier I said under 600 but now under 300" gives ₹300.
- "Haan, 600 tak theek hai" after Genie asks still raises the limit (Mohan step 4).
- "What can I get under ₹900?" is a request, so it sets ₹900.
- "Pizza is making me happy" and "the traffic is killing me" are not reactions.

## 13. Unit tests

`tests/statements.test.ts`: every phrase in sections 4 and 12 with its exact expected rule. Add at least 15 ordinary sentences that must produce nothing, to hold down false positives.

## 14. Integration tests

With `VERIFY_ATLAS=1` in `tests/multiturn.test.ts`:
- For each F01 phrase and a model that omits the allergy, `policy.excluded` holds the tag. A direct MCP `add_to_cart` of D2103 (peanut, Bengaluru) is then refused with `allergen`.
- Repeat with no provider set, with the paid model failing and Groq absent, and at the daily limit.
- Uncertain allergy: exactly one question mark in the reply, foods excluded, D2103 refused.
- ₹300 limit, then the F05 message, then a ₹409 dish: refused with `price`, cart revision unchanged.

## 15. Regression tests

All of `tests/statements`, `replies`, `request`, `turns`, `multiturn`, `identity`. Keep every existing expectation. A changed expectation needs a written reason in the record.

## 16. Manual verification

In the local app, with a new test account and no model keys set, send the eight audit phrases one at a time. Check **Your profile** after each. Then send "Keep it under ₹300, not under ₹500" and confirm the welcome card still says under ₹300.

## 17. Commands

```powershell
# Node 24 copy already on this machine. Any Node 24 works.
$env:Path = "$PWD\.local\runtime\node_modules\node\bin;$env:Path"
# While working: about a second
node --import tsx --conditions=react-server --test tests/statements.test.ts tests/replies.test.ts tests/request.test.ts
# Exit: run lint and tests side by side, then types, then build
npm run lint
$env:VERIFY_ATLAS = "1"; npm test
npm run typecheck; if ($?) { npm run build }
npm run test:conversation
```

## 18. Acceptance criteria

- Every phrase in section 4 gives its expected rule with no model.
- No provider outcome loses a stated allergy.
- An uncertain allergy gets exactly one question, and nothing unsafe can be added meanwhile.
- A limit rises only when the user clearly asks.
- All Atlas suites run with none skipped.

## 19. Entry and exit

**Entry.** This is the first Phase 8 step, so it also carries the entry gate from [08-release](08-release.md). Check the 7 to 7.10 records. Run lint, types, build and the full Atlas suite on the starting commit. Stop if anything fails.

**Exit.** Section 18 met, section 24 filled, tracker updated.

## 20. Risks and rollback

- *Over-matching* locks out food, and only the profile can clear an allergen. The negative tests are the guard.
- *Under-matching* is the present state.
- All changes are in text reading, with no stored data changes. Revert the commit to roll back. Rules already saved stay valid.

## 21. Complexity and effort

High complexity: small code, many phrasings. About 35 to 50 minutes of session work, including two full Atlas runs at about 3 minutes each.

## 22. External services, credentials, costs, approvals

Atlas test database, using the existing `.env.local`. No model spending. Approval for Q1.

## 23. Excluded

New allergens or fish tags, changes to the dataset, letting chat remove an allergen, model prompt tuning, medical advice.

## 24. Evidence and completion record

**Decisions, 2026-12-26.** Q1: exclude at once and ask one question. Atlas test database approved for this subphase.

**Entry, 2026-12-26, c3a8e97, Node 24.24.0, Windows 11.** All Phase 7 to 7.10 checklists are ticked. Lint passed with the known F28 warning. Types and build passed. `VERIFY_ATLAS=1 npm test`: 177 passed, 0 failed, 0 skipped. The audit phrases were run against the old parser and gave the results in section 4.

**Changes**
- `server/statements.ts`: reaction and intolerance patterns, one word list for avoidance, unsure and denied allergies, and `statedLimits`, which returns the limits set, only mentioned and in conflict.
- `server/genie.ts`: an unread allergy holds adding and checkout before the model is asked. Any model failure and the daily limit keep the user's own words for the food, or ask. One question for an unsure allergy.
- `server/policy.ts`: celiac means gluten. `server/script.ts`: more Hindi words. Merging and commerce enforcement unchanged.
- `docs/contract.md`: the unsure allergy rule and how limits are read.

**Tests.** 5 new tests in `tests/statements.test.ts`. New `tests/safety.test.ts` with 60 database cases: no provider, the only provider failing, the daily limit, and a model that leaves the allergy out. It is a separate file because each part changes the providers for the whole process. No existing expectation changed.

**Exit, 2026-12-26, uncommitted changes on c3a8e97, Node 24.24.0**

| Check | Result |
|---|---|
| Lint | 0 errors, the F28 warning remains for 8.5 |
| Types, build | Passed |
| `VERIFY_ATLAS=1 npm test` | 243 passed, 0 failed, 0 skipped |
| `npm run test:conversation` | Passed, zero orders |
| Edge on the production build, no model keys | Eight phrases, each allergen listed in **Your profile**. The ₹300 limit stayed after "not under ₹500" |

After the full run, one declaration in `tests/safety.test.ts` changed to satisfy lint. That file was rerun (61 passed), with lint and types.

**Differences from the plan**
- The ₹300 limit was checked in the account and by a refused ₹409 dish, not on the welcome card.
- A certain allergy without a food, such as "I have an allergy", now holds the chat too. Before, Genie asked and then let the user order.

**Known limits**
- "No mustard" or "no sesame" now pauses ordering, because Twiggy can't check those foods. Before, it was ignored.
- With no model, a phrase is saved but the reply still ends with "Genie is unavailable".
- "Under 300, actually under 500" keeps ₹300 and says so. "Now under 500" in a new message raises it.
- "What makes me sick is eggs" and similar wording still depends on the model.

**Not run:** live model replies, Firefox, Safari, real phones. No model spending.

**Completion:** 2026-12-26. Awaiting user review and commit.

## 25. Next

[8.2 Account isolation and privacy](08-2-account-isolation.md)
