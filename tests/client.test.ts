import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import { describe, load, resume, save, type Conversation } from "../app/history";
import { poll } from "../app/poll";
import type { Update } from "../app/stream";
import { greeting, keeping } from "../app/greeting";

test("polls never overlap, survive failures and rerun when asked during a run", async (t) => {
  let running = 0;
  let most = 0;
  let runs = 0;
  const cart = poll(async () => {
    runs++;
    most = Math.max(most, ++running);
    await wait(160);
    running--;
    throw Error("offline");
  }, 20);
  // A failed check must still end the loop, or the test run never finishes.
  t.after(() => cart.stop());
  void cart.now();
  await wait(40);
  // Slower than the delay, so an interval would have started more by now.
  assert.equal(runs, 1);
  void cart.now();
  void cart.now();
  await wait(240);
  assert.equal(runs, 2);
  await wait(600);
  assert.ok(runs > 2);
  assert.equal(most, 1);
  cart.stop();
  const stopped = runs;
  await wait(100);
  assert.equal(runs, stopped);
});

function memory() {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  } as unknown as Storage;
}
const step = (state: "Running" | "Completed"): Update => ({
  activity: { id: 1, name: "place_order", label: "Checking confirmation", state },
});

const chat = (lines: Update[], at = Date.now(), suggestion?: string): Conversation => ({ id: randomUUID(), at, lines, suggestion });

test("a saved chat belongs to one account and flags an interrupted reply", () => {
  const storage = memory();
  const lines: Update[] = [{ text: "dosa", mine: true }, step("Completed"), { text: "Masala Dosa" }];
  const now = chat(lines, Date.now(), "key");
  save("a", { now }, storage);
  assert.deepEqual(load("a", storage).now, now);
  assert.deepEqual(load("b", storage).now.lines, []);
  save("a", { now: chat([...lines, { text: "yes", mine: true }, step("Running")]) }, storage);
  const restored = load("a", storage).now.lines;
  assert.equal(restored.length, 5);
  assert.ok(restored.at(-1)?.orders);
  assert.ok(!restored.some((line) => line.activity?.state === "Running"));
  storage.setItem("twiggy-chat", "{broken");
  assert.deepEqual(load("a", storage).now.lines, []);
  // The format used before chats had IDs.
  storage.setItem("twiggy-chat", JSON.stringify({ account: "a", lines }));
  assert.deepEqual(load("a", storage).now.lines, []);
});

test("saved chats drop the attached preview, so it can't be approved later", () => {
  const storage = memory();
  const review = { confirmationId: "old-preview" } as unknown as Update["review"];
  const old = chat([{ text: "Preview", review }]);
  save("a", { now: old, before: old }, storage);
  assert.doesNotMatch(storage.getItem("twiggy-chat")!, /old-preview/);
});

test("a chat resumes for ten minutes, is offered back that day and is gone the next", () => {
  const noon = new Date(2026, 11, 26, 12).getTime();
  const minute = 60_000;
  const now = chat([{ text: "dosa", mine: true }], noon);
  const chats = { now };
  assert.equal(resume(chats, noon + 10 * minute - 1), chats);

  const later = resume(chats, noon + 10 * minute);
  assert.deepEqual(later.now.lines, []);
  assert.notEqual(later.now.id, now.id);
  assert.equal(later.before, now);
  // Still offered later that day, and looking again changes nothing.
  assert.equal(resume(later, noon + 300 * minute), later);

  const midnight = new Date(2026, 11, 27).getTime();
  assert.equal(resume(later, midnight).before, undefined);
  assert.equal(resume(chats, midnight).before, undefined);
  assert.deepEqual(resume(chats, midnight).now.lines, []);
  // A few minutes over midnight is still the same visit.
  const late = { now: chat([{ text: "dosa", mine: true }], midnight - 2 * minute) };
  assert.equal(resume(late, midnight + 2 * minute), late);

  // Only the newest chat is offered.
  const second = chat([{ text: "biryani", mine: true }], noon + 20 * minute);
  assert.equal(resume({ now: second, before: now }, noon + 40 * minute).before, second);
});

test("the summary says what was asked and what came of it, not the last button pressed", () => {
  const asked: Update = { text: "something spicy under 300", mine: true };
  const offer: Update = { text: "Sweet Corner 85 · Mysore Masala Dosa (Regular) (D2114) · ₹272 · 19 min · spice 4/5", suggestion: "k", dishId: "D2114" };
  assert.equal(describe(chat([asked, offer])), "“something spicy under 300” • Suggested Mysore Masala Dosa (Regular)");
  const items = ["Idli", "Vada", "Dosa"].map((name) => ({ name, quantity: 2 }));
  const updated = { change: "added", cart: { items } } as unknown as Update["updated"];
  assert.equal(describe(chat([asked, offer, { text: "add it", mine: true }, { text: "Cart updated", updated }])),
    "“something spicy under 300” • 2 × Idli, 2 × Vada and 1 more in your cart");
  assert.match(describe(chat([asked, { text: "Confirm order", mine: true }, { text: "Order placed · " + randomUUID() }])), /300” • Order placed$/);
  assert.match(describe(chat([asked, { text: "Here are 3 options. Which one should I add?\n1. Rasmalai · ₹90 · A\n2. Chikki · ₹80 · B\n3. Custard · ₹70 · C" }])),
    /Suggested Rasmalai, Chikki and 1 more$/);
  assert.equal(describe(chat([{ text: "hi", mine: true }, { text: "Hello!" }])), "Pick up where you left off");
});

test("the welcome lists only rules that are really in force", () => {
  const none = { diets: ["nonveg" as const], excluded: [], unsupported: [], limits: {} };
  assert.equal(keeping(none), "");
  assert.equal(keeping({ ...none, diets: ["veg"], excluded: ["tree_nut", "peanut"], limits: { price: { value: 300, inclusive: false }, minutes: { value: 30, inclusive: true } } }),
    "vegetarian • no tree nut, peanut • under ₹300 • up to 30 min");
  assert.match(greeting(9, "Pune"), /Good morning.*breakfast in Pune/);
  assert.match(greeting(1, "Pune"), /Good evening.*dinner in Pune/);
});
