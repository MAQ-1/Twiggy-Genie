import { test } from "node:test";
import assert from "node:assert/strict";
import {
  agrees, amountChange, bareLimit, cartQuestion, compares, craving, describesOnly, ordersSuggestion, picks, pointsBack, priceRange, smallTalk, takes, takesInstead, wantsCheckout, wantsSeveral, wantsSweet,
} from "../server/replies";
import { approves } from "../server/statements";

test("short replies accept a suggestion but never approve an order", () => {
  const one = ["add", "ok", "okay", "sure", "theek hai", "add to cart", "I’ll take it", "add kar do", "daal do", "yes 👍", "ok add"];
  for (const text of one) assert.deepEqual(takes(text), { quantity: 1 }, text);
  for (const text of ["add 2", "add two", "2 please", "add 2 of these", "do daal do", "add it and make it two"])
    assert.deepEqual(takes(text), { quantity: 2 }, text);
  assert.deepEqual(takes("add three of them"), { quantity: 3 });
  for (const text of ["ok", "sure", "add", "theek hai", "yes 👍", "2", "I'll take it"]) assert(!approves(text), text);
  for (const text of ["don't add", "add?", "add pizza", "ok but no nuts", "add that without peanuts", "do", "maybe later", "0", "ok wait"])
    assert.equal(takes(text), undefined, text);
  assert(agrees("ok") && !agrees("ok?") && !agrees("add"));
  assert(ordersSuggestion("order it") && !ordersSuggestion("order something"));
});

test("pointing at a dish on screen, and cravings", () => {
  for (const text of ["add that dish", "add this one to my cart", "ok then add the same one", "I want that one", "give me that dish", "wahi add kar do", "ye wala daal do", "add the dish please"])
    assert(pointsBack(text), text);
  for (const text of ["don't add that dish", "add that dish?", "add that dish without nuts", "add butter chicken", "add", "ok", "I don't want that one"])
    assert(!pointsBack(text), text);
  for (const text of ["suggest me something sweet", "Suggest a dessert", "mujhe kuch meetha chahiye", "can you suggest something sweet?", "I want to eat sweet"])
    assert.deepEqual(craving(text), { sweet: true, spicy: false }, text);
  assert.deepEqual(craving("something spicy"), { sweet: false, spicy: true });
  for (const text of ["something not sweet", "sweet corn soup", "something sweet under 200", "suggest something", "remove the sweet dish", "no sweets"])
    assert.equal(craving(text), undefined, text);
  for (const text of ["something not sweet", "I don't want sweets", "sweet corn soup", "meetha nahi chahiye"]) assert(!wantsSweet(text), text);
  assert(describesOnly("spicy food") && describesOnly("sweet dish") && !describesOnly("Rasmalai") && !describesOnly("sweet corn"));
});

test("quantity changes", () => {
  const cases: [string, object | undefined][] = [
    ["one more", { by: 1 }], ["add another one", { by: 1 }], ["add 2 more", { by: 2 }], ["ek aur", { by: 1 }],
    ["ek aur add karo", { by: 1 }], ["increase it by one", { by: 1 }], ["one less", { by: -1 }], ["remove one", { by: -1 }],
    ["ek kam karo", { by: -1 }], ["ek hata do", { by: -1 }], ["reduce by 2", { by: -2 }], ["reduce to 2", { to: 2 }],
    ["increase quantity to 3", { to: 3 }], ["only one please", { to: 1 }], ["make it one", { to: 1 }], ["I need 3 of these", { to: 3 }],
    ["do kar do", { to: 2 }], ["teen kar do", { to: 3 }], ["make them two", { to: 2 }],
    ["add one more dosa", undefined], ["one more?", undefined], ["don't add another", undefined], ["kar do", undefined], ["remove one dosa", undefined],
  ];
  for (const [text, expected] of cases) assert.deepEqual(amountChange(text), expected, text);
});

test("cart questions, checkout and small talk", () => {
  for (const text of ["what's in my cart?", "What’s in my cart", "show my cart", "cart dikhao", "my cart"]) assert.equal(cartQuestion(text), "cart", text);
  for (const text of ["how much is it?", "what's my total?", "kitna hua?", "total"]) assert.equal(cartQuestion(text), "total", text);
  for (const text of ["how long will it take?", "kitna time lagega?", "how long until it arrives?"]) assert.equal(cartQuestion(text), "time", text);
  for (const text of ["clear my cart", "how much is butter chicken?", "add to my cart"]) assert.equal(cartQuestion(text), undefined, text);
  for (const text of ["proceed to checkout", "I want to order now", "that's all, place the order"]) assert(wantsCheckout(text), text);
  for (const text of ["I want to order pizza", "don't place the order", "place the order?", "order something"]) assert(!wantsCheckout(text), text);
  assert.equal(smallTalk("hello bhai"), "hello");
  assert.equal(smallTalk("what can you do?"), "help");
  assert.equal(smallTalk("no thanks"), undefined);
});

test("limits on their own, ranges, comparisons and choices", () => {
  const price = (value: number, inclusive: boolean) => ({ price: { value, inclusive } });
  for (const text of ["below 300", "under ₹300", "less than 300 rupees", "300 se kam", "Below 300 please"])
    assert.deepEqual(bareLimit(text), price(300, false), text);
  for (const text of ["max 300", "upto 300", "within 300", "not more than 300", "my budget is 300", "300 ke andar", "₹300 tak"])
    assert.deepEqual(bareLimit(text), price(300, true), text);
  assert.deepEqual(bareLimit("under 1,500"), price(1500, false));
  assert.deepEqual(bareLimit("in 20 minutes"), { minutes: { value: 20, inclusive: true } });
  assert.deepEqual(bareLimit("something between 200 and 300"), price(300, true));
  for (const text of ["dosa below 300", "300", "below 300?", "not below 300", "within 5 km", "under 10 people"]) assert.equal(bareLimit(text), undefined, text);
  assert.deepEqual(priceRange("something between 200 and 300"), { low: 200, high: 300 });
  assert.equal(priceRange("between 20 and 30 minutes"), undefined);
  assert.equal(compares("show me something cheaper"), "cheaper");
  assert.equal(compares("something less spicy"), "milder");
  for (const text of ["Add that one instead", "okay, I'll take this instead"]) assert(takesInstead(text), text);
  for (const text of ["add that one", "add that one instead?", "add a dosa instead", "don't add that one instead"]) assert(!takesInstead(text), text);
  assert.equal(compares("something spicier"), "spicier");
  assert.equal(compares("not this one"), "other");
  for (const text of ["cheapest dosa", "something spicy", "swap one for something less spicy"]) assert.equal(compares(text), undefined, text);
  assert.equal(picks("the second one"), 1);
  assert.equal(picks("add the first one"), 0);
  assert.equal(picks("the fifth one"), 4);
  assert.equal(picks("second thoughts"), undefined);
});

test("asking for several dishes at once", () => {
  const cases: [string, number, boolean][] = [
    ["give me 2-3 more reference regarding sweet dishes", 3, true], ["give me 2-3 more sweet dishes", 3, true],
    ["suggest two or three more desserts", 3, true], ["can you show me 3 more options?", 3, true], ["show me 5 sweet dishes", 5, false],
    ["do teen aur meetha dikhao", 3, true], ["some more options", 3, true], ["show me other options", 3, true],
    ["suggest some desserts", 3, false], ["give me 9 options", 5, false], ["2 spicy dishes under 300", 2, false],
  ];
  for (const [text, count, more] of cases) {
    const found = wantsSeveral(text);
    assert.deepEqual(found && [found.count, found.more], [count, more], text);
  }
  for (const text of ["give me 2-3 more reference regarding sweet dishes", "2-3 more sweet dishes", "do teen aur meetha dikhao", "suggest some desserts"])
    assert.deepEqual(craving(wantsSeveral(text)!.rest), { sweet: true, spicy: false }, text);
  // Quantities, people, times and single dishes are not a request for a list.
  for (const text of ["2 more", "add 2 more", "give me 2", "suggest me something sweet", "another one", "dinner for 2-3 people", "in 20 minutes", "make it two",
    "add 2 Masala Dosa", "no more dishes", "I don't want other dishes", "2-3 more people are coming"])
    assert.equal(wantsSeveral(text), undefined, text);
});
