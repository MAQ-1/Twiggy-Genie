import { test } from "node:test";
import assert from "node:assert/strict";
import {
  chatReply,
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

test("chat replies stay friendly and never state a fact or an action", () => {
  for (const text of [
    "I'm doing great, thanks for asking! What are you craving today?",
    "Main badhiya hoon! Aaj kya khane ka mann hai?",
    "Why did the tomato blush? It saw the salad dressing! Feel free to tell me what you're craving.",
    "I can't write code, but I'm here to help you order. Something spicy, maybe?",
    "Long day? I'll help you find some comfort food.",
  ])
    assert.equal(chatReply(text), text);
  // The first two are questions a live model asked and the app threw away.
  for (const text of [
    "I can't confirm that for you — would you like me to look for a sugar-free alternative instead?",
    "Got it — veg, but do you want it really spicy or with no spice at all?",
    "Would you prefer veg or non-veg?", "Are you vegetarian?", "Aapko veg chahiye ya non-veg?",
  ])
    assert.equal(chatReply(text), text);
  // A question mark does not make a claim about food acceptable.
  for (const text of [
    "It's veg, do you want it?", "That is vegetarian. Do you want it?", "Would you like the nut-free one?", "Nut-free and tasty, do you want it?",
    "Would you like nut-free Masala Dosa?", "Is it safe, do you want it?", "I found a jain option, would you like it?", "Yeh veg hai, chahiye?", "Do you want it? It has no nuts.",
  ])
    assert.equal(chatReply(text), undefined, text);
  assert.equal(chatReply("  Hi!\n\nHungry? "), "Hi! Hungry?");
  for (const text of [
    undefined, "", "  ",
    "Done, I've ordered that for you!", "Your order is confirmed.", "Order place ho gaya!", "Maine add kar diya.",
    "I'll add that to your cart.", "I’m placing your order now.", "Your food is on its way!", "Main abhi order kar deta hoon.",
    "Try our Butter Chicken!", "Sweet Corner 85 is lovely.", "Lunch for just ₹99!", "You get 20 percent off.", "Here is a coupon for you.",
    "Don't worry, it is safe for you.", "That has no peanuts.", "It's nut-free.", "All our food is gluten free.", "It is vegetarian.",
    "See https://example.org", "**Hello**",
  ])
    assert.equal(chatReply(text), undefined, text);
});
