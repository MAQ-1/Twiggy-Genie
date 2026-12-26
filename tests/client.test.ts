import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import { describe, follow, load, resume, save, type Conversation } from "../app/history";
import { own } from "../app/own";
import { poll } from "../app/poll";
import type { Update } from "../app/stream";
import { greeting, keeping } from "../app/greeting";
import { aside, behind, later, withSteps } from "../app/sync";
import type { Activity } from "../server/genie-tools";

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

test("an overtaken cart answer never replaces a later one", () => {
  const cart = (revision: number, policyVersion: number) => ({ revision, policyVersion });
  const shown = cart(3, 2);
  assert.equal(later(undefined, shown), shown);
  for (const next of [cart(3, 2), cart(4, 2), cart(3, 3), cart(4, 3)]) assert.equal(later(shown, next), next);
  for (const next of [cart(2, 2), cart(3, 1), cart(2, 1)]) assert.equal(later(shown, next), shown);
});

test("the page reloads for newer rules, an unknown order or missing data, and otherwise not", () => {
  const orders = [{ id: "a" }];
  assert.equal(behind({ policyVersion: 1, newest: "a" }, 1, orders), false);
  assert.equal(behind({ policyVersion: 1 }, 1, []), false);
  // An answer from before the last save.
  assert.equal(behind({ policyVersion: 1 }, 2, []), false);
  assert.equal(behind({ policyVersion: 2 }, 1, orders), true);
  assert.equal(behind({ policyVersion: 1, newest: "b" }, 1, orders), true);
  assert.equal(behind({ policyVersion: 1 }, 1, undefined), true);
});

test("a turn shows its steps once, on its last line, with the failed ones", () => {
  const steps = (["Completed", "Failed", "Running"] as const).map((state, id): Activity => ({ id, name: "view_cart", label: "Checking your cart", state }));
  const lines: Update[] = [{ text: "checkout", mine: true }, { text: "One" }, { text: "Two" }];
  const after = withSteps(lines, steps);
  assert.deepEqual(after.map((line) => line.completedActivities?.map((a) => a.state)), [undefined, undefined, ["Completed", "Failed"]]);
  assert.equal(withSteps(lines, []), lines);
  assert.equal(withSteps(lines, [steps[2]]), lines);
  // No reply arrived, so there is no line to put them on.
  assert.equal(withSteps(lines.slice(0, 1), steps).length, 1);
  assert.deepEqual(withSteps([], steps), []);
});

test("declining at checkout says so, a question opens the chat, and an order or preview adds no note", () => {
  assert.deepEqual(aside({ text: "Okay. No order placed. Your cart is unchanged.", declined: true }), { note: "Okay. No order placed. Your cart is unchanged." });
  assert.deepEqual(aside({ text: "Added.\nMore" }), { note: "Added." });
  assert.deepEqual(aside({ text: "What new limit should I use?" }), { chat: true });
  assert.equal(aside({ text: "Order placed", placed: { orderId: "a" } }), undefined);
  assert.equal(aside({ text: "Preview", review: {} as Update["review"] }), undefined);
  assert.equal(aside({ error: "Try again" }), undefined);
});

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

test("saved chats hold no address and nothing that could approve a preview", () => {
  const storage = memory();
  const address = "12, Test Lane";
  const review = { confirmationId: "old-preview", address: { line: address } } as unknown as Update["review"];
  const old = chat([
    { text: "Sweet Corner 85\n₹272 · 19 min", address: address + ", Pune", time: 1 },
    { text: "Preview", confirmation: "old-preview", review, time: 2 },
  ]);
  save("a", { now: old, before: old }, storage);
  assert.doesNotMatch(storage.getItem("twiggy-chat")!, /old-preview|Test Lane/);
  // The card still knows it was a preview, so it can offer a fresh one.
  const { now } = load("a", storage);
  assert.deepEqual(now.lines.map((line) => [line.preview, line.confirmation]), [[undefined, undefined], [true, undefined]]);

  // Another tab saves the same chat. This tab keeps the approval it is showing, and only for the same chat.
  assert.deepEqual(follow(old, { now }).now.lines, old.lines);
  const other = { now: chat(now.lines) };
  assert.equal(follow(old, other), other);
});

test("chats saved before addresses were left out are cleaned when read", () => {
  const storage = memory();
  const top = "Sweet Corner 85\n1 × Masala Dosa · ₹272 each\n₹272 · 19 min";
  const end = "\nThis order exceeds your ₹200 budget.\nPlace this order and accept any warnings?";
  for (const address of ["12 Test Lane", "Flat 4, Masala Dosa Street, Pune", "Line one, Delhi\nLine two"]) {
    const lines: Update[] = [
      { text: top + "\n" + address + ", Delhi" + end, confirmation: "old-preview", time: 1 },
      { text: "deliver to 12 Test Lane, Delhi", mine: true },
      { text: "Cart updated\n" + top + "\n" + address + ", Delhi", time: 2 },
    ];
    storage.setItem("twiggy-chat", JSON.stringify({ account: "a", now: chat(lines), before: chat(lines) }));
    const { now } = load("a", storage);
    assert.deepEqual(now.lines.map((line) => line.text), [top + end, lines[1].text, "Cart updated\n" + top], address);
    save("a", { now }, storage);
    assert.doesNotMatch(storage.getItem("twiggy-chat")!, /old-preview/);
    // Cleaning twice changes nothing more.
    assert.deepEqual(load("a", storage).now.lines, now.lines);
  }
});

test("page data shows only for the account, settings and city it was made for", () => {
  const data = (owner?: string, version?: number, city = "Pune") =>
    ({ venues: [], orders: [], owner, version, city }) as unknown as NonNullable<Parameters<typeof own>[0]>;
  const account = { id: "a", version: 0, profile: { city: "Pune" } };
  const mine = data("a", 0);
  assert.equal(own(mine, account), mine);
  // Someone else's data can have the same version and city.
  assert.equal(own(data("b", 0), account), null);
  assert.equal(own(data("a", 1), account), null);
  assert.equal(own(data("a", 0, "Delhi"), account), null);
  // A guest page before and after signing in, and a failed load.
  const guest = data();
  assert.equal(own(guest), guest);
  assert.equal(own(guest, account), null);
  assert.equal(own(mine, null), null);
  assert.equal(own(null, account), null);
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
  assert.match(describe(chat([asked, { text: "Confirm order", mine: true }, { text: "Order placed", placed: { orderId: randomUUID() } }])), /300” • Order placed$/);
  // A chat saved before that field existed still reads.
  assert.equal(describe(chat([asked, { text: "Order placed · " + randomUUID() }])), "“something spicy under 300”");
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
