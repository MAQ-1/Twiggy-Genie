# Phase 1 · Foundation and contracts

[Plan and status](README.md) · Day 1 · 2h · R4, R8, §§5–7

## Before implementation

- [x] Read [the PRD](../PRD.md) and [dataset notes](../1797832421911-twiggy_genie_v1/twiggy_genie_v1/README.md). Check repository creation eligibility and access to the brief, Atlas, Vercel and AICredits.

2026-12-24 · Windows, unversioned workspace (git status), no predecessor. Read R3–5, R7–8, §§5–7 and dataset notes. Dataset directory contains six expected files. GitHub CLI account check passed. No official brief or unlock/redistribution evidence found. Vercel whoami rejected the saved login. No Atlas or AICredits environment settings found. Local work can proceed. Hold publication, public schemas and paid calls.

## Implementation sequence

1. Record the brief’s exact eight tool signatures, error envelope, quantity and removal semantics, consent flow and eval endpoint in docs/contract.md. Resolve the open decisions in the index before freezing interfaces. Never infer official requirements from other submissions.

2. Set up one Next.js TypeScript App Router project at the workspace root with a lockfile, lint, typecheck, tests, build and server-only configuration. Ignore dependencies, local environment files and sensitive traces before the first commit. Supply placeholder configuration. Verify repository creation after unlock and data redistribution rights before publication.

3. Build an isolated transport test with the official TypeScript SDK. Try v2 compatibility support first. If needed dispatch legacy initialization and subsequent legacy requests to the official v1 adapter at the same /mcp path. Share handlers. Test both across fresh server instances. Keep test tools off the deployed endpoint.

4. Configure Atlas and a separate test database. Add repeatable npm scripts for check (lint, typecheck, tests and production build) and seed. Deploy an empty shell on Vercel. Keep LLM credentials optional for commerce. Record the available prepaid ceiling before any paid calls.

## Exit checks

- [x] From a clean install run npm ci and npm run check. Verify the deployed shell and Atlas connectivity with no secret in browser output.
- [x] Capture redacted successful list and call traces for 2025-11-25 with initialization and 2026-07-28 without initialization. Verify unsupported versions fail cleanly.
- [x] Attach the reviewed contract and consent decision, repository eligibility and budget record. Flag unresolved contract or safety issues as blocked.
- [x] Run npm run check and attach the result. Update the [status table](README.md) only after all checks pass.

## Completion record

2026-12-24 · Blocked · Windows PowerShell, Node 24.24.0, npm 10.8.2. No Git revision yet. Lockfile SHA-256 `6E2EE82CF3D27FE1931DBB018DE695E8F3B43B6D28D2A2EA40F0ABE4999AABE4`.

| Check | Expected and observed |
|---|---|
| `npm ci` | Clean install passed, 0 reported vulnerabilities. npm warns ESLint 9 is deprecated. |
| `npm run check` | Lint, type generation, TypeScript, 4/4 tests and production build passed. Used a local Node 24 runtime and ran outside the sandbox because tsx could not query the Windows user inside it. |
| `npm run seed -- --dry-run` | Validated 120 unique restaurant IDs, 3,000 unique dish IDs, reference IDs and restaurant links. No database writes. |
| [Isolated HTTP traces](../docs/mcp-transport.jsonl) | Official server SDK 2.6.0, fresh handler per POST to test.invalid/mcp. Legacy initialize 200 and initialized 202. Modern skipped initialization. Both list and call returned 200 with probe and ok. Unknown version returned 400 and -32022. Synthetic fixture only, no credentials. |
| Local browser output | Read built index HTML and 21 static assets. Shell title present. No MongoDB URI marker, key variable names or test server name found. Live deployment remains unverified. |

[Contract review](../docs/contract.md) is provisional. Need organizer brief, approval flow decision, unlock and redistribution evidence before publishing. GitHub authentication alone does not establish eligibility. No public repository or deployment created. Vercel login invalid. Atlas app and test database connectivity pending configuration and `npm run db:check`. AICredits ceiling unknown, ₹0 spent. Repeat clean checks and verify deployed output before advancing.

### Exit recheck

2026-12-24 · Blocked · Windows PowerShell, Node 24.24.0, npm 10.8.2. No Git revision. Lockfile hash unchanged from the completion record.

- `npm ci` passed with zero reported vulnerabilities and the ESLint deprecation warning. `npm run check` passed lint, type checks, 4/4 tests including both MCP versions and unsupported-version rejection, and the production build.
- `npm run seed -- --dry-run` validated 120 restaurants, 3,000 dishes and references. The local index contained Twiggy Genie. No MongoDB URI, MONGODB_URI, AICREDITS_API_KEY or transport-test markers appeared in the index or 21 static assets.
- `vercel whoami` completed sign-in. Deployment and live browser inspection remain pending.
- `npm run db:check` exited 1 before confirming access to both databases. No Atlas URI found in the environment or local config. Configure Atlas and rerun.
- No verified organizer brief, consent decision, repository eligibility, redistribution permission or prepaid ceiling. No paid calls. Phase 2 remains pending until all exit checks pass.

### Atlas recheck

2026-12-24 · Windows PowerShell, Node 24.24.0, npm 10.8.2. Unversioned workspace, same lockfile hash as above.

- `npm run db:check` passed ping and restaurants collection reads for both distinct Atlas databases using local configuration. No writes attempted.
- `npm ci` passed with zero reported vulnerabilities and the ESLint warning. `npm run check` passed lint, types, all four tests and production build with local settings. `npm run seed -- --dry-run` validated 120 restaurants and 3,000 dishes and their references.
- Checked the built index for Twiggy Genie and scanned it and 21 static assets for the configured URI, host, password and secret markers. No matches for secrets.
- Still blocked on brief and consent review, repository eligibility, dataset sharing terms, prepaid ceiling and deployed shell verification. No deployment or paid calls.

### Brief and budget

2026-12-24 · Windows, Node 24.24.0, workspace without Git revision. Reviewed docs/brief.md and updated the [contract](../docs/contract.md). The submission repository must be public and created after unlock. Verify the URL and creation time. Use the organizer download link in the README and exclude raw files from publication. No separate redistribution approval needed for this workflow.

User confirmed ₹50 prepaid, ₹0 spent here. Selected `openai/gpt-5.4-nano` for [streaming and function calling](https://developers.openai.com/api/docs/models/gpt-5.4-nano). [AICredits rates](https://aicredits.in/models/chat) from ₹19.51 input and ₹121.95 output per million tokens. At 20,000 total input and 1,000 billed output per intent, 40 intents would cost about ₹20.49. Estimate only. Recheck pricing, cap calls and tokens, track cumulative spend and test streamed tool calls before full evals. Next environment loader confirmed model selection, key absent. No live inference.

Pending external consent decision, repository evidence, user-managed Vercel deployment and live output scan. Repeat clean checks before advancing.

### GitHub verification

2026-12-24 · Windows PowerShell · `git remote -v` and `gh repo view` confirmed [MAQ-1/Twiggy-Genie](https://github.com/MAQ-1/Twiggy-Genie) is public and was created at 16:58:08 UTC. The brief was available locally before creation (last saved 16:54:31 UTC). This supports the required sequence. The brief gives no official unlock timestamp.

`git ls-remote --symref origin HEAD` matched local `main` at `3c059d7c3d4a14be8857aef03eb53219bbcc3dd4`. Working tree clean before this record. A path check with `git log --all` found only `.env.example` among root environment files, the local brief and raw dataset paths. This check covers filenames only. Pending external consent decision, user deployment, live inspection and exit rerun.

### Production verification

2026-12-24 · Windows PowerShell, Node 24.24.0, local base `3c059d7` with uncommitted configuration and documentation edits. Vercel CLI 50.35.0.

- `vercel inspect` confirmed Ready in production for deployment `m8nf4xlfv`. Vercel project metadata shows GitHub MAQ-1/Twiggy-Genie on main. `vercel env ls production` listed all six configured names. Remote values were not checked.
- Public GET of the [production URL](https://twiggy-genie-ten-lyart.vercel.app/) and six linked static assets returned HTTP 200. Expected title and coming-soon text present. No matches for the local Atlas URI, hostname, password, AICredits key, secret variable names or transport fixture marker.
- `npm ci` succeeded with zero reported vulnerabilities and an ESLint 9 deprecation warning. `npm run check` passed lint, types, all four tests including both protocol versions and unknown-version rejection, and Next production build.
- `npm run db:check` passed local Atlas ping and read for both databases. The shell has no remote database route. `npm run seed -- --dry-run` validated 120 restaurants and 3,000 dishes and references. No writes or model calls.
2026-12-24 · Complete at local base 3c059d7. User approved the [consent decision](../docs/contract.md#checkout-consent-and-safety) for regular and isolated evaluation accounts. Clean install, both transport protocols, rejection test, build and Atlas reads passed again. Implementation and direct guardrail tests belong to later phases.

Next phase · [2. Catalogue and search](02-catalogue.md)
