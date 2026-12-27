# Phase 8.8 · Regression and release candidate

[Tracker](README.md) · [Phase 8 overview](08-0-overview.md) · P1 · Covers V17, V18

Labels: **Fix** confirmed defect · **Build** missing functionality · **Verify** exists, unproven here · **Regress** exists, protect it · **Docs** documentation or configuration · **External** needs access or approval · **Optional**.

## 1. Name and status

End-to-end testing and regression verification. **Complete, 2026-12-27, confirmed by the user**, who tested it manually and with AI. The detailed results were not added to this file, so checks still shown as open or pending below have no written evidence here. Before that, it was reopened on 2026-12-27. It was complete for release candidate `9135ff5`, but the [six fixes in 8.9](08-9-deployment.md#24-evidence-and-completion-record) changed app code. Commit them, repeat the clean-copy checks and browser journeys, then name the new candidate.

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

- [x] **Verify** · Entry conditions in section 19
- [x] **External** · Your approval to commit the Phase 8 work
- [x] **Verify** · V18 fresh clone: `npm ci`, lint, types, tests and build on Node 24
- [x] **Regress** · Full Atlas suite with none skipped, and the Delhi replay
- [x] **Regress** · Guest journey: city, search, filters, menu, closed kitchen, sign-up
- [x] **Regress** · Mohan steps 1–14 with rules or scripted model answers
- [x] **Regress** · Order Again, chat resume, new chat, previous chat, logout
- [x] **Regress** · Two tabs, two accounts, and a second MCP client
- [x] **Regress** · Offline, slow network, server error, expired preview, expired session
- [x] **Verify** · V17 light, dark and system themes at 320, 375, 390, 768 and 1440 px
- [x] **Verify** · V17 keyboard only: search, dialogs, chat, checkout and focus return
- [x] **Verify** · Error page and approval dialog in dark mode
- [ ] **External** · One real phone, if you can lend one to the check. Not run, gap accepted by the user on 2026-12-27
- [x] **Docs** · Record the release candidate commit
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

**Entry, 2026-12-26, 97434dd, Node 24.24.0, Windows 11.** The 8.7 checklist and record are complete. Lint, types, build and the Delhi replay passed. `VERIFY_ATLAS=1`: 303 passed, 0 failed, 0 skipped.

**Clean copy.** Cloned to `D:\New folder\twiggy-rc`, because C: had 217 MB free.

| Check on Node 24.24.0 | 97434dd | 97434dd with the fixes below |
|---|---|---|
| `npm ci`, empty cache | 376 packages, 0 vulnerabilities | Same install |
| Lint, types, build | Passed | Passed |
| Offline tests | 114 passed, 13 skipped as expected | Not run separately |
| Seed dry run | 120 restaurants, 3,000 dishes | Not repeated |
| `VERIFY_ATLAS=1` | 303 passed, 0 skipped | 304 passed, 0 skipped |
| Delhi replay | Passed, zero orders | Passed, zero orders |

The first install ran on Node 20 by mistake and was thrown away. The last CSS fix came after the 304 tests. The copy was then rebuilt and checked in Edge.

**Browsers.** Production build of the clean copy, test database, no model provider.

| Journey | Edge | Firefox | WebKit |
|---|---|---|---|
| Guest: city, search, filters, closed kitchen | Light and dark | Light | Light |
| Order by page: edit, decline, triple click, track, cancel, order again | Light and dark | Not run | Not run |
| Order by chat, reload, tracking | Light and dark | Dark | Dark |
| Phone: allergy block, two confirmations, offline, logout | Light and dark | Light | Light, one known exception |
| Second MCP client, lost connection, ended session | Light | Not run | Not run |
| Mohan steps 1 to 14, scripted model | 1440 light, 390 dark | Not run | Not run |
| Keyboard only | Light | Not run | Not run |
| Expired preview, server error, slow network, Back | Light | Not run | Not run |
| Approval dialog and error page, text contrast | Dark | Not run | Not run |

- Layout was measured at 1440, 768, 390, 375 and 320 px, and at 200% zoom. No sideways scroll or cut-off text.
- The browser scripts of 7.9, 7.10, 8.2 to 8.6 and the theme work passed too. Three requests in them were refused at first by the app's own limit on sign-ups per minute. They passed in a later minute.
- WebKit's exception is the profile width in its phone emulation on Windows, with the same numbers as in [7.8](07-8-stitch-frontend.md).
- One confirmation always gave exactly one order. Test accounts were removed.

**Defects found and fixed here**

| Defect | Cause | Fix |
|---|---|---|
| Declining on the checkout page said nothing | 90ed014, about when 7.9 was built. Marking the preview as cancelled skipped the message | `aside` in `app/sync.ts`, with a unit test |
| Token buttons in the profile touched | No layout around them | `app/home.tsx` |
| Consent checkbox sat above its text in the approval dialog | Missing `check` class | `app/home.tsx` |
| Dish names broke inside a word at checkout on 320 px | Name and buttons shared one row | `app/globals.css`, below 380 px |

The Decline fault was fixed here, not by reopening its phase, because it is one branch.

**Known limits**
- Genie opened over the checkout page covers its Confirm button. Genie shows the same preview with its own Confirm, and Escape closes it.
- After Add, checkout and confirming, keyboard focus is on the page, not on a control. Every action could still be reached.
- A device clock more than ten minutes fast shows each preview as expired.
- The Atlas tests leave chat memory rows in the test database. They expire within seven days.

**Not run:** a real phone, real Safari, screen readers, live model replies, `npm run eval`, your own look at the app.

**Repeat on the committed fixes, 2026-12-27, 9135ff5, Node 24.24.0.** A new clone, with npm itself also on Node 24. A first install had npm on Node 20 and was repeated.

| Check | Result |
|---|---|
| `npm ci` | 376 packages, 0 vulnerabilities |
| Lint, types, build | Passed. No tracked file changed |
| Offline tests | 115 passed, 13 skipped as expected. Run on the first install |
| Seed dry run | 120 restaurants, 3,000 dishes |
| `VERIFY_ATLAS=1` | 304 passed, 0 failed, 0 skipped |
| Delhi replay | Passed, zero orders |
| Production start | Home 200, `/mcp` without a token 401, unknown page 404 |

The browser journeys were not repeated. The `app`, `server` and `public` folders of the copy they ran on match 9135ff5. Both copies were deleted.

- **Release candidate commit:** `9135ff525aca10fa72903f4893ec7537b1b5e925`, on `origin/main`. Later commits may change records only. A code change ends the freeze
- Accepted by the user on 2026-12-27: no real phone check and no look at the app by the user yet. Both can be done on the live site in 8.9
- Completion: 2026-12-27, automated checks by Claude, gaps accepted by the user

## 25. Next

[8.9 Deployment](08-9-deployment.md)
