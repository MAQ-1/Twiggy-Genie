import { test } from "node:test";
import assert from "node:assert/strict";
import { interpretRequest, impossibleCount, cuisineMatches, similarity } from "../server/request";
import { tidy } from "../server/intent";

test("vague preferences need clarification, constrained meals do not", () => {
  for (const text of ["Something good!", "suggest anything nice", "something nice"])
    assert.equal(interpretRequest(text, { action: "suggest" }).action, "clarify");
  for (const text of [
    "gluten free Jain lunch",
    "a vegetarian dinner without dairy under 350",
    "jain food, gluten free",
  ]) {
    const input = interpretRequest(text, { action: "clarify", dish: "food" });
    assert.equal(input.action, "suggest");
    assert.equal(input.dish, undefined);
  }
  assert.equal(interpretRequest("Add a vegetarian dinner", { action: "add" }).action, "add");
  assert.equal(interpretRequest("something spicy", { action: "suggest" }).action, "suggest");
});

test("a numeric substring cannot become a second restriction", () => {
  const price = { value: 350, inclusive: false };
  for (const value of [0, 5, 35, 50]) {
    const input = interpretRequest("dinner under 350", {
      action: "suggest",
      restrictions: { price, minutes: { value, inclusive: true } },
    });
    assert.deepEqual(input.restrictions, { price });
  }
  const minutes = { value: 30, inclusive: true };
  assert.deepEqual(
    interpretRequest("under 350 in 30 min", { action: "suggest", restrictions: { price, minutes } })
      .restrictions,
    { price, minutes },
  );
});

test("the text decides the restaurant, the verb and impossible counts", () => {
  const at = interpretRequest("add Gulab Jamun from Biryani Express 31", { action: "add", restaurant: "Express" });
  assert.equal(at.restaurant, "Biryani Express 31");
  assert.equal(at.cuisine, undefined);
  for (const text of ["idli hata do", "ek idli hata do"])
    assert.deepEqual(interpretRequest(text, { action: "preview", restaurant: "Hata Do" }), { action: "remove", dish: "idli" });
  assert.equal(interpretRequest("remove the dosa", { action: "add", dish: "dosa" }).action, "remove");
  assert.equal(interpretRequest("don't add Masala Dosa", { action: "add", dish: "Masala Dosa" }).action, "clarify");
  assert.equal(interpretRequest("add dosa", { action: "add", dish: "dosa", checkout: true }).checkout, undefined);
  assert.equal(interpretRequest("chicken under 200", { action: "add", dish: "chicken" }).action, "suggest");
  for (const text of ["2 masala dosa", "I want a masala dosa", "mujhe masala dosa chahiye"])
    assert.equal(interpretRequest(text, { action: "add", dish: "masala dosa" }).action, "add", text);
  assert.equal(interpretRequest("let's go with that dosa", { action: "preview", dish: "Masala Dosa" }).action, "add");
  assert.equal(interpretRequest("Order something spicy", { action: "preview" }).action, "suggest");
  assert.equal(interpretRequest("kuch teekha khana hai", { action: "suggest" }).spicy, true);
  assert.equal(interpretRequest("something not spicy", { action: "suggest", spicy: true }).spicy, undefined);
  // The recorded reply to this message. The model understood it and the app did not.
  const typed = interpretRequest("biriyni bt nt 2 spicy n cheep plzz", { action: "suggest", dish: "biryani", aspect: "price", than: "cheaper", spicy: false });
  assert.deepEqual([typed.spicy, typed.mild, typed.dish], [undefined, true, "biryani"]);
  for (const text of ["biryani not too spicy", "biryani, spicy nahi chahiye", "I don't want it too spicy", "no spice please"])
    assert.equal(interpretRequest(text, { action: "suggest", dish: "biryani", spicy: true }).mild, true, text);
  // Some models send false for everything, so it can't cancel a plain request for heat.
  for (const text of ["spicy biryani", "spicy biryani no onion", "it was not spicy enough", "why not spicy biryani"]) {
    const { spicy, mild } = interpretRequest(text, { action: "suggest", dish: "biryani", spicy: false });
    assert.deepEqual([spicy, mild], [true, undefined], text);
  }
  assert.equal(impossibleCount("add 100 dosas"), 100);
  assert.equal(impossibleCount("add -2 dosas"), -2);
  for (const text of ["add 2 dosas", "I want 100 rupees off", "make it 50", "add dosa from Royal Co 119"])
    assert.equal(impossibleCount(text), undefined, text);
});

test("preserve specific varieties and separate cuisine searches from restaurant lists", () => {
  const dessert = interpretRequest("a dessert under 150", { action: "list", dish: "a dessert" });
  assert.equal(dessert.action, "suggest");
  assert.equal(dessert.dish, undefined);
  assert(cuisineMatches("Desserts", dessert.cuisine));
  assert.equal(interpretRequest("show me dessert places", { action: "suggest" }).action, "list");
  const chinese = interpretRequest("Chinese food without soy", { action: "suggest", dish: "Chinese food" });
  assert.equal(chinese.dish, undefined);
  assert(!cuisineMatches("Biryani", chinese.cuisine));
  const named = interpretRequest("chicken biryani for two", { action: "add", dish: "biryani" });
  assert.equal(named.dish, "chicken biryani");
  assert.equal(named.action, "suggest");
  assert(similarity("Veg Dum Biryani", named.dish) > similarity("Idli", named.dish));
});

test("a diet is never searched for as a dish or a cuisine", () => {
  for (const extra of [{ cuisine: "Jain" }, { dish: "Jain" }, { dish: "jain food" }, { dish: "Jain-friendly food", cuisine: "Jain" }])
    for (const action of ["suggest", "add"] as const) {
      const { dish, cuisine, action: next } = interpretRequest("jain food, gluten free", { action, ...extra });
      assert.deepEqual([next, dish, cuisine], ["suggest", undefined, undefined], JSON.stringify(extra));
    }
  for (const dish of ["veg biryani", "jain pav bhaji", "non veg food"]) assert.equal(interpretRequest(dish + " please", { action: "suggest", dish }).dish, dish);
});

test("small talk never hides a dish, an edit or an invented limit", () => {
  const chat = (text: string, extra = {}) => interpretRequest(text, { action: "chat", reply: "Hello!", ...extra }).action;
  for (const text of ["how are you?", "tell me a joke", "you're so sweet", "main bore ho raha hoon"]) assert.equal(chat(text), "chat", text);
  for (const text of ["bro just add it na", "remove it yaar", "my friend loves butter chicken"]) assert.equal(chat(text), "clarify", text);
  const limits = { restrictions: { price: { value: 200, inclusive: true } } };
  assert.equal(interpretRequest("how are you?", { action: "chat", ...limits }).restrictions?.price, undefined);
  assert.equal(tidy({ action: "chat", reply: "a".repeat(301) }).reply, undefined);
  assert.equal(tidy({ action: "chat", reply: "Hello!" }).reply, "Hello!");
});
