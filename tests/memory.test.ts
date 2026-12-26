import { test } from "node:test";
import assert from "node:assert/strict";
import { ObjectId } from "mongodb";
import { comparison, explanation, groupPlan } from "../server/compose";
import { chatReply } from "../server/conversation";
import { summary } from "../server/genie";
import { summarize, type Metric } from "../server/metrics";
import { recollect, relevant, type Shown } from "../server/memory";

const dish = (id: string, name: string, price: number, more: Partial<Shown> = {}): Shown => ({
  id, name, price, spice: 2, minutes: 20, rating: 4, venue: "Sweet Corner 85", restaurantId: "R085", ...more,
});
const dosa = dish("D1", "Masala Dosa (Large)", 272),
  idli = dish("D2", "Idli Sambar (Regular)", 409, { spice: 1, minutes: 25 });
let clock = Date.now() - 60 * 60_000;
const row = (said: string, dishes: Shown[] = [], reply = "Okay.") => ({
  owner: new ObjectId(), session: "s", at: new Date((clock += 1000)), expires: new Date(), said, reply, dishes,
});

test("recent exchanges and shown dishes are numbered in display order", () => {
  const rows = [row("dosa", [dosa]), row("something else", [idli])];
  const memo = recollect(rows, rows[0], "which was cheaper?", ["Cart: empty"]);
  assert.match(memo.context, /^Cart: empty\nConversation/);
  assert.match(memo.context, /#1 Masala Dosa \(Large\)[^]*#2 Idli Sambar/);
  assert.deepEqual(memo.dishes.map((d) => d.id), ["D1", "D2"]);
});

test("after 20 messages only relevant history returns, and the first request is still known", () => {
  const rows = [row("I want masala dosa", [dosa]), ...Array.from({ length: 19 }, (_, i) => row("chat " + i))];
  const plain = recollect(rows, rows[0], "I feel tired", []);
  assert.equal(plain.retrieved, 0);
  assert.match(plain.context, /chat 18/);
  assert.doesNotMatch(plain.context, /chat 3\b/);
  for (const text of ["go back to the first one", "jo starting mein bola tha woh chahiye", "pehle wala dikhao"]) {
    const memo = recollect(rows, rows[0], text, []);
    assert.deepEqual(memo.dishes.map((d) => d.id), ["D1"], text);
    assert.match(memo.context, /I want masala dosa/, text);
  }
  assert.equal(relevant(rows.slice(1, 5), "hello there").length, 0);
});

test("the token budget drops chat before it ever drops a rule", () => {
  const rows = Array.from({ length: 6 }, (_, i) => row(("long message " + i + " ").repeat(20), [dosa, idli]));
  const facts = ["Rules already applied: no peanut", "Cart: empty"];
  const before = process.env.MAX_CONTEXT_TOKENS;
  process.env.MAX_CONTEXT_TOKENS = "200";
  const memo = recollect(rows, rows[0], "earlier one", facts);
  if (before === undefined) delete process.env.MAX_CONTEXT_TOKENS;
  else process.env.MAX_CONTEXT_TOKENS = before;
  assert(memo.context.startsWith(facts.join("\n")));
  assert(Buffer.byteLength(memo.context) < 800);
});

test("a remembered cart reply gives the model no address", () => {
  const address = { city: "Pune", line: "Flat 4, Masala Dosa Lane" };
  const cart = { items: [{ quantity: 1, name: "Masala Dosa", price: 272 }], restaurantName: "Sweet Corner 85", total: 272, etaMinutes: 19, warnings: [], address };
  const rows = [row("show my cart", [], summary(cart as never))];
  assert.match(rows[0].reply, /₹272 · 19 min$/);
  assert.doesNotMatch(recollect(rows, rows[0], "and now?", []).context, /Flat 4|Lane/);
});

test("comparisons and explanations state only the dish's own values", () => {
  assert.equal(comparison([dosa, idli], "price", false), "Masala Dosa (Large) is cheaper at ₹272, against ₹409 for Idli Sambar (Regular).");
  assert.match(comparison([dosa, idli], undefined, false), /cheaper[^]*faster[^]*spicier/);
  assert.match(comparison([dosa, idli], "rating", false), /level at rated 4/);
  assert.match(comparison([dosa, idli], "price", true), /sasta hai, ₹272/);
  const policy = { diets: [], excluded: [], unsupported: [], limits: { price: { value: 300, inclusive: false } } };
  const why = explanation({ ...dosa, why: "fastest" }, policy as never, false);
  assert.match(why, /₹272.*quickest match.*within your ₹300 limit/);
});

test("a group plan feeds everyone from one restaurant within the limit", () => {
  const { plan } = groupPlan([{ dishes: [dosa, idli] }], 5, (total) => total <= 2000);
  assert.equal(plan!.items.reduce((n, i) => n + i.quantity, 0), 5);
  assert.equal(plan!.total, plan!.items.reduce((n, i) => n + i.quantity * i.dish.price, 0));
  assert(plan!.total <= 2000);
  assert.deepEqual(groupPlan([{ dishes: [dosa] }], 5, (total) => total <= 1000), { plan: undefined, cheapest: 1360 });
});

test("a group plan gives the vegetarians in it enough they can eat", () => {
  const meat = [dish("M1", "Butter Chicken", 300, { rating: 5 }), dish("M2", "Fish Fry", 200, { rating: 4.9 }), dish("M3", "Rogan Josh", 250, { rating: 4.8 })];
  const suits = (d: Shown) => !d.id.startsWith("M");
  const count = (items: { dish: Shown; quantity: number }[], some = (d: Shown) => !!d) => items.filter((i) => some(i.dish)).reduce((n, i) => n + i.quantity, 0);
  for (const people of [2, 3, 6, 9])
    for (const limit of [Infinity, people * 280]) {
      const { plan } = groupPlan([{ dishes: [...meat, dosa, idli] }], people, (total) => total <= limit, [{ count: 2, suits }]);
      assert.equal(count(plan!.items), people);
      assert(count(plan!.items, suits) >= 2);
      assert.equal(new Set(plan!.items.map((i) => i.dish.id)).size, plan!.items.length);
      assert.equal(plan!.total, plan!.items.reduce((n, i) => n + i.quantity * i.dish.price, 0));
    }
  // A kitchen without anything for them is no use, however good it is.
  assert.equal(groupPlan([{ dishes: meat }], 6, () => true, [{ count: 2, suits }]).plan, undefined);
  // Asked for butter chicken, the vegetarians get something else from the same menu.
  const { plan } = groupPlan([{ dishes: meat.slice(0, 1), every: [...meat, dosa] }], 6, () => true, [{ count: 2, suits }]);
  assert.deepEqual(plan!.items.map((i) => [i.dish.id, i.quantity]).sort(), [["D1", 2], ["M1", 4]]);
});

test("wording may name a dish on screen, but never a price, another dish or an action", () => {
  const known = ["Masala Dosa (Large)"];
  assert(chatReply("Masala Dosa is a lovely choice for a rainy day!", known));
  for (const reply of ["Try Butter Chicken!", "Only ₹200!", "I've added it to your cart.", "Sure, adding that to your cart.", "It is safe for you.", "Order place ho gaya!", "मैंने आपका ऑर्डर दे दिया", "All set, your food will arrive soon!", "It only costs three hundred rupees."])
    assert.equal(chatReply(reply, known), undefined, reply);
});

test("metrics separate providers and turns without a model", () => {
  const call = { provider: "groq" as const, ok: true, input: 1000, output: 80, reasoning: 20, cached: 600, ms: 400, spent: 0 };
  const base = { at: new Date(), expires: new Date(), action: "suggest", tools: 2, retrieved: 0, contextTokens: 100, failed: false };
  const rows: Metric[] = [
    { ...base, ms: 100, calls: [] },
    { ...base, ms: 900, calls: [call], reason: "default" },
    { ...base, ms: 1900, retrieved: 1, reason: "groq rate limit", calls: [{ ...call, ok: false }, { ...call, provider: "paid", spent: 16000 }] },
  ];
  const report = summarize(rows);
  assert.equal(report.withoutModel, 1);
  assert.equal(report.fallbacks, 1);
  assert.equal(report.callsPerModelTurn, 1.5);
  assert.equal(report.paid.rupees, 0.016);
  assert.equal(report.groq.failed, 1);
});
