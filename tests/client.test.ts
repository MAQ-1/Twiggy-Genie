import assert from "node:assert/strict";
import test from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import { load, save, suggested } from "../app/history";
import { poll } from "../app/poll";
import type { Update } from "../app/stream";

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

test("a saved chat belongs to one account and flags an interrupted reply", () => {
  const storage = memory();
  const lines: Update[] = [{ text: "dosa", mine: true }, step("Completed"), { text: "Masala Dosa" }];
  save("a", lines, storage);
  assert.deepEqual(load("a", storage), lines);
  assert.deepEqual(load("b", storage), []);
  save("a", lines, storage, "key");
  assert.equal(suggested("a", storage), "key");
  assert.equal(suggested("b", storage), undefined);
  save("a", [...lines, { text: "yes", mine: true }, step("Running")], storage);
  const restored = load("a", storage);
  assert.equal(restored.length, 5);
  assert.ok(restored.at(-1)?.orders);
  assert.ok(!restored.some((line) => line.activity?.state === "Running"));
  storage.setItem("twiggy-chat", "{broken");
  assert.deepEqual(load("a", storage), []);
});

test("saved chats drop the attached preview, so it can't be approved later", () => {
  const storage = memory();
  const review = { confirmationId: "old-preview" } as unknown as Update["review"];
  save("a", [{ text: "Preview", review }], storage);
  assert.doesNotMatch(storage.getItem("twiggy-chat")!, /old-preview/);
});
