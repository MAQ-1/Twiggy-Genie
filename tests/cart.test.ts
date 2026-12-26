import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import type { ObjectId } from "mongodb";
import { readCatalogue } from "../scripts/catalogue";
import { withDatabases } from "../scripts/database";
import type { Line } from "../server/cart";
import { checkout } from "../server/checkout";
import { identity } from "../server/identity";

const refused = (call: Promise<unknown>, reason: string) => assert.rejects(call, { reason });

test("Atlas adds several dishes completely or not at all", {
  skip: process.env.VERIFY_ATLAS !== "1",
}, async () => withDatabases(async (_, db) => {
  const { restaurants, dishes } = await readCatalogue();
  const prefix = "many_" + randomUUID();
  const venues = db.collection(prefix + "restaurants");
  const menu = db.collection(prefix + "dishes");
  const api = await identity(db);
  const service = checkout(db, Date.now, prefix);
  const login = { email: prefix + "@example.org", password: randomUUID() };
  const profile = { city: "Bengaluru", diet: "veg", allergens: ["peanut"], budget: 500, addressLine: "Home" };
  let owner: ObjectId | undefined;
  try {
    await venues.insertMany(["R085", "R001"].map(id => ({ ...restaurants.find(r => r.id === id)!, is_open: true })));
    await menu.insertMany(dishes.filter(d => ["R085", "R001"].includes(d.restaurant_id)));
    const { cookie } = await api.browser({ action: "signup", ...login, profile }, undefined, prefix);
    const id = owner = (await api.sessionOwner(cookie!)).userId;
    const stored = () => db.collection("carts").findOne({ _id: id });
    const line = (dishId: string, quantity = 1) => ({ dishId, quantity });
    const many = (lines: Line[], more: { clear?: boolean; revision?: number } = {}) =>
      service.addToCart(id, { operation: "set_many", lines, ...more });
    const limits = async (rules: object) => api.browser(
      { action: "limits", version: (await api.sessionOwner(cookie!)).version, limits: rules }, cookie, prefix);
    const open = (id: string, is_open: boolean) => venues.updateOne({ id }, { $set: { is_open } });

    const first = await many([line("D2114", 2), line("D2118")], { revision: 0 });
    assert.deepEqual([first.revision, first.items.map(d => [d.id, d.quantity])], [1, [["D2114", 2], ["D2118", 1]]]);
    // A retry after a lost response can't add the dishes twice.
    await refused(many([line("D2114", 2), line("D2118")], { revision: 0 }), "stale");

    // Each time the first dish is fine and the second is not.
    const before = await stored();
    const preview = await service.previewOrder(id, 1);
    const review = () => api.browser({ action: "review", confirmationId: preview.confirmationId }, cookie, prefix);
    const same = async (call: Promise<unknown>, reason: string) => {
      await refused(call, reason);
      assert.deepEqual(await stored(), before);
    };
    for (const clear of [false, true]) {
      await same(many([line("D2118", 3), line("D9999")], { clear }), "missing_dish");
      await same(many([line("D2118", 3), line("D2103")], { clear }), "allergen");
      await same(many([line("D2118", 3), line("D0001")], { clear }), "restaurant_conflict");
      await same(many([line("D2118", 3)], { clear, revision: 0 }), "stale");
      await open("R085", false);
      await same(many([line("D2118", 3), line("D2114")], { clear }), "closed");
      await open("R085", true);
      for (const lines of [[], [line("D2118"), line("D2118", 2)], [line("D2118"), line("D2114", 51)]])
        await assert.rejects(many(lines, { clear }), { name: "ZodError" });
      assert.deepEqual(await stored(), before);
    }
    await same(many([line("D0001"), line("D0002")]), "restaurant_conflict");
    // Refused edits left the preview usable.
    await review();

    // Reductions stay possible at a closed restaurant, but starting afresh gets every check.
    await open("R085", false);
    await same(many([line("D2114"), line("D2118")], { clear: true }), "closed");
    const less = await many([line("D2114"), line("D2118")]);
    assert.deepEqual([less.revision, less.items.map(d => d.quantity)], [2, [1, 1]]);
    await open("R085", true);
    await refused(review(), "stale");

    const smaller = await stored();
    await limits({ price: { value: 600, inclusive: true } });
    await refused(many([line("D2114"), line("D2118", 2)]), "price");
    await limits({ minutes: { value: 1, inclusive: true } });
    await refused(many([line("D2114", 2), line("D2118", 2)]), "eta");
    assert.deepEqual(await stored(), smaller);
    await limits({});

    // Two clients at one revision: one wins whole, the other changes nothing.
    const plans = [[line("D2114", 3), line("D2118", 3)], [line("D2114", 4), line("D2118", 4)]];
    const race = await Promise.allSettled(plans.map(lines => many(lines, { revision: 2 })));
    const winner = race.findIndex(r => r.status === "fulfilled");
    const loser = race[1 - winner];
    assert.ok(loser.status === "rejected" && loser.reason.reason === "stale");
    const { lines, revision } = (await stored())!;
    assert.deepEqual([lines, revision], [plans[winner], 3]);

    const [one, two] = dishes.filter(d => d.restaurant_id === "R001" && d.veg_type === "veg" && !d.allergens.includes("peanut"));
    const fresh = await many([line(one.id), line(two.id, 2)], { clear: true, revision: 3 });
    assert.deepEqual([fresh.restaurantId, fresh.revision, fresh.items.length], ["R001", 4, 2]);
    // The cart belongs to the account, so a second login finds it unchanged.
    const again = await api.browser({ action: "login", ...login }, undefined, prefix);
    assert.deepEqual(await service.viewCart((await api.sessionOwner(again.cookie!)).userId), await service.viewCart(id));
    assert.equal((await stored())!.revision, 4);
  } finally {
    await db.collection("accounts").deleteOne({ email: login.email });
    if (owner) {
      await db.collection("carts").deleteOne({ _id: owner });
      await db.collection("previews").deleteMany({ owner });
    }
    await venues.drop();
    await menu.drop();
  }
}));
