# Twiggy Genie implementation plans

[PRD](../PRD.md) · [Source dataset](../1797832421911-twiggy_genie_v1/twiggy_genie_v1/README.md)

The first eight phases budget 24 working hours for one builder over three days. These are estimates. Reserve the final three hours for delivery. Drop voice first if time runs short. See the tracker for verified progress.

| Plan | Estimate | Coverage | Status | Evidence |
|---|---|---|---|---|
| [1. Foundation and contracts](01-foundation.md) | Day 1 · 2h | R4, R8, §§5–7 | Complete | [Production verified and checkout consent agreed](01-foundation.md#production-verification) |
| [2. Catalogue and search](02-catalogue.md) | Day 1 · 3h | R2, R5, §7 | Complete | [Atlas seed and search checks](02-catalogue.md#completion-record) |
| [3. Identity and restrictions](03-identity.md) | Day 1 · 3h | R1, R4, R5 | Complete | [Atlas identity and Edge checks](03-identity.md#completion-record) |
| [4. Cart and checkout](04-checkout.md) | Day 2 · 4h | R3, R4, R5 | Complete | [Atlas checkout and consent checks](04-checkout.md#verification-record) |
| [5. MCP integration](05-mcp.md) | Day 2 · 3h | R1, R3–R5 | Complete | [Production MCP Inspector checks](05-mcp.md#production-verification) |
| [6. Genie and live cart](06-genie.md) | Day 2 · 1h and Day 3 · 2h | R5, R6, §8 | Complete | [Production Genie and live cart](06-genie.md#verification-record) |
| [7. Evaluations](07-evals.md) | Day 3 · 3h | R7, §§7–8 | Complete | [40 baseline and 16 supplemental cases](07-evals.md#completion-record) |
| [7.1. Genie accuracy improvements](07-1-accuracy.md) | Before release | R5–R7 | Complete | [36/40 tasks and 16/16 extras](07-1-accuracy.md#completion-record) |
| [7.2. Genie conversation follow-ups](07-2-conversation.md) | Before release | R5–R6 | Complete | [Delhi chat replay and checks](07-2-conversation.md#completion-record) |
| [7.3. Frontend polish](07-3-frontend.md) | Before release | R5–R6 | Complete | [Redesign](07-3-frontend.md#food-first-redesign) |
| [7.4. Review fixes](07-4-review-fixes.md) | Before release | R4–R6 | Complete | [Sessions 1 to 3](07-4-review-fixes.md#session-3-record) |
| [7.5. Genie understanding](07-5-understanding.md) | Before release | R5–R6 | Complete | [Sessions 1 to 3](07-5-understanding.md#session-2-and-3-record) |
| [7.6. Conversational replies](07-6-conversational-replies.md) | Before release | R6 | Complete | [Local checks, live check in 7.7](07-6-conversational-replies.md#record) |
| [7.7. Hybrid conversational agent](07-7-hybrid-agent.md) | Before release | R5–R7 | Complete | [Checks, benchmark and review](07-7-hybrid-agent.md#record) |
| [7.8. Stitch frontend](07-8-stitch-frontend.md) | Before release | R5–R6 | Complete | [Checks and browser journeys](07-8-stitch-frontend.md#record) |
| [7.9. Genie cart card](07-9-cart-card.md) | Before release | R5–R6 | Complete | [Checks and browser journeys](07-9-cart-card.md#record) |
| [7.10. Chat continuity](07-10-chat-continuity.md) | Before release | R5–R6 | Complete | [Checks and browser journeys](07-10-chat-continuity.md#record) |
| [8. Release and handoff](08-release.md) | Day 3 · 3h, now split below | R8 and final R1–R7 verification | Pending | [Phase 8 overview](08-0-overview.md) |
| [8.1. Safety capture and limits](08-1-safety-capture.md) | Session · 35–50 min | R5, R6 | Complete | [Checks and limits](08-1-safety-capture.md#24-evidence-and-completion-record) |
| [8.2. Account isolation and privacy](08-2-account-isolation.md) | Session · 30–45 min | R1, R5 | Complete | [Checks and limits](08-2-account-isolation.md#24-evidence-and-completion-record) |
| [8.3. Cart transactions](08-3-cart-transactions.md) | Session · 25–40 min | R3, R6 | Complete | [Checks and limits](08-3-cart-transactions.md#24-evidence-and-completion-record) |
| [8.4. Genie correctness](08-4-genie-correctness.md) | Session · 40–60 min | R2, R6 | Complete | [Checks and limits](08-4-genie-correctness.md#24-evidence-and-completion-record) |
| [8.5. Frontend sync](08-5-frontend-sync.md) | Session · 45–70 min | R6 | Complete | [Checks and limits](08-5-frontend-sync.md#24-evidence-and-completion-record) |
| [8.6. MCP and integration](08-6-mcp-integration.md) | Session · 30–45 min | R3–R5 | Complete | [Checks and limits](08-6-mcp-integration.md#24-evidence-and-completion-record) |
| [8.7. Evaluation harness](08-7-eval-harness.md) | Session · 20–30 min | R7 | Complete | [Checks and limits](08-7-eval-harness.md#24-evidence-and-completion-record) |
| [8.8. Regression and release candidate](08-8-regression.md) | Session · 45–75 min | R1–R6, R8 | Reopened | [Checks and limits](08-8-regression.md#24-evidence-and-completion-record) |
| [8.9. Deployment](08-9-deployment.md) | Session · 30–60 min | R4, R8 | In progress | [Checks so far](08-9-deployment.md#24-evidence-and-completion-record) |
| [8.10. Benchmark and submission](08-10-submission.md) | Session · 30–50 min | R7, R8 | Pending | — |
| [9. Optional browser voice](09-voice.md) | Voice in before release, approved 2026-12-26 | §4 | Voice in complete locally. Voice out not built | [Checks and limits](09-voice.md#record) |
| [10. MCP docs and annotations](10-mcp-docs.md) | Before release, approved 2026-12-27 | R3, R8 | Complete locally | [Checks and limits](10-mcp-docs.md#record) |

Phase 8 rows were planned on 2026-12-26. 8.1 to 8.7 are complete. 8.8 was reopened on 2026-12-27, because six fixes changed the code after release candidate `9135ff5`. Their estimates are AI session time, without your reviews and approvals. The [Phase 8 overview](08-0-overview.md) holds the order, findings, open decisions and submission checklist. Row 8 becomes Complete only after 8.10.

## How to advance

1. Start with phase 1. For each later phase open the linked predecessor, verify its recorded checks and rerun the specified entry tests on the current revision. Record the result in the new plan before starting implementation.
2. Use Pending, In progress, Blocked or Complete in this table. A checked box alone is insufficient. Link a redacted report with date, revision, environment, commands or manual steps, expected and observed results and any unresolved failures. Use the phase file itself for short reports.
3. Mark Complete only after every exit check passes. If evidence is missing or a regression appears, reopen the earliest affected phase, block dependent phases and repeat their checks after fixing it. A completed evaluation measures and publishes failures. An unresolved safety violation still blocks release.
4. Script names in these plans are proposed deliverables. Add them as their phases arrive. Run npm run check at every exit and retain earlier tests.

## Decisions to resolve before freezing the contract

- The [brief review](../docs/contract.md) confirms the required endpoints and tool names. The organizer leaves edit semantics, authenticated approval details and city-only delivery handling open.
- A client holding the bearer token can repeat a call or claim the user agreed. A preview ID proves access to a preview. It cannot prove human consent. Prefer an independent, authenticated Twiggy approval bound to each checkout stage if the brief permits it. Keep placement on the eight-tool path. If that conflicts with the required client flow, resolve it before claiming R5. An external assistant can also omit chat restrictions it never transmits. Document how users register restrictions directly and which guarantees start only once received.
- Approved 2026-12-24. Successful placement resets price and ETA limits. Diet and allergy tightening persists for the conversation. Cart edits use exact quantities, remove and swap. Use “under” as exclusive and “up to” as inclusive.
- The dataset README sets a minimum of 25 intents. R7 requires all 40. Raw files establish spice 0–5. Preserve every expectation even when a requested dish is missing.

## Research behind the sequence

- The [official SDK documentation](https://ts.sdk.modelcontextprotocol.io/) identifies the v1 compatibility ceiling. The [July protocol release](https://blog.modelcontextprotocol.io/posts/2026-07-28/) removes initialization. This makes two real protocol traces a day-one dependency.
- [MongoDB Node transactions](https://www.mongodb.com/docs/drivers/node/current/crud/transactions/) support the multi-document checkout. Keep transaction callbacks safe to retry.
- [AICredits API overview](https://aicredits.in/unified-llm-api) describes OpenAI compatibility and INR billing. Verify the selected model, streaming, tool calls and actual rates before running paid evals.
