# Twiggy Genie

- Start with `implementation-plans/README.md`. Read only the active plan, its predecessor's exit checks and relevant sections of `PRD.md`.
- Read `progressReport.txt` after the tracker. After each implementation session, refresh its current status and append a dated entry covering changes, checks, blockers and next steps. Preserve prior entries and exclude secrets.
- Before starting a phase, verify the previous phase's completion evidence and rerun the required checks. Stop on failure. Record results in the plan and update the tracker before advancing.
- The hackathon brief governs tool contracts, the dataset governs data and the PRD governs everything else. Ask about conflicts affecting safety, contracts or scope.
- Keep `1797832421911-twiggy_genie_v1/twiggy_genie_v1/` read-only. Preserve IDs and eval expectations.
- Use one Next.js TypeScript app on Vercel with MongoDB Atlas. Persist state across requests. Keep secrets server-side.
- Enforce safety and consent in commerce. Genie orders only through the same eight tools exposed at `/mcp`. Test guardrails without an LLM.


# IN CASE OF CONFUSION OR UNSURITY 
- ASk user and give him options between what to choose.
- Do not pre-assume anything in case of confusion.


# RULES
- Do not implement more than 1 phase in a single sessions.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
