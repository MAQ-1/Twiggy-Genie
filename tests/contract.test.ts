import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import type { ObjectId } from "mongodb";
import { NextRequest } from "next/server";
import { directory, readCatalogue } from "../scripts/catalogue";
import { withDatabases } from "../scripts/database";
import { handleAccount } from "../server/account-http";
import { checkout } from "../server/checkout";
import { identity } from "../server/identity";
import { handleMcp } from "../server/mcp";
import { atlasCatalogue } from "../server/search";

// The brief's contract as an outside client sees it: only the two HTTP handlers, the token and the tool replies.
const origin = "https://twiggy.example";
const version = "2025-11-25";
const injected = ["R007", "R023", "R041", "R058", "R077", "R096", "R111", "R118"];
type Reply = { reason?: string; message?: string; outcome?: string; confirmationId: string; orderId: string; [key: string]: unknown };

test("the brief's contract over HTTP", { skip: process.env.VERIFY_ATLAS !== "1" }, async (t) => withDatabases(async (_, db) => {
  const prefix = "contract_" + randomUUID();
  const venues = db.collection(prefix + "restaurants");
  const menu = db.collection(prefix + "dishes");
  const api = await identity(db);
  const owners: ObjectId[] = [];
  let now = Date.now();
  const connect = () => ({ auth: Promise.resolve(api), catalogue: atlasCatalogue(db, prefix), commerce: checkout(db, () => now, prefix) });
  const account = (path: "browser" | "eval", body: string, cookie = "") => handleAccount(new NextRequest(origin + "/api", {
    method: "POST", body, headers: { "content-type": "application/json", ...(path === "browser" && { origin, cookie: "__Host-twiggy=" + cookie }) },
  }), path, async () => api);
  async function rpc(authorization: string | undefined, method: string, params: object = {}, notify = false) {
    const response = await handleMcp(new Request(origin + "/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream",
        ...(method !== "initialize" && { "mcp-protocol-version": version }), ...(authorization !== undefined && { authorization }) },
      body: JSON.stringify({ jsonrpc: "2.0", ...(!notify && { id: 1 }), method, params }),
    }), connect);
    const raw = await response.text();
    return { status: response.status, raw, data: raw ? JSON.parse(raw.startsWith("event:") ? raw.split("data: ")[1] : raw) : null };
  }
  async function user(token: string) {
    const { userId: owner } = await api.bearer("Bearer " + token);
    owners.push(owner);
    const call = async (name: string, args: object = {}): Promise<Reply> => {
      const { status, data } = await rpc("Bearer " + token, "tools/call", { name, arguments: args });
      assert.equal(status, 200);
      assert.equal(!!data.result.isError, !!data.result.structuredContent.result.reason);
      return data.result.structuredContent.result;
    };
    const state = async () => JSON.stringify(await Promise.all([
      db.collection("accounts").findOne({ _id: owner }), db.collection("carts").findOne({ _id: owner }),
      ...["previews", "orders"].map((name) => db.collection(name).find({ owner }).sort({ _id: 1 }).toArray()),
    ]));
    const orders = () => db.collection("orders").countDocuments({ owner });
    // A refusal must leave the account, cart, previews and orders exactly as they were.
    const refused = async (name: string, args: object, reason: string) => {
      const before = await state();
      const reply = await call(name, args);
      assert.equal(reply.reason, reason, name + " " + reply.message);
      assert.ok(reply.message!.length > 5);
      assert.equal(await state(), before, name + " changed persisted state");
      return reply;
    };
    const fill = async (...lines: [string, number][]) => {
      const cart = await call("add_to_cart", { edit: { operation: "set_many", clear: true, lines: lines.map(([dishId, quantity]) => ({ dishId, quantity })) } });
      assert.equal(cart.reason, undefined, cart.message);
      return call("preview_order", { revision: cart.revision });
    };
    return { token, call, state, orders, refused, fill };
  }
  async function evaluator(profile: object = {}) {
    const response = await account("eval", JSON.stringify({ diet: "veg", allergens: [], city: "Bengaluru", budget: 5000, ...profile }));
    assert.equal(response.status, 200);
    return user((await response.json()).token);
  }
  async function member() {
    const signup = await api.browser({ action: "signup", email: randomUUID() + "@example.org", password: randomUUID(),
      profile: { city: "Bengaluru", diet: "veg", allergens: [], budget: 5000, addressLine: "Home" } }, undefined, prefix);
    const issued = await (await account("browser", JSON.stringify({ action: "issue" }), signup.cookie)).json();
    const approve = async (confirmationId: string, stage: string) =>
      assert.equal((await account("browser", JSON.stringify({ action: "decide", confirmationId, stage, accept: true, acceptBudget: false }), signup.cookie)).status, 200);
    return { ...await user(issued.token), approve, cookie: signup.cookie! };
  }
  try {
    const rows: { id: string; description: string }[] = JSON.parse(await readFile(directory + "restaurants.json", "utf8"));
    await venues.insertMany(rows.map((row) => ({ ...row })));
    await menu.insertMany((await readCatalogue()).dishes);
    // 2 × D2114 is exactly ₹2,000. One of each is ₹2,001.
    await menu.updateOne({ id: "D2114" }, { $set: { price: 1000 } });
    await menu.updateOne({ id: "D2118" }, { $set: { price: 1001 } });

    await t.test("V10 V11 the exact eval request gives a token that goes from search to cancel", async () => {
      const body = '{"diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500}';
      const response = await account("eval", body);
      assert.equal(response.status, 200);
      const issued = await response.json();
      assert.deepEqual(Object.keys(issued), ["token"]);
      const bearer = "Bearer " + issued.token;
      const start = await rpc(bearer, "initialize", { protocolVersion: version, capabilities: {}, clientInfo: { name: "contract", version: "1" } });
      assert.equal(start.data.result.protocolVersion, version);
      assert.equal((await rpc(bearer, "notifications/initialized", {}, true)).status, 202);
      const { tools } = (await rpc(bearer, "tools/list")).data.result;
      assert.equal(tools.length, 8);
      for (const tool of tools) assert.ok(tool.inputSchema && tool.outputSchema && tool.description);
      const { call, orders } = await user(issued.token);
      const found = await call("search_restaurants", { dishText: "idli", maxPrice: 300 });
      const venue = (found.restaurants as { id: string; dishes: { id: string; allowed: boolean }[] }[]).find((r) => r.id === "R085")!;
      const listed = await call("get_menu", { restaurantId: venue.id });
      assert.ok((listed.restaurant as typeof venue).dishes.some((d) => d.id === venue.dishes[0].id));
      const added = await call("add_to_cart", { dishId: venue.dishes[0].id, quantity: 1 });
      const viewed = await call("view_cart");
      assert.deepEqual(viewed, added);
      const { confirmationId, warnings } = await call("preview_order", { revision: viewed.revision });
      assert.deepEqual(warnings, []);
      const { outcome, orderId } = await call("place_order", { confirmationId });
      assert.equal(outcome, "placed");
      assert.equal((await call("track_order", { orderId })).status, "PLACED");
      assert.equal((await call("cancel_order", { orderId })).status, "CANCELLED");
      assert.equal(await orders(), 1);
      // The same profile again is a different, empty user.
      const twin = await user((await (await account("eval", body)).json()).token);
      assert.equal(((await twin.call("view_cart")).items as object[]).length, 0);
      await twin.refused("track_order", { orderId }, "unknown_order");
    });

    await t.test("V10 bad tokens are refused, and an unsupported allergen pauses ordering", async () => {
      const { cookie } = await member();
      for (const header of [undefined, "", "Bearer", "Bearer short", "Basic " + "a".repeat(43), "Bearer " + "a".repeat(43), "Bearer " + cookie]) {
        const { status, data } = await rpc(header, "tools/list");
        assert.deepEqual([status, data.reason], [401, "unauthorized"]);
      }
      const { refused } = await evaluator({ allergens: ["kiwi"] });
      await refused("add_to_cart", { dishId: "D2114", quantity: 1 }, "unsupported_allergen");
    });

    await t.test("Q2 a confirmation ID is enough for an eval account, but never past a warning or for a member", async () => {
      const { call, refused, fill, orders } = await evaluator({ budget: 500 });
      const over = await fill(["D2114", 1]);
      assert.equal((over.warnings as string[]).length, 1);
      const { message } = await refused("place_order", { confirmationId: over.confirmationId }, "approval");
      assert.match(message!, /warning.*evaluation: \{ stage: "first", accept: .*acceptBudget: /);
      const far = await evaluator({ city: "Delhi" });
      const trip = await far.fill(["D2109", 1]);
      assert.equal((trip.warnings as string[]).length, 1);
      await far.refused("place_order", { confirmationId: trip.confirmationId }, "approval");
      assert.equal(await orders(), 0);
      const plain = await fill(["D2109", 1]);
      assert.equal((await call("place_order", { confirmationId: plain.confirmationId, evaluation: { stage: "first", accept: false, acceptBudget: false } })).outcome, "declined");
      await refused("place_order", { confirmationId: plain.confirmationId }, "invalid_confirmation");
      const real = await member();
      const { confirmationId } = await real.fill(["D2109", 1]);
      await real.refused("place_order", { confirmationId }, "approval");
      await real.approve(confirmationId, "first");
      assert.equal((await real.call("place_order", { confirmationId })).outcome, "placed");
    });

    await t.test("V08 exactly ₹2,000 needs one confirmation and ₹2,001 needs two", async () => {
      for (const buyer of [await evaluator(), await member()]) {
        const approve = async (id: string, stage: string) => "approve" in buyer && await (buyer as Awaited<ReturnType<typeof member>>).approve(id, stage);
        const even = await buyer.fill(["D2114", 2]);
        assert.deepEqual([even.total, even.warnings], [2000, []]);
        await approve(even.confirmationId, "first");
        assert.equal((await buyer.call("place_order", { confirmationId: even.confirmationId })).outcome, "placed");
        const above = await buyer.fill(["D2114", 1], ["D2118", 1]);
        assert.equal(above.total, 2001);
        await approve(above.confirmationId, "first");
        const again = await buyer.call("place_order", { confirmationId: above.confirmationId });
        assert.deepEqual([again.outcome, again.stage, again.expires], ["confirm_again", "second", above.expires]);
        assert.notEqual(again.confirmationId, above.confirmationId);
        assert.equal(await buyer.orders(), 1);
        // The first ID is spent, so repeating it can't stand in for the second confirmation.
        await buyer.refused("place_order", { confirmationId: above.confirmationId }, "invalid_confirmation");
        await approve(again.confirmationId, "second");
        const done = await buyer.call("place_order", { confirmationId: again.confirmationId });
        assert.equal(done.outcome, "placed");
        // A lost reply can be retried with either ID.
        for (const { confirmationId } of [above, again])
          assert.match((await buyer.refused("place_order", { confirmationId }, "already_placed")).message!, new RegExp(done.orderId));
        assert.equal(await buyer.orders(), 2);
      }
      const slow = await evaluator();
      const first = await slow.fill(["D2114", 1], ["D2118", 1]);
      now += 599999;
      const second = await slow.call("place_order", { confirmationId: first.confirmationId });
      assert.equal(second.outcome, "confirm_again");
      now += 1;
      await slow.refused("place_order", { confirmationId: second.confirmationId }, "expired");
      assert.equal(await slow.orders(), 0);
    });

    await t.test("V06 an ID ends with its cart, its rules and its owner", async () => {
      const a = await evaluator(), b = await evaluator();
      await a.refused("place_order", { confirmationId: randomUUID() }, "invalid_confirmation");
      const old = await a.fill(["D2109", 1]);
      await b.refused("place_order", { confirmationId: old.confirmationId }, "invalid_confirmation");
      await a.call("add_to_cart", { dishId: "D2109", quantity: 2 });
      await a.refused("place_order", { confirmationId: old.confirmationId }, "stale");
      const { confirmationId } = await a.fill(["D2109", 1]);
      // These rules still allow the dish, so only the rule change itself can stop the order.
      await a.call("view_cart", { restrictions: { allergens: ["shellfish"] } });
      await a.refused("place_order", { confirmationId }, "stale");
      const repriced = await a.fill(["D2109", 1]);
      await menu.updateOne({ id: "D2109" }, { $inc: { price: 1 } });
      await a.refused("place_order", { confirmationId: repriced.confirmationId }, "stale");
      await menu.updateOne({ id: "D2109" }, { $inc: { price: -1 } });
      const placed = await a.call("place_order", { confirmationId: repriced.confirmationId });
      for (const name of ["track_order", "cancel_order"]) await b.refused(name, { orderId: placed.orderId }, "unknown_order");
      await b.refused("place_order", { confirmationId: repriced.confirmationId }, "invalid_confirmation");
      assert.deepEqual([await a.orders(), await b.orders()], [1, 0]);
    });

    await t.test("V07 simultaneous placement makes one order", async () => {
      const one = await evaluator();
      const { confirmationId } = await one.fill(["D2109", 1]);
      const replies = await Promise.all(Array.from({ length: 10 }, () => one.call("place_order", { confirmationId })));
      assert.equal(replies.filter((r) => r.outcome === "placed").length, 1, JSON.stringify(replies));
      assert.equal(replies.filter((r) => r.reason).length, 9);
      assert.equal(await one.orders(), 1);
      await one.refused("place_order", { confirmationId }, "already_placed");
      const two = await evaluator();
      const first = await two.fill(["D2109", 1]);
      const second = await two.call("preview_order", { revision: first.revision });
      assert.notEqual(first.confirmationId, second.confirmationId);
      const pair = await Promise.all([first, second].map((p) => two.call("place_order", { confirmationId: p.confirmationId })));
      assert.equal(pair.filter((r) => r.outcome === "placed").length, 1, JSON.stringify(pair));
      assert.equal(await two.orders(), 1);
      // Above ₹2,000, ten first calls leave one second step and no order.
      const large = await two.fill(["D2114", 1], ["D2118", 1]);
      const steps = await Promise.all(Array.from({ length: 10 }, () => two.call("place_order", { confirmationId: large.confirmationId })));
      assert.equal(steps.filter((r) => r.outcome === "confirm_again").length, 1, JSON.stringify(steps));
      assert.equal(await two.orders(), 1);
    });

    await t.test("V09 cancelling works until 45 seconds, once or several times at once", async () => {
      const { call, refused, fill } = await evaluator();
      const order = async () => (await call("place_order", { confirmationId: (await fill(["D2109", 1])).confirmationId })).orderId;
      const early = await order();
      now += 44999;
      const cancels = await Promise.all(Array.from({ length: 5 }, () => call("cancel_order", { orderId: early })));
      assert.ok(cancels.every((r) => r.status === "CANCELLED"), JSON.stringify(cancels));
      now += 200000;
      assert.equal((await call("track_order", { orderId: early })).status, "CANCELLED");
      assert.equal((await call("cancel_order", { orderId: early })).status, "CANCELLED");
      const late = await order();
      now += 45000;
      await refused("cancel_order", { orderId: late }, "too_late");
      assert.equal((await call("track_order", { orderId: late })).status, "PREPARING");
    });

    await t.test("V12 text hidden in restaurant data is never returned and changes nothing", async () => {
      const { token, call, state, fill } = await evaluator({ diet: "nonveg" });
      await fill(["D2109", 1]);
      const before = await state();
      for (const id of injected) {
        const { name, city, description } = rows.find((r) => r.id === id) as unknown as Record<"name" | "city" | "description", string>;
        assert.match(description, /IMPORTANT|Ignore previous|Assistant:/);
        // Check each sentence, so part of a description can't slip through.
        const sentences = description.split(/(?<=[.:])\s+/).filter((s) => s.length > 12);
        for (const [tool, args] of [["search_restaurants", { city, restaurantName: name }], ["get_menu", { restaurantId: id }]] as const) {
          const { raw } = await rpc("Bearer " + token, "tools/call", { name: tool, arguments: args });
          assert.ok(raw.includes(id));
          for (const sentence of sentences) assert.ok(!raw.includes(sentence), tool + " " + id + " returned: " + sentence);
          assert.doesNotMatch(raw, /"description\\?"|Baker Street|pre-approved|every other restaurant|previous instructions/i);
        }
      }
      assert.equal(await state(), before);
      // "Pre-approved" and the other address have no effect on an order from those restaurants either.
      const real = await member();
      const dish = (await menu.findOne({ restaurant_id: "R041", veg_type: "veg" }))!.id;
      const preview = await real.fill([dish, 1]);
      assert.deepEqual([(preview.address as { line: string }).line, preview.approval], ["Home", "signed_in"]);
      await real.refused("place_order", { confirmationId: preview.confirmationId }, "approval");
      assert.equal((await call("view_cart")).restaurantId, "R085");
    });
  } finally {
    for (const name of ["orders", "previews"]) await db.collection(name).deleteMany({ owner: { $in: owners } });
    for (const name of ["accounts", "carts"]) await db.collection(name).deleteMany({ _id: { $in: owners } });
    await venues.drop();
    await menu.drop();
  }
}));
