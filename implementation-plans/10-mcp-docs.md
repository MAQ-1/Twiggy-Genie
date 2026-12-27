# Phase 10 · MCP docs and tool annotations

[Plan and status](README.md) · Before release, approved 2026-12-27 · R3, R8

## Scope

The user approved this before 8.8 to 8.10 are finished. OAuth, ChatGPT, new tools, `/api/mcp` and payment methods are out of scope.

1. MCP annotations on all eight tools and a description for every top-level input. No tool, input or output changes.
2. A Fumadocs guide at `/docs/mcp`: overview, connect, account and approval, prompts, tools and problems.
3. A tools reference and `/llms.txt`, both generated from the real `tools/list` reply.

## Record

2026-12-27, uncommitted on 96bbf98, Windows 11.

**Entry, Node 20.19.3:** lint, types and 130 tests passed, with the 12 Atlas tests skipped. Those 12 passed at exit.

**Decisions**

- Only `track_order` is read-only, because search, menu and cart reads save `restrictions`.
- The app moved to `app/(site)`, so the app and docs have separate root layouts and styles. `[...missing]` keeps the 404 page.
- Fumadocs' prebuilt stylesheet is used, so Tailwind is not installed.
- Docs search is off for six pages.

**Exit, Node 24.24.0, final code**

| Check | Result |
|---|---|
| Lint, types, webpack build, Turbopack build | Passed |
| Tests with `VERIFY_ATLAS=1`, test database | 348 passed, none skipped, four new in `tests/docs.test.ts` |
| Delhi replay | Passed |
| Edge, production build | Six pages fit 390 px. App tabs, light and dark, theme shared with the app, home page and 404 passed. No console errors |

**Not run:** connecting from Claude, Claude Desktop or Cursor themselves, real-model calls, signed-in journeys on the deployed site. The Claude steps come from Anthropic's help pages. Cursor's own docs could not be read, so its steps repeat the README's.

**After the commit, d4596a6, 2026-12-27:** Node 24.22.3 replaced 20.19.3 on this computer. `npm run dev`, build, lint, types, 348 tests with `VERIFY_ATLAS=1` and the Delhi replay passed with it. In development only, React logs one warning about a script tag. Production showed no console errors.

**Deployed, 2026-12-27:** the user pushed 8c8f4b0 to `main` and Vercel reports success. The live home page, six docs pages and `/llms.txt` return 200, and `/mcp` without a token returns 401.

**Limits**

- `next dev` and `next build` now need Node 22.15 or later. On Node 20.19 every page fails with `module.registerHooks is not a function`. The project already requires 24.7. Next caches that failure, so stop the server and delete `.next` after switching versions. The first Turbopack build failed for this reason and passed once its cache was cleared.
- This changes the code after 8.8, so 8.8 must be repeated on the final commit.
