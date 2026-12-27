# Phase 8 · Release and handoff

[Plan and status](README.md) · Day 3 · 3h · R8 and final R1–R7 verification

**Status: Complete**, 2026-12-27, confirmed by the user after manual and AI testing. Unticked boxes below have no written evidence in this repository. This file is the release gate for Phase 8. The work is split into ten subphases, planned on 2026-12-26 in the [Phase 8 overview](08-0-overview.md). The original steps and exit checks below are kept unchanged. Tick them only when the subphase named here has evidence.

| Original item | Done in |
|---|---|
| Entry checks | [8.1](08-1-safety-capture.md) entry, and [8.10](08-10-submission.md) for the evaluation report |
| Step 1 README, step 2 ARCHITECTURE.md | [8.10](08-10-submission.md) |
| Step 3 repository, secrets, deployment, clean checkout | [8.8](08-8-regression.md), [8.9](08-9-deployment.md) |
| Step 4 final acceptance | [8.9](08-9-deployment.md), [8.10](08-10-submission.md) |
| Exit 1 clean install, build, public site and matching revision | [8.8](08-8-regression.md), [8.9](08-9-deployment.md) |
| Exit 2 accounts, isolation, filters, checkout race, safety, clients | [8.2](08-2-account-isolation.md), [8.6](08-6-mcp-integration.md), [8.9](08-9-deployment.md) |
| Exit 3 Mohan's 15 steps, documents, spending | [8.9](08-9-deployment.md), [8.10](08-10-submission.md) |
| Exit 4 final check and tracker | [8.10](08-10-submission.md) |

Exit 2 mentions "both named apps". On 2026-12-24 MCP Inspector was approved as the only required client ([record](05-mcp.md)), so test it with both token types and both protocol versions.

The audit's defects weren't known when this plan was written. They are fixed in 8.1 to 8.5 and 8.7.

## Before implementation

- [ ] Open [7. Evaluations](07-evals.md). Verify Complete in the index, every exit checkbox, and the linked evidence for the recorded revision. Stop if any check is missing or fails. Reopen the affected phase and verify it again.
- [ ] Verify the 40-row report, supplemental cases, costs, failure analysis and unchanged input hashes against the release candidate.

Entry verification record (date, revision, result and evidence) — pending

## Implementation sequence

1. Write README.md with public URL, local setup, environment variable names, Atlas seed, token acquisition and revocation, MCP Inspector instructions, eval command, results, model, date, costs, failures and known limits. Use placeholders throughout.

2. Write ARCHITECTURE.md with component boundaries, collections and indexes, protocol compatibility, owner checks, policy persistence, confirmation and retry transitions, serverless lifecycle and the exact human-consent trust boundary. Explain what happens during provider outages.

3. Check the public GitHub repository creation timestamp against unlock, inspect all history and generated reports for secrets and personal data, and confirm publication authorization and dataset licensing. Deploy the reviewed revision to one Vercel URL. Reproduce setup from a clean checkout.

4. Run the final acceptance checklist below. If code changed after evaluation, repeat relevant tests and regenerate results for changed behavior. Link evidence for each R1–R8 requirement in the index.

## Exit checks

- [ ] Verify clean install, seed twice, check and production build. Confirm public site and repository are reachable and the deployed revision matches the report.
- [ ] Repeat signup, profile edit, login/logout, token revoke, cross-user denial, raw-filter comparison, checkout race and all direct safety tests. Verify both protocol clients and both named apps.
- [ ] Complete all 15 Mohan steps on the public site. Check README and architecture links, rerun instructions and spend reconciliation. Close only when every mandatory gate has evidence.
- [ ] Run npm run check and attach the result. Update the [status table](README.md) only after all checks pass.

Completion record (date, revision, environment, results and evidence) — pending

Next phase · [9. Optional browser voice](09-voice.md)
