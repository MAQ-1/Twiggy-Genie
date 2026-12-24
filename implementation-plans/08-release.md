# Phase 8 · Release and handoff

[Plan and status](README.md) · Day 3 · 3h · R8 and final R1–R7 verification

## Before implementation

- [ ] Open [7. Evaluations](07-evals.md). Verify Complete in the index, every exit checkbox, and the linked evidence for the recorded revision. Stop if any check is missing or fails. Reopen the affected phase and verify it again.
- [ ] Verify the 40-row report, supplemental cases, costs, failure analysis and unchanged input hashes against the release candidate.

Entry verification record (date, revision, result and evidence) — pending

## Implementation sequence

1. Write README.md with public URL, local setup, environment variable names, Atlas seed, token acquisition and revocation, Inspector and Cursor instructions, eval command, results, model, date, costs, failures and known limits. Use placeholders throughout.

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
