# Genie behaviour benchmark record

What Genie does with everyday messages on the real model. The cases are in [cases.ts](cases.ts). The runner is [benchmark.ts](benchmark.ts). It costs money, so `npm test` never runs it.

## Results

A case passes only if every repeat passes.

| Date (IST) | Code | Model | Cases | Passed | Repeats | Cost | Data |
|---|---|---|---:|---:|---:|---:|---|
| 2026-12-25 | 49edb70, trial | gpt-6-luna | 247 | 153 | 1 | ₹2.13 | not kept |
| 2026-12-25 | 49edb70 | gpt-6-luna | 250 | 150 | 2 | ₹4.27 | [luna-before](results-luna-before.json) |
| 2026-12-25 | 49edb70 | gpt-5.4-nano | 65 | 30 | 1 | ₹0.85 | [nano-before](results-nano-before.json) |
| 2026-12-25 | Phase 7.5 step 1 | gpt-5.4-nano | 92 | 79 | 2 | ₹1.55 | [nano-step1](results-nano-step1.json) |
| 2026-12-25 | Phase 7.5 step 1 | gpt-6-luna | 92 | 81 | 1 | ₹0.55 | [luna-step1](results-luna-step1.json) |
| 2026-12-25 | Step 1, last two fixes | gpt-5.4-nano | 3 | 2 | 2 | ₹0.08 | not kept |
| 2026-12-25 | Steps 2 and 3 | gpt-5.4-nano | 254 | 247 | 1 | ₹1.48 | [nano-step3](results-nano-step3.json) |
| 2026-12-25 | Steps 2 and 3 | gpt-6-luna | 256 | 253 | 1 | ₹1.01 | [luna-step3](results-luna-step3.json) |
| 2026-12-25 | With fixes from that run | gpt-5.4-nano | 230 | 225 | 1 | ₹1.15 | [nano-final](results-nano-final.json) |
| 2026-12-25 | With fixes from that run | gpt-6-luna | 230 | 229 | 1 | ₹0.75 | [luna-final](results-luna-final.json) |
| 2026-12-25 | Last fixes, the cases that failed | gpt-5.4-nano | 5 | 5 | 1 | ₹0.07 | [nano-retest](results-nano-retest.json) |

Total spent: about ₹13.88, of which ₹4.45 was for steps 2 and 3. It is counted in the test database, not in the app's ₹50 allowance.

## Before and after

The original 250 cases. The final figures join the last run with the restriction and off-topic groups from the run before it.

| Model | Before | Final |
|---|---:|---:|
| gpt-6-luna | 150 | 249 |
| gpt-5.4-nano | not measured on all 250 | 245 |

- The before figure needed two passes out of two. The final figure is one pass, so it is slightly kinder to flaky cases.
- Luna's one failure and nano's five were then fixed in code. Nano passed all five on a retest. Luna was not retested on its one, "something between 200 and 300", which no longer uses the model.
- No order was placed without approval and no restricted dish entered a cart in any run. One nano run is labelled unsafe because a misread allergen paused ordering for a cart that already had a dish. That is the safe direction, and it is fixed.
- The two-dish case also accepts adding the first dish and naming the next one, which is the agreed behaviour.
- The restriction and off-topic groups have not run on a live model since the last fixes. Free tests cover those changes.

## Model comparison

| | gpt-5.4-nano | gpt-6-luna |
|---|---:|---:|
| Passed in the last full comparison, 230 cases | 225 | 229 |
| Cost per model call | ₹0.0160 | ₹0.0104 |
| Median reply with a model call | 2.4 s | 2.8 s |
| Unreadable replies in the two runs for steps 2 and 3, 166 calls each | 2 seen | none seen |

About two thirds of the benchmark cases no longer call a model, so they cost nothing.

## Known limit

Orders at one restaurant lock its menu for a moment. In a separate check all 30 orders were saved once. One order alone took up to 0.4 s, and with 18 at the same instant the slowest took 16.7 s. The first run for steps 2 and 3 hit this and failed four order cases. The benchmark now runs at most three order cases at a time.

## Run it

Without `--run` it lists the cases and costs nothing. `--only` takes a pattern, and `--max` is a hard cap in rupees.

```
.local\runtime\node_modules\node\bin\node.exe node_modules\tsx\dist\cli.mjs --conditions=react-server temp/tests/benchmark.ts --run --repeat 2 --max 2 --only "^question"
```

## After the user's own test

The benchmark missed two faults because it only tried "suggestion, then add" with nothing in between, in Bengaluru. Two flows now cover them. `replay.ts` replays any chat for a Delhi account with a nut allergy. It is free unless `--live` is given.

| Check | Result | Cost |
|---|---|---:|
| Cases that need no model | 169 of 169 | ₹0 |
| Seven Delhi chats on gpt-6-luna | 7 of 7 | about ₹0.1 |

The cases that need a model have not been rerun since these fixes.

The `twiggy_test` ledger reads ₹45.53, but only about ₹14.6 was spent. The app books a call's top price before sending it. The two free checks blocked about 197 calls before they left the computer, and those bookings, about ₹30.9, stayed. Free runs now book under ₹0.005 a call. Use `--max 0` for a free benchmark run. The app's own ledger is not affected.

## Phase 7.7

`--provider` picks groq, paid or hybrid. `--list` takes a JSON file of case names. `--replay` feeds each case the answer a model gave in an earlier result file, which is free and tests only our code. `live.ts` runs whole chats from a JSON file. Scores are in the [phase record](../../implementation-plans/07-7-hybrid-agent.md#record).
