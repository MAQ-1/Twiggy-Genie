# Phase 8.8 · Regression and release candidate

[Tracker](README.md) · [Phase 8 overview](08-0-overview.md) · P1 · Covers V17, V18

Labels: **Fix** confirmed defect · **Build** missing functionality · **Verify** exists, unproven here · **Regress** exists, protect it · **Docs** documentation or configuration · **External** needs access or approval · **Optional**.

## 1. Name and status

End-to-end testing and regression verification. **Pending.** Nothing here is implemented.

## 2. Objective

Show that the whole product works from a clean checkout, in real browsers, at real sizes, in both themes. Then name one commit as the release candidate.

## 3. Current behaviour

- `npm run check` runs lint, types, tests and build.
- Earlier phases recorded browser journeys in Edge, and in Firefox and WebKit for [7.8](07-8-stitch-frontend.md). Theme and header search were checked in Edge only.
- The theme and header search files are committed. Local `main` and `origin/main` are both at c3a8e97.

## 4. Problems and evidence

No defect is confirmed here. These are gaps in proof:

- **Clean install.** Nothing on record shows `npm ci` and a build from a fresh clone on Node 24 at the current commit. The machine's default Node is 20.19.3, and `package.json` asks for 24. The audit built a copy on 24.24.0 without reinstalling.
- **Uncommitted dependencies.** The audit found theme files that weren't committed. That is resolved: 3c8feec and c3a8e97 contain them. The only untracked file today is `info.md`. A fresh clone is still the only real proof.
- **Not covered in any record:** the error page and the other-assistant approval dialog in dark mode, Firefox and Safari for the theme and search work, a real phone, screen readers.
- Offline on 2026-12-26 at c3a8e97 with Node 20: types clean, lint one warning (F28), 95 tests passed and 6 skipped.

## 5. Challenge requirements

M4, and the "live cart panel". Rubric: engineering 10 points, "Deployment, README, ARCHITECTURE.md, code quality, tests". PRD §8, the 15-step Mohan journey.

## 6. Expected behaviour

A stranger can clone the repository, install, build and use the app. Every main journey works by mouse, touch and keyboard, from 320 to 1440 px, in light and dark.

## 7. Root cause

Not applicable. Checks were spread over several sessions and commits.

## 8. Files and functions

Read only unless a check fails: `app/globals.css`, `app/theme.ts`, `app/theme-switch.tsx`, `app/header.tsx`, `app/header-search.tsx`, `app/ui.tsx`, `app/checkout.tsx`, `app/tracking.tsx`, `app/error.tsx`, `package.json`, `package-lock.json`, `next.config.ts`.

## 9. Implementation strategy

1. **Clean copy.** Clone the committed branch into a new folder outside the project. Run `npm ci`, lint, types, offline tests and build on Node 24. Then add the dataset and private environment file and run the Atlas suite.
2. **Journeys** on that build with the test database and temporary accounts. Script them where an earlier script exists in the ignored `.local/` folder, and read it before use.
3. **Matrix.** Cover each journey once in Edge at 1440 and 390 px. Then cover layout only at 320, 375 and 768 px, both themes, and a shorter pass in Firefox and WebKit.
4. **Triage.** A defect goes back to the phase that owns it. Reopen that phase, fix it there and repeat from step 1. Fix only small layout faults here.
5. **Freeze.** Record the commit as the release candidate. Any later code change ends the freeze.

Keep browser runs and the Atlas suite apart. They slowed each other enough to fail on 26 December.

## 10. Dependencies and prerequisites

[8.1](08-1-safety-capture.md) to [8.7](08-7-eval-harness.md) complete and committed, which needs your approval to commit. About 600 MB of disk for a second install.

## 11. Checklist

- [ ] **Verify** · Entry conditions in section 19
- [ ] **External** · Your approval to commit the Phase 8 work
- [ ] **Verify** · V18 fresh clone: `npm ci`, lint, types, tests and build on Node 24
- [ ] **Regress** · Full Atlas suite with none skipped, and the Delhi replay
- [ ] **Regress** · Guest journey: city, search, filters, menu, closed kitchen, sign-up
- [ ] **Regress** · Mohan steps 1–14 with rules or scripted model answers
- [ ] **Regress** · Order Again, chat resume, new chat, previous chat, logout
- [ ] **Regress** · Two tabs, two accounts, and a second MCP client
- [ ] **Regress** · Offline, slow network, server error, expired preview, expired session
- [ ] **Verify** · V17 light, dark and system themes at 320, 375, 390, 768 and 1440 px
- [ ] **Verify** · V17 keyboard only: search, dialogs, chat, checkout and focus return
- [ ] **Verify** · Error page and approval dialog in dark mode
- [ ] **External** · One real phone, if you can lend one to the check
- [ ] **Docs** · Record the release candidate commit
- [ ] **Optional** · A CI workflow for lint, types, offline tests and build. None exists today

## 12. Edge cases and failures

- Long restaurant and city names at 320 px. The on-screen keyboard over the chat box.
- A double tap on Confirm. The Back button during checkout.
- Reduced motion, 200% zoom, blocked storage.
- Theme changed in another tab. No flash of the wrong theme on reload.
- Genie open over the Confirm button.

## 13. Unit tests

No new unit tests by default. Add one for each defect found.

## 14. Integration tests

The full Atlas suite in the clean copy, and one browser run against that build that ends with exactly one order for one confirmation.

## 15. Regression tests

Everything in section 11 marked Regress. Compare with the records in [7.8](07-8-stitch-frontend.md), [7.9](07-9-cart-card.md) and [7.10](07-10-chat-continuity.md).

## 16. Manual verification

Use the app yourself for ten minutes as a new user. Note anything confusing. Check the colours and spacing in dark mode by eye, since tests cover contrast only.

## 17. Commands

```powershell
$env:Path = "D:\New folder\offcampus\.local\runtime\node_modules\node\bin;$env:Path"
node -v   # v24.x
$copy = Join-Path $env:TEMP "twiggy-rc"   # must not exist yet
git clone --branch main "D:\New folder\offcampus" $copy
Set-Location $copy
npm ci
npm run lint
npm test                                   # offline: 6 skipped is expected here
npm run typecheck; if ($?) { npm run build }
npm run seed -- --dry-run                  # after copying the dataset folder in
$env:VERIFY_ATLAS = "1"; npm test          # after copying .env.local in, skipped 0
npm run start
```

Delete the copy afterwards. It contains `.env.local`.

## 18. Acceptance criteria

- The clean copy passes everything on Node 24 with no missing file.
- Each journey passes in Edge at both sizes with no unexpected console or network error.
- No sideways scroll or cut-off text from 320 px. Every action works by keyboard.
- One commit is recorded as the release candidate, and the tree is clean.

## 19. Entry and exit

**Entry.** 8.7 is Complete with evidence. Rerun its checks. Stop on failure.

**Exit.** Section 18 met, section 24 filled, tracker updated.

## 20. Risks and rollback

- `npm ci` may show a missing or changed package. Fix the lockfile deliberately, not by reinstalling until it works.
- WebKit on Windows is not Safari. Say so in the record.
- Late visual fixes can reopen the freeze. Limit them to real faults.

## 21. Complexity and effort

Medium. About 45 to 75 minutes of session work, plus your own look at the app.

## 22. External services, credentials, costs, approvals

npm registry for the clean install, Atlas test database, your approval to commit. No model spending.

## 23. Excluded

Redesign, new features, performance tuning without a measured problem, full accessibility certification.

## 24. Evidence and completion record

- Entry: _pending_
- Clean copy results (Node, commit, counts): _pending_
- Browser matrix results: _pending_
- Defects found and where fixed: _pending_
- Checks not run, and why: _pending_
- **Release candidate commit:** _pending_
- Completion (date, reviewer): _pending_

## 25. Next

[8.9 Deployment](08-9-deployment.md)
