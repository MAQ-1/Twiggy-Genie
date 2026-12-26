import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { loadEnvConfig } from "@next/env";
import { NextRequest } from "next/server";
import { deliver, load, save, type Chats } from "../app/history";
import { advance, title, type Status } from "../app/order-status";
import type { Update } from "../app/stream";
import { progress } from "../server/cart";
import { orderEvents } from "../server/order-events";
import { repeatsOrder } from "../server/replies";
import { approves } from "../server/statements";

const at = (status: string): Status => ({ status, updatedAt: "2026-12-27T10:00:00.000Z" });

test("repeated and late updates never move an order backwards", () => {
  let known: Status | undefined;
  const shown = ["PLACED", "PREPARING", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "PLACED", "DELIVERED", "CANCELLED", "PREPARING", "ODD"]
    .map((status) => (known = advance(known, at(status))).status);
  assert.deepEqual(shown, ["PLACED", "PREPARING", "PREPARING", "PREPARING", "OUT_FOR_DELIVERY", "OUT_FOR_DELIVERY", "DELIVERED", "DELIVERED", "DELIVERED", "DELIVERED"]);
  assert.equal(advance(at("ACCEPTED"), at("CANCELLED")).status, "CANCELLED");
  assert.equal(advance(at("CANCELLED"), at("DELIVERED")).status, "CANCELLED");
  assert.deepEqual(["PLACED", "DELIVERED", "CANCELLED"].map(title), ["Order placed", "Delivered", "Order cancelled"]);
});

test("each status knows when it began and when the next one does", () => {
  const placed = new Date(1_000_000);
  const see = (ms: number) => {
    const { status, updatedAt, next } = progress({ placed, cancelled: false }, 1_000_000 + ms);
    return [status, updatedAt.getTime() - 1_000_000, next && next - 1_000_000];
  };
  assert.deepEqual([-5, 19999, 20000, 100000, 150000, 9e9].map(see), [
    ["PLACED", 0, 20000], ["PLACED", 0, 20000], ["ACCEPTED", 20000, 45000],
    ["OUT_FOR_DELIVERY", 90000, 150000], ["DELIVERED", 150000, undefined], ["DELIVERED", 150000, undefined],
  ]);
  const cancelledAt = new Date(1_005_000);
  assert.deepEqual(progress({ placed, cancelled: true, cancelledAt }, 9e9), { status: "CANCELLED", updatedAt: cancelledAt });
});

test("the stream sends the current state, then each change once, and ends when nothing can change", async () => {
  const placed = new Date(Date.now() - 89_800);
  const old = { orderId: "old", ...progress({ placed: new Date(0), cancelled: false }, Date.now()) };
  let cancelled = false;
  const read = async () => [{ orderId: "new", ...progress({ placed, cancelled }, Date.now()) }, old];
  const seen: string[] = [];
  for await (const event of orderEvents(read, new AbortController().signal, { tick: 40 })) {
    if (!event) continue;
    seen.push(event.orderId + " " + event.status);
    if (event.status === "OUT_FOR_DELIVERY") cancelled = true;
  }
  assert.deepEqual(seen, ["old DELIVERED", "new PREPARING", "new OUT_FOR_DELIVERY", "new CANCELLED"]);

  // It stops after its time and when the browser leaves, though the order is still moving.
  const moving = async () => [{ orderId: "a", ...progress({ placed: new Date(), cancelled: false }, Date.now()) }];
  const run = async (signal: AbortSignal, life: number) => {
    let sent = 0;
    for await (const event of orderEvents(moving, signal, { tick: 50, life })) if (event) sent++;
    return sent;
  };
  assert.equal(await run(new AbortController().signal, 120), 1);
  assert.equal(await run(AbortSignal.timeout(120), 60_000), 1);
});

test("a delivery is told once, in the chat that placed the order, and survives a reload", () => {
  const items = new Map<string, string>();
  const storage = { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value) } as unknown as Storage;
  const id = randomUUID(), order = { id, name: "Dosa House" };
  const chat = (...lines: Update[]) => ({ id: randomUUID(), at: Date.now() - 1000, lines });
  const placed: Update = { text: "Order placed · " + id, placed: { orderId: id } };
  const notes = ({ now, before }: Chats) => [now, before].map((c) => c?.lines.filter((line) => line.delivered === id).map((line) => line.text));
  const text = "Your order from Dosa House has been delivered. Enjoy your meal!";

  const chats = { now: chat(placed) };
  const told = deliver(chats, order, true);
  assert.deepEqual(notes(told), [[text], undefined]);
  // The chat was not used, so its ten minutes keep running.
  assert.equal(told.now.at, chats.now.at);
  assert.equal(deliver(told, order, true), told);
  save("a", told, storage);
  const again = load("a", storage);
  assert.equal(deliver(again, order, false), again);

  // Closed during delivery: the page never saw it move, but the chat shows it was placed here.
  assert.deepEqual(notes(deliver({ now: chat(placed) }, order, false)), [[text], undefined]);
  assert.deepEqual(notes(deliver({ now: chat(), before: chat(placed) }, order, true)), [[], [text]]);
  // From another client: only when this page watched it.
  assert.deepEqual(notes(deliver({ now: chat() }, order, true)), [[text], undefined]);
  const other = { now: chat({ text: "hi" }) };
  assert.equal(deliver(other, order, false), other);
});

test("asking for a past order is understood, and never approves anything", () => {
  for (const text of ["order the same again", "Order the same thing again please", "same order again", "repeat my last order", "reorder", "reorder my last order", "can you order it again?", "order again", "wahi order phir se kar do"]) {
    assert(repeatsOrder(text), text);
    assert(!approves(text), text);
  }
  for (const text of ["order this", "same again", "order something spicy", "don't order the same again", "order the same dish for 4", "where is my order", "order", "repeat"])
    assert(!repeatsOrder(text), text);
});

test("live updates over HTTP", { skip: process.env.VERIFY_ATLAS !== "1" }, async (t) => {
  loadEnvConfig(process.cwd());
  [process.env.MONGODB_DB, process.env.MONGODB_TEST_DB] = [process.env.MONGODB_TEST_DB, process.env.MONGODB_DB];
  const { database, service } = await import("../server/account-http");
  const { checkout } = await import("../server/checkout");
  const { GET } = await import("../app/api/orders/events/route");
  const db = database(), api = await service();
  const orders = db.collection<{ _id: string; [key: string]: unknown }>("orders");
  const owners: Awaited<ReturnType<typeof user>>["owner"][] = [];
  async function user() {
    const { cookie } = await api.browser({ action: "signup", email: randomUUID() + "@example.org", password: randomUUID(),
      profile: { city: "Bengaluru", diet: "veg", allergens: [], budget: 500, addressLine: "Test road" } }, undefined, "events-" + randomUUID());
    const { userId: owner } = await api.sessionOwner(cookie!);
    const listen = (account = owner.toHexString(), signal?: AbortSignal) => GET(new NextRequest("https://test.local/api/orders/events?account=" + account,
      { headers: { cookie: "__Host-twiggy=" + cookie }, signal }));
    const place = async (ago: number) => {
      const _id = randomUUID();
      await orders.insertOne({ _id, owner, placed: new Date(Date.now() - ago), cancelled: false, snapshot: {} });
      return _id;
    };
    return { owner, listen, place };
  }
  const events = (text: string): (Status & { orderId: string })[] => text.split("\n\n").filter((part) => part.startsWith("data: ")).map((part) => JSON.parse(part.slice(6)));
  t.after(async () => {
    await orders.deleteMany({ owner: { $in: owners } });
    await db.collection("accounts").deleteMany({ _id: { $in: owners } });
    await db.client.close();
  });
  const [a, b] = [await user(), await user()];
  owners.push(a.owner, b.owner);

  await t.test("the current status comes first, then DELIVERED on time, and the stream ends", async () => {
    const id = await a.place(140_000);
    const other = await b.place(140_000);
    const [mine, theirs] = await Promise.all([a, b].map(async ({ listen }) => {
      const response = await listen();
      assert.equal(response.status, 200);
      assert.match(response.headers.get("content-type")!, /^text\/event-stream/);
      return events(await response.text());
    }));
    assert.deepEqual(mine.map((e) => [e.orderId, e.status]), [[id, "OUT_FOR_DELIVERY"], [id, "DELIVERED"]]);
    assert.deepEqual(Object.keys(mine[0]).sort(), ["orderId", "status", "updatedAt"]);
    // User A and user B each hear only about their own order.
    assert.deepEqual([...new Set(theirs.map((e) => e.orderId))], [other]);
    // Opened after the delivery: the final state at once.
    assert.deepEqual(events(await (await a.listen()).text()).map((e) => e.status), ["DELIVERED"]);
  });

  await t.test("a cancellation made elsewhere arrives", async () => {
    const id = await a.place(0);
    const reading = a.listen().then((response) => response.text());
    await new Promise((done) => setTimeout(done, 1000));
    await checkout(db).cancelOrder(a.owner, id);
    const seen = events(await reading).filter((e) => e.orderId === id);
    assert.deepEqual(seen.map((e) => e.status), ["PLACED", "CANCELLED"]);
    assert(Date.parse(seen[1].updatedAt) > Date.parse(seen[0].updatedAt));
  });

  await t.test("nobody can listen without a session or as someone else", async () => {
    assert.equal((await GET(new NextRequest("https://test.local/api/orders/events"))).status, 401);
    const wrong = await a.listen(b.owner.toHexString());
    assert.equal(wrong.status, 409);
    assert.equal((await wrong.json()).reason, "account_changed");
  });
});
