import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import type { ObjectId } from "mongodb";
import { readCatalogue } from "../scripts/catalogue";
import { withDatabases } from "../scripts/database";
import { needsSecond, propose, status } from "../server/cart";
import { centres } from "../server/catalogue";
import { travelMinutes } from "../server/search";
import { checkout } from "../server/checkout";
import { identity } from "../server/identity";

test("whole rupees, quantity and cancellation boundaries", () => {
  assert.equal(needsSecond(2000), false);
  assert.equal(needsSecond(2001), true);
  for (const quantity of [-1, 0, 1.5, Infinity]) {
    assert.throws(() => propose({ revision: 0, restaurantId: null, lines: [] },
      { revision: 0, operation: "set", dishId: "D2114", quantity }));
  }
  const states = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];
  for (const [i, at] of [0, 20000, 45000, 90000, 150000].entries()) {
    assert.equal(status(new Date(0), false, at), states[i]);
    if (i) assert.equal(status(new Date(0), false, at - 1), states[i-1]);
    assert.equal(status(new Date(0), true, at), "CANCELLED");
  }
});

const profile = { city: "Bengaluru", diet: "veg", allergens: ["peanut"], budget: 500 };
const refused = (call: Promise<unknown>, reason: string) => assert.rejects(call, { reason });

test("Atlas cart safety, approval, rollback, contention and lifecycle", {
  skip: process.env.VERIFY_ATLAS !== "1",
}, async () => withDatabases(async (_, db) => {
  const { restaurants, dishes } = await readCatalogue();
  const prefix = "fixture_" + randomUUID();
  const venues = db.collection(prefix + "restaurants");
  const menu = db.collection(prefix + "dishes");
  const users = db.collection("accounts");
  const orders = db.collection<{ _id: string; owner: ObjectId }>("orders");
  const api = await identity(db);
  const owners: ObjectId[] = [];
  const email = prefix + "@example.org";
  let time = Date.now();
  const service = checkout(db, () => time, prefix);
  try {
    const venue = restaurants.find(r => r.id === "R085")!;
    await venues.insertOne({ ...venue });
    await menu.insertMany(dishes.filter(d => d.restaurant_id === "R085" || d.id === "D0001"));
    const signup = await api.browser({ action: "signup", email, password: randomUUID(),
      profile: { ...profile, addressLine: "Home" } }, undefined, prefix);
    const browser = (data: object) => api.browser(data, signup.cookie, prefix);
    const owner = (await users.findOne({ email }))!._id;
    owners.push(owner);
    const token = (await api.evaluate(profile, prefix)).token;
    const other = (await api.bearer("Bearer " + token)).userId;
    owners.push(other);
    const set = (revision: number, quantity: number, dishId = "D2114") =>
      service.addToCart(owner, { revision, operation: "set", quantity, dishId });
    const limits = (version: number, price: number, minutes = 30) => browser({ action: "limits", version,
      limits: { price: { value: price, inclusive: price !== 300 }, minutes: { value: minutes, inclusive: true } } });
    await limits(0, 300);
    await set(0, 1);
    await refused(set(1, 2), "price");
    await limits(1, 600, 1);
    await refused(set(1, 2), "eta");
    await limits(2, 600);
    assert.equal((await set(1, 2)).items[0].quantity, 2);
    await refused(set(1, 1), "stale");
    const cart = await service.addToCart(owner, { revision: 2, operation: "swap", dishId: "D2114",
      quantity: 1, replacement: "D2118" });
    assert.equal(cart.total, 544);
    assert.equal(cart.etaMinutes, Math.ceil(12 + travelMinutes(venue, centres.Bengaluru)));
    assert.deepEqual(cart.items.map(d => [d.id, d.quantity]), [["D2114", 1], ["D2118", 1]]);
    assert.match(cart.warnings[0], /500/);
    await refused(set(3, 1, "D2103"), "allergen");
    await refused(set(3, 1, "D0001"), "restaurant_conflict");
    assert.deepEqual(await service.viewCart(owner), cart);
    assert.equal((await service.viewCart(other)).total, 0);

    const preview = async (revision = 3) => {
      const { confirmationId } = await service.previewOrder(owner, revision);
      const answer = { action: "decide", confirmationId, stage: "first", accept: true, acceptBudget: true };
      const place = () => service.placeOrder(owner, { confirmationId });
      return { confirmationId, answer, place, approve: () => browser(answer) };
    };
    const first = await preview();
    await refused(first.place(), "approval");
    await refused(service.placeOrder(other, { confirmationId: first.confirmationId }), "invalid_confirmation");
    const evaluation = { stage: "first", accept: true, acceptBudget: true } as const;
    await refused(service.placeOrder(owner, { confirmationId: first.confirmationId, evaluation }), "approval");
    await refused(browser({ ...first.answer, acceptBudget: false }), "budget");
    await browser({ action: "review", confirmationId: first.confirmationId });
    await first.approve();
    await service.addToCart(owner, { revision: 3, operation: "remove", dishId: "D2118" });
    await set(4, 1, "D2118");
    await refused(first.place(), "stale");

    const changed = await preview(5);
    await changed.approve();
    await browser({ action: "profile", profile: { ...profile, addressLine: "Office" }, version: 3 });
    await refused(changed.place(), "stale");
    const restricted = await preview(5);
    await restricted.approve();
    await limits(4, 300);
    await refused(restricted.place(), "price");
    await refused(preview(5), "price");
    await limits(5, 600);
    const issued = await browser({ action: "issue" });
    assert.ok("token" in issued.body && issued.body.token);
    const header = "Bearer " + issued.body.token;
    const before = await api.bearer(header, { diet: "veg", allergens: ["soy"] });
    const old = await preview(5);
    await old.approve();
    await venues.updateOne({}, { $set: { is_open: false } });
    await refused(old.place(), "closed");
    await refused(preview(5), "closed");
    await venues.updateOne({}, { $set: { is_open: true } });
    await menu.updateOne({ id: "D2114" }, { $inc: { price: 1 } });
    await refused(old.place(), "stale");
    await menu.updateOne({ id: "D2114" }, { $inc: { price: -1 } });
    time += 600000;
    await refused(old.place(), "expired");

    const last = await preview(5);
    await last.approve();
    // Force the final insert to fail after consumption and cart clearing.
    await orders.insertOne({ _id: last.confirmationId, owner: other });
    await assert.rejects(last.place(), { code: 11000 });
    assert.deepEqual((await api.bearer(header)).rules, before.rules);
    assert.equal((await service.viewCart(owner)).total, 544);
    assert.equal(await orders.countDocuments({ owner }), 0);
    await orders.deleteOne({ _id: last.confirmationId, owner: other });
    const race = await Promise.allSettled([last.place(), last.place()]);
    assert.equal(race.filter(r => r.status === "fulfilled").length, 1);
    await refused(last.place(), "invalid_confirmation");
    assert.equal(await orders.countDocuments({ owner }), 1);
    assert.equal((await service.viewCart(owner)).total, 0);
    const id = last.confirmationId;
    await refused(service.trackOrder(other, id), "unknown_order");
    await refused(service.cancelOrder(other, id), "unknown_order");
    const placed = time;
    for (const [i, offset] of [0, 20000, 45000, 90000, 150000].entries()) {
      time = placed + offset;
      assert.equal((await service.trackOrder(owner, id)).status,
        ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"][i]);
      if (offset >= 45000) await refused(service.cancelOrder(owner, id), "too_late");
    }

    const after = await api.bearer(header);
    assert.equal(after.version, before.version + 1);
    assert.deepEqual(after.rules, { ...before.rules, limits: {} });
    assert.deepEqual(after.profile, before.profile);
    const newCart = await set(6, 8, "D2118");
    assert.match(newCart.warnings[0], /500/);
    await limits(after.version, 2200);
    const officeRules = (await api.bearer(header)).rules;
    const office = await preview(7);
    await office.approve();
    const challenge = await office.place();
    assert.equal(challenge.outcome, "confirm_again");
    assert.deepEqual((await api.bearer(header)).rules, officeRules);
    await refused(office.place(), "invalid_confirmation");
    const secondCall = () => service.placeOrder(owner, { confirmationId: challenge.confirmationId });
    await refused(secondCall(), "approval");
    const confirmation = { ...office.answer, confirmationId: challenge.confirmationId };
    await refused(browser(confirmation), "stage");
    await browser({ ...confirmation, stage: "second", accept: false, acceptBudget: false });
    await refused(secondCall(), "invalid_confirmation");
    assert.deepEqual((await api.bearer(header)).rules, officeRules);
    assert.equal(await orders.countDocuments({ owner }), 1);
    assert.equal((await service.viewCart(owner)).total, 2176);
    const retry = await preview(7);
    await retry.approve();
    const again = await retry.place();
    assert.equal(again.outcome, "confirm_again");
    await browser({ ...confirmation, confirmationId: again.confirmationId, stage: "second" });
    const approved = await service.placeOrder(owner, { confirmationId: again.confirmationId });
    assert.equal(approved.outcome, "placed");
    assert.deepEqual((await api.bearer(header)).rules, after.rules);
    await service.cancelOrder(owner, approved.orderId);
    assert.equal((await service.trackOrder(owner, approved.orderId)).status, "CANCELLED");

    await service.addToCart(other, { operation: "set", dishId: "D2118", quantity: 8, revision: 0 });
    for (const accept of [false, true]) {
      const large = await service.previewOrder(other, 1);
      assert.equal(large.total, 2176);
      const call = { confirmationId: large.confirmationId, evaluation };
      await refused(service.placeOrder(other, { ...call, evaluation: { ...evaluation, acceptBudget: false } }), "budget");
      const second = await service.placeOrder(other, call);
      assert.equal(second.outcome, "confirm_again");
      assert.notEqual(second.confirmationId, large.confirmationId);
      await refused(service.placeOrder(other, call), "invalid_confirmation");
      await refused(service.placeOrder(other, { ...call, confirmationId: second.confirmationId }), "stage");
      assert.equal(await orders.countDocuments({ owner: other }), 0);
      const result = await service.placeOrder(other, { confirmationId: second.confirmationId,
        evaluation: { ...evaluation, stage: "second", accept } });
      if (!accept) {
        assert.equal(result.outcome, "declined");
        assert.equal(await orders.countDocuments({ owner: other }), 0);
      } else {
        assert.equal(result.outcome, "placed");
        time += 44999;
        await service.cancelOrder(other, result.orderId);
        time += 150000;
        assert.equal((await service.trackOrder(other, result.orderId)).status, "CANCELLED");
      }
    }
  } finally {
    await users.deleteOne({ email });
    await users.deleteMany({ _id: { $in: owners } });
    await db.collection("carts").deleteMany({ _id: { $in: owners } });
    for (const name of ["previews", "orders"]) await db.collection(name).deleteMany({ owner: { $in: owners } });
    await venues.drop();
    await menu.drop();
  }
}));
