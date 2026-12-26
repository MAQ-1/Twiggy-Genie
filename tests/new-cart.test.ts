import assert from "node:assert/strict";
import test from "node:test";
import { wantsSuggestion } from "../server/conversation";
import { newCart } from "../server/new-cart";
import { pointsBack } from "../server/replies";

test("replacing the cart reads as adding the dish on screen", () => {
  for (const text of [
    "Remove the previous order from my cart and add this new one",
    "remove previous items and add this", "clear my cart and add this one", "Clear the cart, then add it",
    "replace my cart with this", "replace everything in my cart with this one", "can you remove the old items and add this?",
    "add this and remove the previous order", "add this instead of my old order", "cancel the previous order and add this new one",
    "purana hata do aur ye add karo", "purana order hata ke yeh wala daal do", "cart khali karke ye add kar do",
    "sab hata do aur isko add karo", "pehle wala hatao aur naya wala add karo", "mera purana order hata do, ye add karo",
  ]) {
    const rest = newCart(text);
    assert(rest && (wantsSuggestion(rest) || pointsBack(rest)), text + " → " + rest);
  }
});

test("replacing the cart keeps the new dish and any allergy in the user's words", () => {
  for (const [text, rest] of [
    ["clear my cart and add 2 masala dosa", "add 2 masala dosa"],
    ["replace my cart with paneer biryani", "add paneer biryani"],
    ["clear my cart and add something not spicy", "add something not spicy"],
    ["cart khali karke paneer biryani daal do", "paneer biryani daal do"],
    ["I'm allergic to nuts, clear my cart and add masala dosa", "I'm allergic to nuts, add masala dosa"],
  ])
    assert.equal(newCart(text), rest);
});

test("ordinary edits, refusals and questions never clear the cart", () => {
  for (const text of [
    "clear my cart", "remove everything", "add this", "remove the masala dosa and add idli", "remove the last one and add idli",
    "don't remove the old items, add this", "purana mat hatao, ye add karo", "should I clear my cart and add this?",
    "cancel my order", "cancel my order and refund me", "replace masala dosa with idli", "forget everything",
    "add this but don't clear my cart", "add masala dosa and medu vada", "swap one for something milder",
  ])
    assert.equal(newCart(text), undefined, text);
});
