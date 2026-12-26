import assert from "node:assert/strict";
import test from "node:test";
import { cardState } from "../app/preview";

const quote = { confirmationId: "a", revision: 3, expires: new Date(1000).toISOString() };
const now = { confirmation: "a", latest: true, revision: 3, time: 0, items: 2 };

test("a preview card works only while its own confirmation, cart and time are current", () => {
  assert.deepEqual(cardState(quote, now), { live: true });
  for (const [change, note] of [
    [{ revision: 4 }, /cart changed/],
    [{ time: 1000 }, /expired/],
    [{ confirmation: undefined }, /no longer active/],
    [{ confirmation: "b" }, /no longer active/],
  ] as const) {
    const state = cardState(quote, { ...now, ...change });
    assert(!state.live && state.retry, String(note));
    assert.match(state.note, note);
  }
});

test("finished, replaced and empty previews never offer another try", () => {
  for (const change of [{ outcome: "confirmed" }, { outcome: "again" }, { outcome: "cancelled" }, { latest: false }, { revision: 4, items: 0 }] as const) {
    const state = cardState(quote, { ...now, ...change });
    assert(!state.live && !state.retry);
  }
  // After a reload the consent is gone, so only a fresh preview is offered.
  const restored = cardState(undefined, { ...now, confirmation: undefined });
  assert(!restored.live && restored.retry);
});
