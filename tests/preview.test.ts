import assert from "node:assert/strict";
import test from "node:test";
import { cardState, cartCard } from "../app/preview";

const quote = { confirmationId: "a", revision: 3, policyVersion: 2, expires: new Date(1000).toISOString() };
const now = { confirmation: "a", latest: true, revision: 3, policyVersion: 2, time: 0, items: 2 };

test("a preview card works only while its own confirmation, cart and time are current", () => {
  assert.deepEqual(cardState(quote, now), { live: true });
  for (const [change, note] of [
    [{ revision: 4 }, /cart changed/],
    [{ policyVersion: 3 }, /restrictions changed/],
    [{ time: 1000 }, /expired/],
    [{ confirmation: undefined }, /no longer active/],
    [{ confirmation: "b" }, /no longer active/],
  ] as const) {
    const state = cardState(quote, { ...now, ...change });
    assert(!state.live && state.retry, String(note));
    assert.match(state.note, note);
  }
});

test("a preview made just after a rule change works while the page still shows older rules", () => {
  assert.deepEqual(cardState(quote, { ...now, policyVersion: 1 }), { live: true });
  assert.deepEqual(cardState(quote, { ...now, policyVersion: undefined }), { live: true });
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

test("the newest cart card follows the live cart and earlier ones keep what they said", () => {
  type Shown = Parameters<typeof cartCard>[0]["cart"];
  const cart = (revision: number, items = 1) => ({ revision, items: Array(items).fill({ quantity: 1 }) }) as unknown as Shown;
  const update = { change: "added", cart: cart(3) } as const;
  assert.equal(cartCard(update, cart(3), true).title, "Added to Cart");
  assert.equal(cartCard({ ...update, change: "removed" }, cart(3), true).title, "Removed from Cart");
  // Edited somewhere else since, so it no longer claims to be the last change.
  const live = cart(4, 2);
  assert.deepEqual(cartCard(update, live, true), { title: "Your Cart", cart: live });
  assert.deepEqual(cartCard(update, live, false), { title: "Added to Cart", cart: update.cart });
  assert.equal(cartCard(update, cart(4, 0), true).title, "Your Cart is Empty");
  // Before the first cart check, and for a check that started before this change.
  for (const old of [undefined, cart(2)]) assert.equal(cartCard(update, old, true).cart, update.cart);
});
