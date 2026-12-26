import assert from "node:assert/strict";
import test from "node:test";
import { swapRequest, swapsForOffer } from "../server/swap";

test("a swap for the dish on screen is read with the cart dish and count the user gave", () => {
  for (const text of [
    "swap my cart item with the suggested item", "replace it with this", "change it to that one", "Swap this for that one.", "can you replace my dish with the suggested one?",
    "please replace the item in my cart with this", "ok swap it with your suggestion", "replace my current item with this new one", "add this instead of my item",
    "change my item to the one you suggested", "replace the dish I have with that", "iski jagah yeh daal do", "isko suggested wale se badal do", "swap them for it",
  ])
    assert.deepEqual(swapRequest(text), {}, text);
  for (const [text, want] of [
    ["replace the masala dosa with this", { from: "masala dosa" }], ["add that one instead of the medu vada", { from: "medu vada" }],
    ["masala dosa ki jagah yeh daal do", { from: "masala dosa" }], ["swap the dosa in my cart for that", { from: "dosa" }],
    ["swap one with this", { quantity: 1 }], ["replace 2 of the masala dosa with that one", { from: "masala dosa", quantity: 2 }],
    ["replace it with the second one", { pick: 1 }], ["swap my item for something else", { other: true }],
    ["swap it", { bare: true }], ["I want to change my cart item", { bare: true }], ["replace the masala dosa", { from: "masala dosa", bare: true }],
  ] as const)
    assert.deepEqual(swapRequest(text), want, text);
});

test("other edits, questions and refusals are not a swap for the dish on screen", () => {
  for (const text of [
    "swap one for something less spicy", "replace it with something milder", "replace masala dosa with idli", "change it to 2", "change it", "make it two",
    "don't replace it with this", "should I swap it with this?", "what if I replace it with this", "isko mat badlo", "change my address to this", "change my limit",
    "change my order", "replace my cart with this", "replace everything in my cart with this one", "replace my old items with this", "add this", "add that one instead",
    "replace it with this and checkout",
  ])
    assert.equal(swapRequest(text), undefined, text);
});

test("a swap only the model could read still has to point at the dish on screen", () => {
  assert(swapsForOffer("hmm I think you should swap the thing I have with the one you suggested"));
  for (const text of ["swap the dosa for something milder", "maybe swap it with this?", "do not swap it with this", "swap the dosa with idli"])
    assert(!swapsForOffer(text), text);
});
