import { test } from "node:test";
import assert from "node:assert/strict";
import {
  allergyAnswer,
  approves,
  asksAbout,
  claimsAllergy,
  declines,
  deniesAllergy,
  explicitRules,
  hasAllergy,
  hinglish,
  liftsLimit,
  mentionsDiet,
  namedAllergy,
  negative,
  newLimit,
  onlyNamesDish,
  partialDiets,
  removeCount,
  swapCount,
  statedAllergens,
  statedLimits,
  trimAllergen,
  unsureAllergy,
} from "../server/statements";
import { menuPhrase, withoutDishNames } from "../server/catalogue";
import { normalize } from "../server/policy";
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

test("a diet that only part of a group follows is not everyone's", () => {
  const cases: [string, object[]][] = [
    ["feed 6 people, 2 are vegetarian, everything under 1500 total", [{ diet: "veg", count: 2 }]],
    ["dinner for 6 people, 2 vegetarian and 4 non-veg", [{ diet: "veg", count: 2 }]],
    ["4 of us, 2 are veg and 2 are jain", [{ diet: "veg", count: 2 }, { diet: "jain", count: 2 }]],
    ["food for 5, one of them is vegan", [{ diet: "vegan", count: 1 }]],
    ["6 people, two don't eat meat", [{ diet: "veg", count: 2 }]],
    ["hum 6 log hain, 2 veg hain", [{ diet: "veg", count: 2 }]],
    ["plan for 4 friends, some are vegetarian", [{ diet: "veg", count: undefined }]],
    ["2 are vegetarian", [{ diet: "veg", count: 2 }]],
  ];
  for (const [text, shares] of cases) {
    assert.deepEqual(partialDiets(text).shares, shares, text);
    assert.equal(explicitRules(text).diet, undefined, text);
    assert.equal(explicitRules(text).allergens, undefined, text);
    assert(!mentionsDiet(text), text);
  }
  // Everyone, or no sign that anyone else is eating. The rule then covers the whole chat.
  for (const text of [
    "dinner for 2 vegetarians", "we are 4 vegetarians", "dinner for 6 people, all vegetarian", "6 people, all 6 are vegetarian", "both of us are vegetarian",
    "the two of us are vegetarian", "4 people are vegetarian", "dinner for 6 people, veg, no nuts", "Show me three vegetarian South Indian dishes", "I am vegetarian",
  ]) {
    assert.deepEqual(partialDiets(text).shares, [], text);
    assert.equal(explicitRules(text).diet, "veg", text);
  }
  // The person typing still counts, and so does anyone's allergy.
  assert.equal(explicitRules("we are 6, one is jain and I am vegetarian").diet, "veg");
  assert.deepEqual(explicitRules("feed 6 people, 2 are allergic to peanuts").allergens, ["peanuts"]);
});

test("turning an order down takes more than the word no", () => {
  for (const text of ["actually no", "Actually, no.", "no actually", "hmm no", "nah", "no"]) assert(negative.test(text) && declines(text), text);
  // These only make sense while an order waits.
  for (const text of ["never mind", "don't place it", "please don't order", "cancel", "I changed my mind", "not now"]) assert(!negative.test(text) && declines(text), text);
  for (const text of ["yes", "actually yes", "no, wait", "actually no, make it two", "no onions", "cancel my dosa", "don't add nuts"]) assert(!declines(text), text);
});

test("a swap moves part of a line only when the user gives a number", () => {
  for (const [text, count] of [
    ["swap one for something milder", 1], ["Replace just 2 dosas with idli", 2], ["change two of them to idli", 2],
    ["swap it for a milder one", undefined], ["replace the dosa with two idlis", undefined], ["Replace it with something less spicy", undefined],
  ] as const) assert.equal(swapCount(text), count, text);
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

test("reactions and intolerances count as allergies", () => {
  const cases: [string, string[]][] = [
    ["Peanuts make me swell up", ["peanuts"]],
    ["Peanuts give me a reaction", ["peanuts"]],
    ["I cannot tolerate dairy", ["dairy"]],
    ["I react badly to shellfish", ["shellfish"]],
    ["I can't digest milk", ["milk"]],
    ["I can’t digest milk", ["milk"]],
    ["I get hives from eggs", ["eggs"]],
    ["peanuts could kill me", ["peanuts"]],
    ["I have celiac disease", ["gluten"]],
    ["I'm coeliac", ["gluten"]],
    ["kaju se problem hoti hai", ["kaju"]],
    ["mujhe doodh se dikkat hai", ["doodh"]],
    ["मुझे दूध से दिक्कत है", ["doodh"]],
    ["doodh khane se pet dard hota hai", ["doodh"]],
    ["doodh hazam nahi hota", ["doodh"]],
    ["My throat closes when I eat peanuts", ["peanuts"]],
    ["When I eat eggs I get a rash", ["eggs"]],
    ["dairy doesn't agree with me", ["dairy"]],
    ["milk and eggs make me sick", ["eggs", "milk"]],
    ["peanut butter gives me hives", ["peanut"]],
    ["Prawn curry gives me hives", ["prawn"]],
    ["I'm sensitive to gluten", ["gluten"]],
    ["I've got a problem with dairy and eggs", ["dairy", "eggs"]],
    ["fish curry makes me vomit", ["fish"]],
    ["Is this ok? Peanuts give me a reaction", ["peanuts"]],
    ["Peanuts make me sick but I love eggs", ["peanuts"]],
  ];
  for (const [text, expected] of cases) {
    assert(claimsAllergy(text), text);
    assert.deepEqual(explicitRules(text), { allergens: explicitRules(text).allergens }, text);
    assert.deepEqual([...(explicitRules(text).allergens ?? [])].sort(), expected, text);
  }
  assert.deepEqual(normalize(["celiac", "Coeliac disease"]), { excluded: ["gluten"], unsupported: [] });
  // A food Twiggy can't check is still named, so ordering can pause.
  assert.equal(namedAllergy("Kiwi gives me hives"), "Kiwi");
  assert.equal(namedAllergy("I react badly to kiwi"), "kiwi");
  assert.equal(namedAllergy("I might be allergic to something"), undefined);
  assert.equal(namedAllergy("it gives me a rash"), undefined);
  assert(claimsAllergy("it gives me a rash"));
});

test("avoiding a food reads every food Twiggy knows", () => {
  const cases: [string, string[]][] = [
    ["No peanuts or cashews please", ["cashews", "peanuts"]],
    ["I cannot eat cashews", ["cashews"]],
    ["no cashews", ["cashews"]],
    ["avoid almonds", ["almonds"]],
    ["no peanuts, cashews or prawns", ["cashews", "peanuts", "prawns"]],
    ["wheat free lunch", ["wheat"]],
    ["bina kaju ke", ["kaju"]],
    ["काजू नहीं चाहिए", ["kaju"]],
    ["My son can't have nuts", ["nuts"]],
    ["my friend is allergic to eggs", ["eggs"]],
  ];
  for (const [text, expected] of cases) assert.deepEqual(statedAllergens(text).sort(), expected, text);
});

test("ordinary sentences never become an allergy", () => {
  for (const text of [
    "Does this contain peanuts?",
    "I love peanuts",
    "Egg Biryani",
    "no onion, egg biryani please",
    "I'm not allergic to milk",
    "I don't have an allergy",
    "I don't have a nut allergy",
    "I'm not lactose intolerant",
    "I don't have celiac disease",
    "Pizza is making me happy",
    "the traffic is killing me",
    "The delivery was a problem",
    "I have a problem with my egg fried rice order",
    "peanuts give me energy",
    "peanuts don't make me sick",
    "eggs never give me hives",
    "doodh se problem nahi hai",
    "Can eggs make me sick?",
    "will this make me sick?",
    "I'm sick of eggs",
    "I can't handle spicy food",
    "no paneer please",
    "this heat makes me tired, show me something cold",
    "butter chicken makes me happy",
    "I can't wait for the egg roll",
    "milk cake dikhao",
  ]) {
    assert(!claimsAllergy(text), text);
    assert.deepEqual(explicitRules(text), {}, text);
  }
});

test("an unsure allergy is told apart from a certain one", () => {
  for (const text of [
    "I might be allergic to nuts", "nut allergy maybe", "I think I'm allergic to eggs", "I'm allergic to eggs, I think",
    "not sure if I'm allergic to milk", "I don't know if I'm allergic to soy", "shayad mujhe doodh se allergy hai", "I might be allergic to something",
  ])
    assert(unsureAllergy(text), text);
  for (const text of [
    "I'm allergic to nuts", "peanuts could kill me", "I'm allergic to nuts, maybe show me a dosa", "maybe a dosa", "I might want nuts",
  ])
    assert(!unsureAllergy(text), text);
  assert.deepEqual(explicitRules("I might be allergic to nuts").allergens, ["nuts"]);
  for (const text of ["no allergies", "I don't have any allergies", "I'm not allergic to anything", "false alarm", "koi allergy nahi hai"])
    assert(deniesAllergy(text), text);
  for (const text of ["I'm not allergic to milk", "no allergies except peanuts", "no", "do you check allergies?", "I'm allergic to nuts"])
    assert(!deniesAllergy(text), text);
  for (const text of ["I have an allergy", "I might be allergic to something", "I'm allergic to something, what can I eat?", "it gives me a rash"])
    assert(hasAllergy(text), text);
  for (const text of ["what allergens do you check?", "which allergens can I filter by?", "do you handle allergies?", "I have no allergies"])
    assert(!hasAllergy(text), text);
  assert.deepEqual(allergyAnswer("peanuts"), ["peanuts"]);
  assert.deepEqual(allergyAnswer("I think nuts and milk"), ["nuts", "milk"]);
  assert.deepEqual(allergyAnswer("shayad kaju"), ["kaju"]);
  for (const text of ["paneer dish dikhao", "add egg biryani", "dosa", "are nuts ok?"]) assert.equal(allergyAnswer(text), undefined, text);
});

test("only a limit the user means is read", () => {
  const price = (value: number, inclusive = false) => ({ price: { value, inclusive } });
  const minutes = (value: number, inclusive = true) => ({ minutes: { value, inclusive } });
  const cases: [string, object][] = [
    ["Keep it under ₹300, not under ₹500", price(300)],
    ["keep it under 300 not under 500", price(300)],
    ["not under 500 but under 300", price(300)],
    ["Don't change my limit to under ₹600", {}],
    ["don’t change it from under 300 to under 600", {}],
    ["within 30 minutes, not within 60 minutes", minutes(30)],
    ["under 600 nahi, under 300", price(300)],
    ["Is this under ₹500?", {}],
    ["Does it arrive within 60 minutes?", {}],
    ["can it arrive within 60 minutes?", {}],
    ["Is this ok? under 300 please", price(300)],
    ["What can I get under ₹900?", price(900)],
    ["₹300 including delivery", price(300, true)],
    ["total 300 all inclusive", price(300, true)],
    ["300 all in", price(300, true)],
    ["under 300 including delivery", price(300)],
    ["don't go over 300", price(300, true)],
    ["never above 300", price(300, true)],
    ["can't spend more than 300", price(300, true)],
    ["nothing over 300 please", price(300, true)],
    ["₹300 se zyada nahi", price(300, true)],
    ["no more than 30 minutes", minutes(30)],
    ["Under ₹300 or maybe under ₹400", price(300)],
    ["Earlier I said under 600 but now under 300", price(300)],
    ["Earlier I said under 300 but now under 600", price(600)],
    ["My friend's budget is under 900", {}],
    ["my sister said \"under 900\" to me", {}],
    ["no peanuts under 300", { ...price(300), allergens: ["peanuts"] }],
    ["not spicy under 300", price(300)],
    ["dinner for my friend under 300", price(300)],
  ];
  for (const [text, expected] of cases) assert.deepEqual(explicitRules(text), expected, text);
  for (const text of ["300", "biryani 300", "I can't eat more than 2 rotis", "I don't mind going over 300", "it was 300 yesterday"])
    assert.deepEqual(explicitRules(text), {}, text);
  assert.deepEqual(statedLimits("Under ₹300 or maybe under ₹400").conflicts, ["price"]);
  assert.deepEqual(statedLimits("Keep it under ₹300, not under ₹500").conflicts, []);
  // A limit the user only mentioned must not come back through the model either.
  assert.deepEqual(statedLimits("Is this under ₹500?").mentioned, [{ kind: "price", value: 500 }]);
  assert.deepEqual(statedLimits("under ₹500").mentioned, []);
});
