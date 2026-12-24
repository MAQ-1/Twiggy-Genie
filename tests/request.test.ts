import { test } from "node:test";
import assert from "node:assert/strict";
import { interpretRequest, cuisineMatches, similarity } from "../server/request";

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
