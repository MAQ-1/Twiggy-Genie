import { test } from "node:test";
import assert from "node:assert/strict";
import {
  approves,
  asksAbout,
  claimsAllergy,
  explicitRules,
  hinglish,
  liftsLimit,
  mentionsDiet,
  newLimit,
  onlyNamesDish,
  removeCount,
  statedAllergens,
  trimAllergen,
} from "../server/statements";
import { menuPhrase, withoutDishNames } from "../server/catalogue";
import { interpretRequest } from "../server/request";
import { followUp, politeRequest } from "../server/genie";

test("only a whole-message approval counts as consent", () => {
  for (const text of [
    "yes",
    "Yes!",
    "haan",
    "yes please",
    "yes, place the order",
    "confirm",
    "I confirm",
    "confirm my order",
    "haan kar do",
    "ok, place the order",
    "go ahead",
    "yes, go ahead and place it",
    "place my order please",
  ])
    assert(approves(text), text);
  for (const text of [
    "",
    "yes?",
    "confirm?",
    "yes but wait",
    "yes, but remove the dosa",
    "no",
    "ok",
    "don't place the order",
    "do not confirm",
    "place the order later",
    "yes, place the order if it is under 300",
    "yes add that to my cart",
    "haan, 600 tak theek hai",
    "should I confirm",
    "yes yes",
  ])
    assert(!approves(text), text);
});

test("allergy statements keep every allergen", () => {
  const cases: [string, string[]][] = [
    ["I'm allergic to milk and cashews", ["milk", "cashews"]],
    ["I am allergic to paneer, soy and fish. Suggest lunch", ["soy", "paneer", "fish"]],
    ["nut allergy", ["nut"]],
    ["I have a peanut allergy and no dairy", ["peanut", "dairy"]],
    ["lactose intolerant", ["lactose"]],
    ["no allergies except peanuts", ["peanuts"]],
    ["I'm allergic to milk, no other allergies", ["milk"]],
    ["I'm not allergic to milk but allergic to eggs", ["eggs"]],
    ["peanuts mat daalna", ["peanuts"]],
    ["avoid shrimp", ["shrimp"]],
    ["gluten, soy and dairy free lunch", ["gluten", "soy", "dairy"]],
    ["no onion, eggs or milk", ["eggs", "milk"]],
    ["veg, no peanuts under 300 in 30 minutes", ["peanuts"]],
    ["dosa without nuts please", ["nuts"]],
    ["I can't eat eggs", ["eggs"]],
  ];
  for (const [text, expected] of cases) assert.deepEqual(statedAllergens(text).sort(), expected.sort(), text);
  for (const text of [
    "no onion, egg biryani please",
    "no onion and egg fried rice please",
    "no allergies, egg biryani please",
    "I don't have any allergies. Egg biryani please",
    "I'm not allergic to milk",
    "free delivery on egg biryani",
    "Butter Chicken",
  ])
    assert.deepEqual(statedAllergens(text), [], text);
  assert(!claimsAllergy("no known allergies"));
  assert(claimsAllergy("I have an allergy"));
});

test("a model allergen is dropped only when it is part of a dish name", () => {
  assert(onlyNamesDish("egg", "no onion, egg biryani please"));
  assert(onlyNamesDish("eggs", "Egg Fried Rice"));
  for (const text of [
    "I hate eggs, show egg biryani",
    "I'm allergic to egg biryani",
    "I can't have egg biryani",
  ])
    assert(!onlyNamesDish("egg", text), text);
  assert(!onlyNamesDish("cashews", "no onion, egg biryani please"));
});

test("dish names never set a diet and several diets mean the strictest", () => {
  assert.equal(explicitRules("I am vegetarian and jain").diet, "jain");
  assert.equal(explicitRules("eggetarian or vegetarian").diet, "veg");
  assert.equal(explicitRules("I'm eggetarian").diet, "eggetarian");
  assert.equal(explicitRules("I'm jain, nothing non-veg").diet, "jain");
  assert.equal(explicitRules("I'm vegetarian. Veg Hakka Noodles please").diet, "veg");
  for (const text of [
    "Veg Hakka Noodles",
    "veg hakka  noodles",
    "Suggest Veg Dum Biryani (Large) from Royal Hub 3",
    "add veg biryani",
    "2 veg manchurians",
    "I am not vegetarian",
    "non-veg food",
    "non vegetarian dinner",
  ]) {
    assert.equal(explicitRules(text).diet, undefined, text);
    assert(!mentionsDiet(text), text);
  }
  assert.equal(withoutDishNames("masala dosas").trim(), "");
  assert(menuPhrase("masala dosas"));
});

test("price and time limits read numbers with their units", () => {
  const price = (value: number, inclusive = false) => ({ price: { value, inclusive } });
  const minutes = (value: number, inclusive = true) => ({ minutes: { value, inclusive } });
  const cases: [string, object][] = [
    ["biryani under ₹1,500", price(1500)],
    ["biryani under 1,00,000", price(100000)],
    ["under Rs 500", price(500)],
    ["under Rs. 500", price(500)],
    ["up to INR 500", price(500, true)],
    ["max INR500", price(500, true)],
    ["under 1.5k", price(1500)],
    ["within ₹500", price(500, true)],
    ["within 500 rupees", price(500, true)],
    ["biryani within 1 hour", minutes(60)],
    ["within an hour", minutes(60)],
    ["in half an hour", minutes(30)],
    ["within 1 hour 30 mins", minutes(90)],
    ["under 1.5 hours", minutes(90, false)],
    ["within 30min", minutes(30)],
    ["under 500rs", price(500)],
    ["under 350 in 30 min", { ...price(350), ...minutes(30) }],
  ];
  for (const [text, expected] of cases) assert.deepEqual(explicitRules(text), expected, text);
  for (const text of ["within 5 km", "under 10 people", "in 2 plates", "within 500", "in 30", "max 3 dishes"])
    assert.deepEqual(explicitRules(text), {}, text);

  const model = (text: string, restrictions: object) =>
    interpretRequest(text, { action: "suggest", restrictions }).restrictions;
  assert.deepEqual(model("food within 5 km for 8 people", { ...price(8), ...minutes(5) }), {});
  assert.deepEqual(model("budget 1,500", price(1500, true)), price(1500, true));
});

test("a bare number answers only Genie's own question", () => {
  for (const text of [
    "600",
    "₹600",
    "Rs. 600",
    "yes, 600 is fine",
    "haan, 600 tak theek hai",
    "ok 600",
    "up to 600",
  ])
    assert.equal(newLimit(text, true), 600, text);
  assert.equal(newLimit("1,600 rupees", true), 1600);
  for (const text of ["600", "yes, 600 is fine", "600?"])
    assert.equal(newLimit(text, false), undefined, text);
  assert.equal(newLimit("Haan, 600 tak theek hai", false), 600);
  for (const text of ["600?", "no, 600 is too much", "not 600", "30 minutes", "yes", "600 calories"])
    assert.equal(newLimit(text, true), undefined, text);
});

test("counts, doubling, polite requests and Hinglish", () => {
  assert.equal(removeCount("remove one Mysore Masala Dosa"), 1);
  assert.equal(removeCount("remove 2 dosas"), 2);
  assert.equal(removeCount("ek dosa hata do"), 1);
  for (const text of ["remove the last one", "remove Masala Dosa", "remove all dosas", "dosa hata do"])
    assert.equal(removeCount(text), undefined, text);
  assert.deepEqual(followUp("double it"), { action: "set", double: true });
  assert.equal(followUp("double it?"), undefined);
  assert.equal(politeRequest("can you add Masala Dosa (Large)?"), "add Masala Dosa (Large)");
  assert.equal(politeRequest("can you deliver?"), "can you deliver?");
  assert(hinglish("mujhe dosa chahiye"));
  assert(!hinglish("no thanks, show me the dal makhani"));
});

test("limits lift only on a clear request, and zero is never a limit", () => {
  for (const [text, kind] of [
    ["remove the limit", "all"], ["no limit", "all"], ["forget the budget", "price"],
    ["remove my price limit", "price"], ["clear the time limit", "minutes"], ["budget hata do", "price"],
  ])
    assert.equal(liftsLimit(text), kind, text);
  for (const text of ["remove the dosa", "remove my allergy limit", "no", "don't remove the limit", "is there a limit?"])
    assert.equal(liftsLimit(text), undefined, text);
  assert.equal(newLimit("increase the limit to 600", false), 600);
  assert.equal(newLimit("increase the time limit to 40", false), undefined);
  assert.equal(newLimit("0", true), undefined);
  assert.deepEqual(explicitRules("under 0"), {});
  assert.deepEqual(explicitRules("dosa under 300 from Royal Co 19"), { price: { value: 300, inclusive: false } });
});

test("questions about a dish are not restrictions, but a claim in a question is", () => {
  for (const text of ["is this vegetarian?", "does it contain nuts?", "isme doodh hai kya?", "Is Masala Dosa vegan?"]) {
    assert(asksAbout(text), text);
    assert.deepEqual(explicitRules(text), {}, text);
  }
  assert.deepEqual(explicitRules("I'm allergic to nuts, is this safe?").allergens, ["nuts"]);
  assert.deepEqual(explicitRules("is this ok? no dairy please").allergens, ["dairy"]);
  assert.equal(explicitRules("do you have jain food?").diet, "jain");
});

test("a model phrase is trimmed to its allergen only when nothing else is lost", () => {
  assert.deepEqual(trimAllergen("peanuts fine"), ["peanuts"]);
  assert.deepEqual(trimAllergen("doodh nahi chalega"), ["doodh"]);
  for (const name of ["kiwi", "peanuts and kiwi", "mustard seed oil"]) assert.deepEqual(trimAllergen(name), [name]);
});

test("Hinglish refusals, meat and vegan statements tighten restrictions", () => {
  assert.deepEqual(statedAllergens("main anda nahi khata"), ["anda"]);
  assert.deepEqual(statedAllergens("doodh aur kaju nahi chalega").sort(), ["doodh", "kaju"]);
  assert.deepEqual(statedAllergens("Egg Biryani nahi chahiye"), []);
  assert.deepEqual(explicitRules("vegan food please"), { diet: "veg", allergens: ["dairy", "egg"] });
  assert.deepEqual(explicitRules("I'm not vegan"), {});
  for (const text of ["I don't eat meat", "non-veg nahi khata", "no non-veg please"])
    assert.equal(explicitRules(text).diet, "veg", text);
});
