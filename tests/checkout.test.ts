import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import type { ObjectId } from "mongodb";
import { readCatalogue } from "../scripts/catalogue";
import { withDatabases } from "../scripts/database";
import { edit, needsSecond, propose, reduces, status, type Line } from "../server/cart";
import { centres } from "../server/catalogue";
import { travelMinutes } from "../server/search";
import { checkout } from "../server/checkout";
import { identity } from "../server/identity";

test("whole rupees, quantity and cancellation boundaries", () => {
  assert.equal(needsSecond(2000), false);
  assert.equal(needsSecond(2001), true);
  for (const quantity of [-1, 0, 1.5, 51, Infinity]) {
    assert.throws(() => propose({ revision: 0, restaurantId: null, lines: [] },
      { revision: 0, operation: "set", dishId: "D2114", quantity }));
  }
  const cart = { revision: 3, restaurantId: "R085", lines: [{ dishId: "D2114", quantity: 2 }, { dishId: "D2118", quantity: 49 }] };
  const set = (dishId: string, quantity: number) => propose(cart, { operation: "set", dishId, quantity });
  assert.equal(set("D2114", 1).revision, 4);
  assert.throws(() => propose(cart, { operation: "swap", dishId: "D2114", replacement: "D2118", quantity: 2 }), { reason: "quantity" });
  assert.ok(reduces(cart, set("D2114", 1)));
  assert.ok(reduces(cart, propose(cart, { operation: "remove", dishId: "all" })));
  assert.ok(!reduces(cart, set("D2114", 3)));
  assert.ok(!reduces(cart, set("D0001", 1)));
  assert.ok(!reduces(cart, propose(cart, { operation: "swap", dishId: "D2114", replacement: "D2118", quantity: 1 })));
  const states = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];
  for (const [i, at] of [0, 20000, 45000, 90000, 150000].entries()) {
    assert.equal(status(new Date(0), false, at), states[i]);
    if (i) assert.equal(status(new Date(0), false, at - 1), states[i-1]);
    assert.equal(status(new Date(0), true, at), "CANCELLED");
  }
});

test("several dishes in one edit", () => {
  const cart = { revision: 3, restaurantId: "R085", lines: [{ dishId: "D2114", quantity: 2 }, { dishId: "D2118", quantity: 1 }] };
  const many = (lines: Line[], more: object = {}) => propose(cart, { operation: "set_many", lines, ...more });
  const line = (dishId: string, quantity = 1) => ({ dishId, quantity });
  // Quantities are exact, dishes left out stay, and the whole edit is one revision.
  assert.deepEqual(many([line("D2118", 4), line("D2112")]),
    { revision: 4, restaurantId: "R085", lines: [line("D2114", 2), line("D2118", 4), line("D2112")] });
  assert.deepEqual(many([line("D0001", 3), line("D0002")], { clear: true, revision: 3 }),
    { revision: 4, restaurantId: null, lines: [line("D0001", 3), line("D0002")] });
  assert.deepEqual(many([line("D2114")], { clear: false }).lines, [line("D2114"), line("D2118")]);
  assert.throws(() => many([line("D2112")], { revision: 2 }), { reason: "stale" });
  assert.ok(reduces(cart, many([line("D2114"), line("D2118")])));
  assert.ok(!reduces(cart, many([line("D2114"), line("D2118", 2)])));
  const menu = Array.from({ length: 26 }, (_, i) => line("D" + (1000 + i)));
  assert.equal(many(menu.slice(1), { clear: true }).lines.length, 25);
  for (const lines of [[], menu, [line("D2114"), line("D2114", 2)], [line("D2114", 51)], [line("D2114", 0)], [line("secret")]])
    assert.throws(() => many(lines), { name: "ZodError" });
  assert.throws(() => many([line("D2114")], { clear: "yes" }), { name: "ZodError" });
  // Every earlier shape is still accepted as it was.
  for (const old of [{ operation: "set", dishId: "D2114", quantity: 1 }, { operation: "remove", dishId: "all" },
    { operation: "swap", dishId: "D2114", replacement: "D2118", quantity: 1 }, { operation: "replace", revision: 3, dishId: "D2114", quantity: 1 }])
    assert.deepEqual(edit.parse(old), old);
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
    await refused(last.place(), "already_placed");
    await refused(service.placeOrder(other, { confirmationId: last.confirmationId }), "invalid_confirmation");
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
    // A lost response is recoverable from either stage's confirmation ID.
    for (const confirmationId of [retry.confirmationId, again.confirmationId])
      await assert.rejects(service.placeOrder(owner, { confirmationId }),
        { reason: "already_placed", message: new RegExp(retry.confirmationId) });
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

    // Reductions are always allowed, even over a limit, against a new diet or at a closed restaurant.
    const visitor = (await api.evaluate({ ...profile, city: "Delhi" }, prefix)).token;
    const guest = (await api.bearer("Bearer " + visitor)).userId;
    owners.push(guest);
    const edit = (dishId: string, quantity: number) => service.addToCart(guest, { operation: "set", dishId, quantity });
    await edit("D2114", 3);
    const far = await edit("D2118", 3);
    assert.match(far.warnings[0], /is in Bengaluru but your address is in Delhi\. Delivery takes about \d+ minutes/);
    const trip = await service.previewOrder(guest, 2);
    assert.deepEqual(trip.warnings, far.warnings);
    await refused(service.placeOrder(guest, { confirmationId: trip.confirmationId,
      evaluation: { ...evaluation, acceptBudget: false } }), "budget");
    await api.bearer("Bearer " + visitor, { price: { value: 300, inclusive: true } });
    await refused(edit("D2118", 4), "price");
    assert.equal((await edit("D2118", 2)).total, 1360);
    await refused(service.previewOrder(guest, 3), "price");
    await api.bearer("Bearer " + visitor, { allergens: ["sesame"] });
    await venues.updateOne({}, { $set: { is_open: false } });
    const closed = await edit("D2118", 1);
    assert.match(closed.warnings.join(), /is closed.*can’t check one or more/);
    await refused(edit("D2118", 2), "closed");
    await refused(service.previewOrder(guest, 4), "closed");
    await venues.updateOne({}, { $set: { is_open: true } });
    await refused(service.previewOrder(guest, 4), "unsupported_allergen");
    assert.equal((await service.addToCart(guest, { operation: "remove", dishId: "all" })).total, 0);

    // Replacing the cart is one step: a new dish that fails any check leaves the old cart as it was.
    const swapper = (await api.evaluate(profile, prefix)).token;
    const diner = (await api.bearer("Bearer " + swapper)).userId;
    owners.push(diner);
    await venues.insertOne({ ...restaurants.find(r => r.id === "R001")!, is_open: true });
    const add = (dishId: string, quantity = 1) => service.addToCart(diner, { operation: "set", dishId, quantity });
    const replace = (dishId: string, quantity = 1, revision?: number) =>
      service.addToCart(diner, { operation: "replace", dishId, quantity, revision });
    await add("D2114", 2);
    await add("D2118");
    const full = await service.viewCart(diner);
    await refused(replace("D2103"), "allergen");
    await refused(replace("D0001", 1, 1), "stale");
    await refused(replace("D9999"), "missing_dish");
    await venues.updateOne({ id: "R001" }, { $set: { is_open: false } });
    await refused(replace("D0001"), "closed");
    await venues.updateOne({ id: "R001" }, { $set: { is_open: true } });
    await venues.updateOne({ id: "R085" }, { $set: { is_open: false } });
    // Keeping one dish of a closed restaurant is still a new cart, so it gets the full checks.
    await refused(replace("D2114"), "closed");
    await venues.updateOne({ id: "R085" }, { $set: { is_open: true } });
    assert.deepEqual(await service.viewCart(diner), full);
    const earlier = await service.previewOrder(diner, 2);
    const swapped = await replace("D0001");
    assert.deepEqual(swapped.items.map(d => [d.id, d.quantity]), [["D0001", 1]]);
    assert.equal(swapped.restaurantId, "R001");
    await refused(service.placeOrder(diner, { confirmationId: earlier.confirmationId, evaluation }), "stale");
    await api.bearer("Bearer " + swapper, { diet: "veg", price: { value: 300, inclusive: true } });
    await refused(replace("D2121"), "diet");
    await refused(replace("D2114", 2), "price");
    assert.deepEqual((await service.viewCart(diner)).items.map(d => d.id), ["D0001"]);
  } finally {
    await users.deleteOne({ email });
    await users.deleteMany({ _id: { $in: owners } });
    await db.collection("carts").deleteMany({ _id: { $in: owners } });
    for (const name of ["previews", "orders"]) await db.collection(name).deleteMany({ owner: { $in: owners } });
    await venues.drop();
    await menu.drop();
  }
}));
