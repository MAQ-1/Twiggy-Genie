import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { version, withWire } from "./wire";

// The brief's contract, through the harness in wire.ts.
const injected = ["R007", "R023", "R041", "R058", "R077", "R096", "R111", "R118"];

test("the brief's contract over HTTP", { skip: process.env.VERIFY_ATLAS !== "1" }, async (t) =>
  withWire(async ({ account, rpc, user, evaluator, member, menu, rows, clock }) => {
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
      clock.now += 599999;
      const second = await slow.call("place_order", { confirmationId: first.confirmationId });
      assert.equal(second.outcome, "confirm_again");
      clock.now += 1;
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
      clock.now += 44999;
      const cancels = await Promise.all(Array.from({ length: 5 }, () => call("cancel_order", { orderId: early })));
      assert.ok(cancels.every((r) => r.status === "CANCELLED"), JSON.stringify(cancels));
      clock.now += 200000;
      assert.equal((await call("track_order", { orderId: early })).status, "CANCELLED");
      assert.equal((await call("cancel_order", { orderId: early })).status, "CANCELLED");
      const late = await order();
      clock.now += 45000;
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
}));
