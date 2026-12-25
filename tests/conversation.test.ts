import { test } from "node:test";
import assert from "node:assert/strict";
import {
  currentSuggestion,
  relatedness,
  simpleFood,
  wantsPreview,
  wantsSuggestion,
} from "../server/conversation";
import { affirmative } from "../server/statements";

test("cart replies cannot approve checkout or accept conditions implicitly", () => {
  for (const text of [
    "ok then just add that what is available here",
    "yes add that to my cart",
    "yes, add it",
    "please put this one in my basket",
    "add that one please",
  ]) {
    assert(wantsSuggestion(text), text);
    assert(!affirmative.test(text));
  }
  for (const text of [
    "don't add that",
    "yes but add that later",
    "yes add that?",
    "add that without peanuts",
    "add that if under 100",
    "yes add that and order it",
  ])
    assert(!wantsSuggestion(text), text);
  for (const text of [
    "give me a fresh order preivew first",
    "preview",
    "show me my cart preview",
    "can I get a fresh preview?",
  ])
    assert(wantsPreview(text), text);
  assert(!wantsPreview("do not show a preview"));
});

test("offers expire and must match the shown suggestion and cart revision", () => {
  const offer = {
    key: "visible",
    expires: Date.now() + 60000,
    id: "D1104",
    price: 170,
    revision: 3,
    restaurantId: "R045",
    venue: "Chaat Corner 45",
  };
  assert(currentSuggestion(offer, "visible", 3));
  assert(!currentSuggestion(offer, "other-tab", 3));
  assert(!currentSuggestion(offer, null, 3));
  assert(!currentSuggestion(offer, "visible", 4));
  assert(!currentSuggestion({ ...offer, expires: 0 }, "visible", 3));
  assert(!currentSuggestion(undefined, "visible", 3));
});

test("suggest related food for the Delhi conversation and preserve restrictions", () => {
  const chocolate = simpleFood("add some fruits and nuts choclates")!.dish;
  assert(relatedness(chocolate, "Chocolate Brownie") > relatedness(chocolate, "Chicken Kathi Roll"));
  assert(relatedness("biryani", "Jeera Rice") > relatedness("biryani", "Chicken Kathi Roll"));
  for (const text of ["add biryani", "kathi roll", "chicken kathi roll"])
    assert.equal(simpleFood(text)?.action, "suggest");
  assert.equal(simpleFood("add chocolate without nuts"), undefined);
  assert.equal(simpleFood("chicken kathi roll under 100"), undefined);
});
