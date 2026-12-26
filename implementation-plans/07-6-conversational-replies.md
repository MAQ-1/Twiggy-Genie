# Phase 7.6 · Conversational replies

[Tracker](README.md) · Before release · ui-polish, uncommitted Phase 7.5 working tree on 49edb70.

## Entry checks

- [x] Verify [Phase 7.5 evidence](07-5-understanding.md#session-4-record-fixes-after-the-users-own-test) and repeat its checks.

2026-12-25 IST · Windows, Node 24.24.0, Atlas. Lint, types, 84/84 tests with VERIFY_ATLAS=1, build and the Delhi replay passed.

## Why

"How are you?" or "I'm bored" got "Which dish do you mean?". The brief asks for an agent with natural-language ordering. It does not mention small talk.

## Decision

Approved by the user on 2026-12-25. The model may write replies to small talk and off-topic messages. This changes the Phase 7.5 rule that it only interprets messages. A full agent loop and more fixed phrases were considered and not chosen. Everything about food, carts and orders still comes from code.

## Exit checks

- [x] VERIFY_ATLAS=1 checks pass
- [x] Small talk never changes the cart, approves an order or hides a restriction
- [x] The new small talk benchmark cases pass on the live model, and no case that passed before fails. Checked in [Phase 7.7](07-7-hybrid-agent.md#record) on its longer prompt. Small talk passed 9 of 9

## Record

2026-12-26 IST · Built locally. Live model check done in Phase 7.7.

- The model can return `chat` with a reply of up to 300 characters, in the same single call. Greetings, thanks and help still need no model.
- `chatReply` in `server/conversation.ts` drops a reply that has a digit, link, dish or restaurant name, or that sounds like food safety advice, a discount or a completed action. Genie then says what it can do. This is a word filter, so an unusual phrasing could get past it. It would only be text, because small talk calls no tool that changes a cart or order.
- A message with a dish or an edit in it is never treated as small talk. Allergies and limits in the same message are still recorded.
- The current suggestion stays available after small talk. A waiting preview ends, as with any other message.
- The model does not see earlier messages, so it can't continue a chat such as "tell me another one".
- The longer prompt first made a 400-character Hindi-script message too large to send. It was shortened, and a test now covers the longest messages.
- Checks on Node 24.24.0 with VERIFY_ATLAS=1: lint, types, 89/89 tests with none skipped, build and the Delhi replay, run side by side rather than through npm run check.
- Not run: any live model call, npm run eval and a browser check. Not committed or deployed.
