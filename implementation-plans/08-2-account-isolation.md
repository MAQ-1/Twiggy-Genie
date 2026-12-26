# Phase 8.2 · Account isolation and privacy

[Tracker](README.md) · [Phase 8 overview](08-0-overview.md) · P0 · Covers F08–F11, V01–V04

Labels: **Fix** confirmed defect · **Build** missing functionality · **Verify** exists, unproven here · **Regress** exists, protect it · **Docs** documentation or configuration · **External** needs access or approval · **Optional**.

## 1. Name and status

Authentication, account isolation and privacy. **Pending.** Nothing here is implemented.

## 2. Objective

The page shows only the signed-in account's data. Addresses and confirmation IDs are not kept where they aren't needed. Sign-up, sessions, tokens and separation between users are proven on the current code.

## 3. Current behaviour

- The server decides ownership from the session cookie or bearer token. Carts are keyed by account. Orders and previews are queried with `owner`.
- Browser requests name the account on screen in `X-Twiggy-Account`. The server refuses with `account_changed` if another account has signed in.
- `app/page.tsx` renders menus and the last orders on the server. `app/home.tsx` separately reads the account and decides whether the two match.
- Saved chats live in `localStorage` until logout, keyed by account. This was approved in [7.10](07-10-chat-continuity.md).
- `genieTurns` keeps each exchange for seven days.

## 4. Confirmed problems and evidence

| ID | Problem | Evidence |
|---|---|---|
| F08 | Page data isn't tied to an account | `discovery()` in `app/page.tsx` returns `version` and `city` but no owner. `app/home.tsx:245` compares only those. Two accounts in one city, both at version 0, match |
| F09 | "Recent orders" in the profile panel has no match check at all | The panel renders `discovery.orders` directly, not the checked value used at line 245 |
| F10 | Saved chats keep the address and confirmation ID | Observed offline: after `save()`, storage held the synthetic address inside `text` and the full `confirmation`. `slim()` in `app/history.ts:29` drops only `review` and `cart` |
| F11 | The address reaches chat memory and the model's context | Observed offline: `recollect()` returned the address inside "Genie: Cart updated…". `summary()` in `server/genie.ts:215` ends with the address, and `remember()` stores the first 400 characters |

F08 and F09 are display risks found by reading. No cross-user database read was found. F11 means a user's address can be sent to the model provider.

**Checked and not a defect.** When a session expires, saved chats stay in the browser. They are keyed to that account and approved to last until logout. Once F10 is fixed they hold no address or approval material, so keep this behaviour.

## 5. Challenge requirements

M1 "Every cart and order belongs to one user". Rubric: "Secure auth, per-user isolation, clean schema" (10 points). PRD R1 and §6: "Passwords are never recoverable from storage or logs."

## 6. Expected behaviour

- Until the page data matches the signed-in account, the app shows a loading state, never another account's orders or address.
- The preview, checkout and tracking screens still show the delivery address.
- Saved chats and chat memory hold no address and no confirmation ID.
- Old cookies, replaced sessions and revoked tokens fail at once.

## 7. Root cause

- `version` was used as if it identified an account.
- The address is written into the reply text, so everything that copies text copies the address.

## 8. Files and functions

- `app/page.tsx` `discovery` (24–80), `app/home.tsx` match (245), Recent orders panel (272), `ended` (150)
- `server/genie.ts` `summary` (215), `emit` (279), the preview reply (310–328), `remember` call in `finally`
- `app/history.ts` `slim` and `read`, `server/memory.ts` `remember` (48)
- Read only: `server/identity.ts`, `server/account-http.ts`, `server/checkout.ts`
- Tests: `tests/client.test.ts`, `tests/memory.test.ts`, `tests/identity.test.ts`, `tests/checkout.test.ts`, `tests/mcp.test.ts`

## 9. Implementation strategy

1. **Bind page data.** Return `owner: tools?.owner.id` from `discovery()`. In `home.tsx` compute one `own` value: the discovery when `owner`, `version` and `city` all match, otherwise null. Use it in both places. The ID is already known to the browser, so nothing new is exposed.
2. **Take the address out of text.** Stop `summary()` adding it. The preview and cart events already carry structured data. Render the address from there. Check every screen that shows `text`, including Genie's cart answer and the ₹2,000 second preview.
3. **Clean saved chats.** `slim()` also drops `confirmation`. When reading older saved chats, remove `confirmation` and the address line, so existing browsers are cleaned on the next visit.
4. **Protect memory.** Pass `remember()` the text without the address. Existing rows expire within seven days, so no data change is needed.
5. **Verify authentication before changing it.** Run the identity suite first. Change `server/identity.ts` only if a test shows a real fault.

## 10. Dependencies and prerequisites

[8.1](08-1-safety-capture.md) complete, because both edit `server/genie.ts`. Two synthetic accounts in the test database.

## 11. Checklist

- [ ] **Verify** · Entry conditions in section 19
- [ ] **Verify** · V01 sign-up, duplicate email, wrong password, login, logout, expired and replaced session
- [ ] **Verify** · V02 profile save, reload, second login and simultaneous edits
- [ ] **Verify** · V03 token issue, rotation and revocation
- [ ] **Verify** · V04 two users: cart, preview, order, tracking, cancel, chat memory and Order Again
- [ ] **Fix** · F08 page data bound to the account ID
- [ ] **Fix** · F09 Recent orders uses the same check
- [ ] **Fix** · F10 saved chats without address or confirmation ID
- [ ] **Fix** · F11 memory and model context without the address
- [ ] **Regress** · Address still shown in the preview, second preview, checkout and tracking

## 12. Edge cases and failures

- Switching accounts in another tab while this tab's page data is still loading.
- Same city and version, different users. Guest to signed in, and back.
- An address that contains a comma, a line break or a dish name.
- A reply cut at 400 characters in the middle of an address.
- A full or blocked `localStorage`.
- Session expiry during checkout: no order, and login returns to a page with the right data.

## 13. Unit tests

- `client.test.ts`: a saved preview holds no address and no confirmation ID. An older saved chat is cleaned on read. A small matching function returns null for another owner with the same version and city.
- `memory.test.ts`: `recollect()` output never contains the address.

## 14. Integration tests

- Extend the multi-turn stub to capture each model request. No request may contain the account's `addressLine`.
- Two users on Atlas: each foreign ID gives `invalid_confirmation` or `unknown_order`, and the other user's records are unchanged.

## 15. Regression tests

`identity`, `checkout`, `mcp`, `memory`, `client`, `preview`, `multiturn`. `scripts/eval.ts:129` reads the structured address from the preview, so it should be unaffected. Confirm that.

## 16. Manual verification

1. Sign in as A in two tabs. In the second tab log out and sign in as B, in the same city.
2. In the first tab open Orders and the profile, with the network slowed. A's orders must not appear beside B's name.
3. Preview an order as A. In developer tools, search `localStorage` for the address and the confirmation ID. Expect neither.
4. Log out. The `twiggy-chat` entry is gone.

## 17. Commands

```powershell
$env:Path = "$PWD\.local\runtime\node_modules\node\bin;$env:Path"
node --import tsx --conditions=react-server --test tests/client.test.ts tests/memory.test.ts tests/preview.test.ts
$env:VERIFY_ATLAS = "1"
node --import tsx --conditions=react-server --test tests/identity.test.ts
# Exit
npm run lint
npm test
npm run typecheck; if ($?) { npm run build }
npm run start   # for section 16, after the Atlas suite has finished
```

Don't run browser checks while the Atlas suite runs. On 26 December that pushed sign-up over 12 seconds and timed out the browser run.

## 18. Acceptance criteria

- A delayed account switch never shows another account's orders or address.
- Neither storage nor model context contains the address or a confirmation ID.
- The identity suite and the two-user checks pass on Atlas.

## 19. Entry and exit

**Entry.** 8.1 is Complete with evidence. Rerun its full check on the current commit. Stop on failure.

**Exit.** Section 18 met, section 24 filled, tracker updated.

## 20. Risks and rollback

- Removing the address from text could hide it at checkout, where the PRD requires it. Section 11 has a check for this.
- A too-strict match could leave the page loading. Cover guest, signed in and just switched.
- No database change. Revert the commit to roll back.

## 21. Complexity and effort

Medium. About 30 to 45 minutes of session work.

## 22. External services, credentials, costs, approvals

Atlas test database. No model spending.

## 23. Excluded

OAuth, email verification, password reset (PRD §5), encryption of stored addresses, shorter chat retention, clearing chats on session expiry.

## 24. Evidence and completion record

- Entry: _pending_
- V01–V04 results: _pending_
- Tests added and results: _pending_
- Checks not run, and why: _pending_
- Completion (date, revision, reviewer): _pending_

## 25. Next

[8.3 Cart transactions](08-3-cart-transactions.md)
