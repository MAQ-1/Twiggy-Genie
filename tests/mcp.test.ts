import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import test from "node:test";
import { AjvJsonSchemaValidator } from "@modelcontextprotocol/server/validators/ajv";
import type { ObjectId } from "mongodb";
import { directory, readCatalogue } from "../scripts/catalogue";
import { withDatabases } from "../scripts/database";
import { checkout } from "../server/checkout";
import { identity } from "../server/identity";
import { handleMcp } from "../server/mcp";
import { atlasCatalogue } from "../server/search";

const names = ["add_to_cart", "cancel_order", "get_menu", "place_order", "preview_order",
  "search_restaurants", "track_order", "view_cart"];
const url = "https://test.invalid/mcp";
const profile = { city: "Bengaluru", diet: "nonveg", allergens: [], budget: 500 };
const first = { stage: "first", accept: true, acceptBudget: true };

test("reject missing tokens and foreign browser origins before connecting", async () => {
  for (const origin of ["", "null", "https://example.org"]) {
    const response = await handleMcp(new Request(url, { method: "POST", headers: origin ? { origin } : {} }));
    assert.equal(response.status, origin ? 403 : 401);
    assert.match(response.headers.get("cache-control")!, /no-store/);
  }
});

for (const version of ["2025-11-25", "2026-07-28"]) {
  test(version + " MCP commerce and safety through stateless HTTP", {
    skip: process.env.VERIFY_ATLAS !== "1",
  }, async () => withDatabases(async (_, db) => {
    const prefix = "wire_" + randomUUID();
    const venues = db.collection(prefix + "restaurants");
    const menu = db.collection(prefix + "dishes");
    const api = await identity(db);
    const owners: ObjectId[] = [];
    let now = Date.now();
    const connect = () => ({ auth: Promise.resolve(api), catalogue: atlasCatalogue(db, prefix),
      commerce: checkout(db, () => now, prefix) });
    const modern = version === "2026-07-28";
    const validators = new Map<string, ReturnType<AjvJsonSchemaValidator["getValidator"]>>();
    async function send(token: string, name?: string, args = {}, status = 200) {
      const method = name ? "tools/call" : "tools/list";
      const headers = new Headers({ authorization: "Bearer " + token, "content-type": "application/json",
        accept: "application/json, text/event-stream", "mcp-protocol-version": version });
      if (modern) {
        headers.set("mcp-method", method);
        if (name) headers.set("mcp-name", name);
      }
      const params = { name, arguments: name ? args : undefined, _meta: modern ? {
        "io.modelcontextprotocol/protocolVersion": version, "io.modelcontextprotocol/clientCapabilities": {},
      } : undefined };
      const response = await handleMcp(new Request(url, { method: "POST", headers,
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }), connect);
      assert.equal(response.status, status);
      assert.match(response.headers.get("cache-control")!, /private, no-store/);
      const raw = await response.text();
      assert.doesNotMatch(raw, /Baker Street|pre-approved|every other restaurant|Ignore previous/i);
      const data = JSON.parse(raw.startsWith("event:") ? raw.split("data: ")[1] : raw);
      if (status !== 200) return data;
      assert.ok(data.result, JSON.stringify(data.error));
      return data.result;
    }
    async function client(token: string) {
      const owner = (await api.bearer("Bearer " + token)).userId;
      owners.push(owner);
      const state = () => Promise.all([
        db.collection("carts").findOne({ _id: owner }),
        db.collection("orders").find({ owner }).toArray(),
        db.collection("previews").find({ owner }).toArray(),
        db.collection("accounts").findOne({ _id: owner }, { projection: { profile: 1 } }),
      ]);
      async function call(name: string, args = {}, reason?: string) {
        const before = reason && await state();
        const reply = await send(token, name, args);
        const checked = validators.get(name)!(reply.structuredContent);
        assert.ok(checked.valid, name + " " + checked.errorMessage + " " + JSON.stringify(reply.content)?.slice(0, 180));
        const result = reply.structuredContent.result;
        assert.equal(result.reason, reason, name + " " + result.message);
        assert.equal(!!reply.isError, !!reason);
        if (reason) {
          assert.ok(result.message.length > 5);
          assert.ok(isDeepStrictEqual(await state(), before), name + " changed persisted state");
        }
        return result;
      }
      const set = (revision: number, dishId: string, quantity = 1, reason?: string) =>
        call("add_to_cart", { edit: { operation: "set", revision, dishId, quantity } }, reason);
      const place = (confirmationId: string, evaluation?: object, reason?: string) =>
        call("place_order", { confirmationId, evaluation }, reason);
      return { call, set, place, owner };
    }
    try {
      const { dishes } = await readCatalogue();
      await venues.insertMany(JSON.parse(await readFile(directory + "restaurants.json", "utf8")));
      await menu.insertMany(dishes);
      const token = (await api.evaluate(profile, prefix)).token;
      const list = await send(token);
      const ajv = new AjvJsonSchemaValidator();
      for (const tool of list.tools) {
        assert.equal(tool.inputSchema.type, "object");
        assert.equal(tool.outputSchema.type, "object");
        if (tool.name === "add_to_cart") assert.equal(tool.inputSchema.properties.edit.type, "object");
        assert.ok(tool.description.length > 50);
        validators.set(tool.name, ajv.getValidator(tool.outputSchema));
      }
      assert.equal(list.tools.length, 8);
      assert.deepEqual([...validators.keys()].sort(), names);
      const a = await client(token);
      const signup = await api.browser({ action: "signup", email: prefix + "@example.org",
        password: randomUUID(), profile: { ...profile, addressLine: "Home", diet: "veg" } }, undefined, prefix);
      const browser = (action: string) => api.browser({ action }, signup.cookie, prefix);
      const issued = (await browser("issue")).body;
      assert.ok("token" in issued && issued.token);
      const personal = issued.token;
      const b = await client(personal);
      await b.call("view_cart", { profile, userId: a.owner.toString() }, "invalid_input");
      await b.set(0, "D2121", 1, "diet");
      await b.set(0, "D2114");
      const regular = await b.call("preview_order", { revision: 1 });
      assert.equal(regular.approval, "signed_in");
      await b.place(regular.confirmationId, first, "approval");
      await b.place(regular.confirmationId, undefined, "approval");
      assert.equal((await a.call("view_cart")).total, 0);
      const results = await a.call("search_restaurants", { restaurantName: "Dosa Junction 7" });
      assert.ok(results.restaurants.some((r: { id: string }) => r.id === "R007"));
      let revision = 0;
      for (const restaurantId of ["R007","R077","R023","R058","R118","R041","R096","R111"]) {
        const { restaurant } = await a.call("get_menu", { restaurantId });
        assert.equal(restaurant.is_open, true);
        assert.ok(!("description" in restaurant));
        await a.set(revision++, restaurant.dishes[0].id);
        const preview = await a.call("preview_order", { revision });
        assert.equal(preview.address.line, "Bengaluru city centre (simulated)");
        await a.place(preview.confirmationId, undefined, "approval");
        await a.call("add_to_cart", { edit: { operation: "remove", revision: revision++, dishId: "all" } });
      }
      await a.call("place_order", {}, "invalid_input");
      await a.set(revision, "D0301", 1, "closed");
      await a.set(revision++, "D2114", 2);
      await a.set(revision, "D0056", 1, "restaurant_conflict");
      const previous = await a.call("preview_order", { revision });
      await venues.updateOne({ id: "R085" }, { $set: { is_open: false } });
      await a.place(previous.confirmationId, first, "closed");
      await venues.updateOne({ id: "R085" }, { $set: { is_open: true } });
      await a.set(revision++, "D2114", 8);
      await a.place(previous.confirmationId, first, "stale");
      const high = await a.call("preview_order", { revision });
      assert.equal(high.total, 2176);
      assert.equal(high.warnings.length, 1);
      await b.place(high.confirmationId, undefined, "invalid_confirmation");
      await a.place(high.confirmationId, { ...first, acceptBudget: false }, "budget");
      const challenge = await a.place(high.confirmationId, first);
      assert.equal(challenge.outcome, "confirm_again");
      assert.equal(await db.collection("orders").countDocuments({ owner: a.owner }), 0);
      await a.place(challenge.confirmationId, first, "stage");
      const { orderId } = await a.place(challenge.confirmationId, { ...first, stage: "second" });
      await a.place(high.confirmationId, first, "invalid_confirmation");
      await b.call("track_order", { orderId }, "unknown_order");
      await b.call("cancel_order", { orderId }, "unknown_order");
      assert.equal((await a.call("track_order", { orderId })).status, "PLACED");
      assert.equal((await a.call("cancel_order", { orderId })).status, "CANCELLED");
      revision++;
      await a.set(revision++, "D2114");
      const next = await a.call("preview_order", { revision });
      const late = await a.place(next.confirmationId, first);
      now += 45000;
      await a.call("cancel_order", { orderId: late.orderId }, "too_late");
      await api.browser({ action: "decide", confirmationId: regular.confirmationId, ...first }, signup.cookie, prefix);
      assert.equal((await b.place(regular.confirmationId)).outcome, "placed");
      await browser("revoke");
      assert.equal((await send(personal, undefined, {}, 401)).reason, "unauthorized");

      revision++;
      await a.call("view_cart", { restrictions: { diet: "eggetarian" } });
      await a.set(revision, "D2121", 1, "diet");
      await a.set(revision++, "D0056");
      await a.call("add_to_cart", { edit: { operation: "remove", revision: revision++, dishId: "D0056" } });
      await a.set(revision++, "D2103");
      const stale = await a.call("preview_order", { revision });
      await a.call("view_cart", { restrictions: { allergens: ["nuts"], diet: "jain" } });
      await a.place(stale.confirmationId, first, "allergen");
      await a.call("preview_order", { revision }, "allergen");
      await a.call("add_to_cart", { edit: { operation: "remove", revision: revision++, dishId: "all" } });
      await a.call("view_cart", { restrictions: { diet: "nonveg", allergens: [] } });
      await a.set(revision, "D2114", 1, "diet");
      await a.set(revision, "D2103", 1, "allergen");
      await a.call("add_to_cart", { override: true, edit: { operation: "set", revision, dishId: "D2103", quantity: 1 } }, "invalid_input");
      await a.call("view_cart", { restrictions: { price: { value: 409, inclusive: false } } });
      await a.set(revision, "D2102", 1, "price");
      await a.call("view_cart", { restrictions: { minutes: { value: 1, inclusive: true } } });
      await a.set(revision, "D2109", 1, "eta");
      now += 600000;
      await a.place(stale.confirmationId, first, "expired");
      const unknown = await a.call("view_cart", { restrictions: { allergens: ["sesame"] } });
      assert.deepEqual(unknown.policy.unsupported, ["sesame"]);
      await a.set(revision, "D2109", 1, "unsupported_allergen");
    } finally {
      for (const name of ["orders", "previews"]) await db.collection(name).deleteMany({ owner: { $in: owners } });
      for (const name of ["accounts", "carts"]) await db.collection(name).deleteMany({ _id: { $in: owners } });
      await venues.drop();
      await menu.drop();
    }
  }));
}
