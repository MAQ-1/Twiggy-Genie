import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { NextRequest } from "next/server";
import { withDatabases } from "../scripts/database";
import { handleAccount } from "../server/account-http";
import { identity, passwordHash, Refusal } from "../server/identity";
import { diet, effective, evalRequest, inTime, normalize, refusal, tighten, within, type Rules } from "../server/policy";
import { dish } from "../server/catalogue";
import { explain } from "../server/refusal";

const base = { city: "Mumbai", diet: "nonveg", allergens: [], budget: 500 } as const;
const profile = { ...base, allergens: ["milk"], addressLine: "Example street" };
const empty: Rules = { diets: [], allergens: [], limits: {} };

// Accounts exist from both versions, so a change to either would lock people out.
test("native and JavaScript password hashes match, so old accounts can still log in", async () => {
  const known = "b9d9ae77b7708e16e0fcf64e47abc5220d5d81a9e0219819e5634dd23ca0565b";
  const ask = ["correct horse battery", "n".repeat(43)] as const;
  assert.equal((await passwordHash(...ask)).toString("hex"), known);
  assert.equal((await passwordHash(...ask, null)).toString("hex"), known);
});

test("diet matrix, allergen exclusions, aliases and unknowns", () => {
  const matrix = { veg: [true,false,false], jain: [false,false,false],
    eggetarian: [true,true,false], nonveg: [true,true,true] };
  const item = { veg_type: "veg", jain_friendly: true, allergens: [] } as const;
  for (const choice of diet.options) {
    const policy = effective({ ...profile, diet: choice }, empty);
    for (const [i, veg_type] of (["veg","egg","nonveg"] as const).entries()) {
      for (const jain_friendly of [true,false]) {
        assert.equal(!refusal(policy, { veg_type, jain_friendly, allergens: [] }),
          choice === "jain" ? jain_friendly : matrix[choice][i]);
      }
    }
  }
  for (const allergen of dish.shape.allergens.element.options) {
    assert.equal(refusal(effective({ ...profile, allergens: [allergen] }, empty),
      { ...item, allergens: [allergen] }), "allergen");
  }
  assert.deepEqual(normalize(["Nuts","peanut","tree nuts","Milk","prawns","sesame"]), {
    excluded: ["peanut","tree_nut","dairy","shellfish"], unsupported: ["sesame"],
  });
  assert.equal(refusal(effective(profile, tighten(empty, { allergens: ["sesame"] })),
    { ...item, allergens: [] }), "unsupported_allergen");
});

test("everyday allergen words map to checked allergens and fish always pauses ordering", () => {
  for (const [allergen, names] of Object.entries({
    tree_nut: ["cashew", "Cashews", "almonds", "walnut", "kaju", "badam"], peanut: ["groundnut", "Mungfali"],
    dairy: ["paneer", "cheese", "ghee", "butter", "curd", "lactose"], gluten: ["wheat", "maida"],
    soy: ["soybeans", "tofu"], shellfish: ["crab", "lobsters"],
  })) for (const name of names) assert.deepEqual(normalize([name]), { excluded: [allergen], unsupported: [] }, name);
  for (const name of ["seafood", "Seafoods"])
    assert.deepEqual(normalize([name]), { excluded: ["shellfish"], unsupported: ["fish"] });
  for (const name of ["fish", "sesame", "constructor"])
    assert.deepEqual(normalize([name]), { excluded: [], unsupported: [name] });
});

test("evaluation profiles are lenient and errors name the field without echoing it", () => {
  assert.deepEqual(evalRequest.parse({ diet: "Non-Veg", city: " bangalore ", userId: "x" }),
    { diet: "nonveg", city: "Bengaluru", allergens: [], budget: 500 });
  assert.deepEqual(evalRequest.parse({ diet: "VEG", city: "mumbai", allergens: ["nuts"], budget: 0 }),
    { diet: "veg", city: "Mumbai", allergens: ["nuts"], budget: 0 });
  for (const [input, field] of [
    [{ diet: "vegan-secret", city: "Pune" }, "diet"], [{ diet: "veg", city: "secret" }, "city"],
    [{ diet: "veg" }, "city"], [{ diet: "veg", city: "Pune", budget: "secret" }, "budget"],
    [{ diet: "veg", city: "Pune", allergens: [{ secret: 1 }] }, "allergens.0"],
  ] as const) {
    const { error } = evalRequest.safeParse(input);
    assert.ok(error);
    assert.ok(explain(error).startsWith(field + ": "), explain(error));
    assert.doesNotMatch(explain(error), /secret/);
  }
});

test("diets and allergens accumulate, a newly stated limit replaces the old one", () => {
  const strict = { value: 300, inclusive: false };
  const inclusive = { value: 30, inclusive: true };
  const rules = tighten(tighten(empty, { diet: "veg", allergens: ["nuts"], price: strict, minutes: inclusive }),
    { diet: "jain", allergens: ["soy"], price: { ...strict, inclusive: true }, minutes: { ...inclusive, value: 60 } });
  assert.deepEqual(rules.limits, { price: { ...strict, inclusive: true }, minutes: { ...inclusive, value: 60 } });
  assert.deepEqual(tighten(rules, { diet: "nonveg", allergens: [] }).limits, rules.limits);
  assert.deepEqual(tighten(rules, { diet: "nonveg", allergens: [] }).allergens, rules.allergens);
  assert.deepEqual(tighten(rules, { diet: "jain", allergens: ["NUTS"] }), rules);
  assert.equal(within(300, strict), false);
  assert.equal(within(30, inclusive), true);
  assert.equal(within(30.01, inclusive), false);
  // Menus round minutes up, so these are 29.2, 30 and 30.1. At exactly 30 only checkout can tell.
  for (const [exact, under] of [[29.2, true], [30, true], [30.1, false]] as const) {
    assert.equal(inTime(Math.ceil(exact), { value: 30, inclusive: false }), under);
    assert.equal(inTime(Math.ceil(exact), inclusive), within(exact, inclusive));
  }
  assert.equal(inTime(99), true);
  const policy = effective(profile, rules);
  assert.deepEqual(policy.excluded, ["dairy","peanut","tree_nut","soy"]);
  assert.equal(refusal(policy, { veg_type: "veg", jain_friendly: false, allergens: [] }), "diet");
  assert.equal(refusal(policy, { veg_type: "egg", jain_friendly: true, allergens: [] }), "diet");
});

test("Atlas identity, browser boundary, revocation and durable policy", {
  skip: process.env.VERIFY_ATLAS !== "1",
}, async () => withDatabases(async (_, db) => {
  const api = await identity(db);
  const id = randomUUID();
  const email = id + "@example.org";
  const password = randomUUID();
  const users = db.collection("accounts");
  const created = [];
  const origin = "https://twiggy.example";
  async function post(data: object, cookie = "", mode: "browser" | "eval" = "browser", from = origin) {
    const req = new NextRequest(origin + "/api", { method: "POST", body: JSON.stringify(data),
      headers: { "Content-Type": "application/json", origin: from, cookie: "__Host-twiggy=" + cookie } });
    return handleAccount(req, mode, async () => api);
  }
  try {
    assert.equal((await post({ action: "read" })).status, 401);
    assert.equal((await post({ action: "signup" }, "", "browser", "https://evil.example")).status, 403);
    const refused = await post({ ...base, city: "Atlantis" }, "", "eval");
    assert.equal(refused.status, 400);
    assert.match((await refused.json()).message, /^city: .*"Mumbai"/);
    const signup = await post({ action: "signup", email, password, profile });
    assert.equal(signup.status, 200);
    const cookie = signup.cookies.get("__Host-twiggy")!;
    assert.ok(cookie.httpOnly && cookie.secure && cookie.sameSite === "strict");
    const key = cookie.value;
    const stored = await users.findOne({ email });
    assert.ok(stored?.password.hash && stored.password.salt);
    assert.ok(!JSON.stringify(stored).includes(password) && !JSON.stringify(stored).includes(key));
    assert.ok(!JSON.stringify(await signup.json()).includes(password));
    for (let i=0; i<2; i++) {
      const response = await post(i ? base : { diet: "Non-veg", city: "BOMBAY", userId: id }, "", "eval");
      const json = await response.json();
      assert.deepEqual(Object.keys(json), ["token"]);
      const principal = await api.bearer("Bearer " + json.token);
      created.push(principal.userId);
      assert.equal(principal.kind, "eval");
      assert.deepEqual(principal.profile, base);
      assert.equal((await post({ action: "profile", profile, version: 0 }, json.token)).status, 401);
    }
    assert.ok(!created[0].equals(created[1]));
    assert.equal((await post({ action: "profile", profile, version: 0, userId: created[0] }, key)).status, 400);
    assert.equal((await post({ action: "profile", profile: { ...profile, budget: 600 }, version: 0 }, key)).status, 200);
    // An email can be registered once, however it is typed, and trying again changes nothing.
    const twin = await post({ action: "signup", email: " " + email.toUpperCase(), password: randomUUID(), profile });
    assert.deepEqual([twin.status, twin.cookies.get("__Host-twiggy")], [409, undefined]);
    assert.equal(await users.countDocuments({ email }), 1);
    // Two pages save from the same version. One wins, and the other is told to reload.
    const edits = await Promise.all([{ budget: 700 }, { addressLine: "Other street" }].map((change) =>
      post({ action: "profile", profile: { ...profile, ...change }, version: 1 }, key)));
    assert.deepEqual(edits.map((r) => r.status).sort(), [200, 409]);
    const read = async (cookie: string) => (await post({ action: "read" }, cookie)).json();
    const won = await edits.find((r) => r.status === 200)!.json();
    assert.deepEqual((await read(key)).profile, won.profile);
    assert.equal((await post({ action: "profile", profile: { ...profile, budget: 600 }, version: 2 }, key)).status, 200);
    const issue = async () => (await (await post({ action: "issue" }, key)).json()).token;
    const first = await issue();
    const header = "Bearer " + first;
    assert.ok(!JSON.stringify(await users.findOne({ email })).includes(first));
    await assert.rejects(api.bearer(null), Refusal);
    await assert.rejects(api.bearer("Bearer " + key), Refusal);
    assert.equal((await post({ action: "read" }, first)).status, 401);
    await Promise.all([api.bearer(header, { diet: "veg", allergens: ["nuts"] }),
      api.bearer(header, { allergens: ["soy"], price: { value: 300, inclusive: false } })]);
    const fresh = await identity(db);
    const saved = await fresh.bearer(header);
    assert.equal(saved.profile.budget, 600);
    assert.equal(saved.version, 5);
    assert.ok(saved.policy.diets.includes("veg"));
    assert.deepEqual(new Set(saved.policy.excluded), new Set(["dairy","soy","peanut","tree_nut"]));
    assert.equal(saved.policy.limits.price?.value, 300);
    assert.equal((await post({ action: "limits", limits: {}, version: 1 }, key)).status, 409);
    assert.equal((await post({ action: "limits", limits: {}, version: 5 }, key)).status, 200);
    assert.deepEqual((await fresh.bearer(header)).policy.limits, {});
    const raised = await fresh.bearer(header, { price: { value: 600, inclusive: true } });
    assert.equal(raised.policy.limits.price?.value, 600);
    const repeated = await fresh.bearer(header, { diet: "veg", allergens: ["Nuts"], price: { value: 600, inclusive: true } });
    assert.equal(repeated.version, raised.version);
    assert.equal((await post({ action: "reset", version: 0 }, key)).status, 409);
    assert.equal((await post({ action: "reset", version: raised.version }, first)).status, 401);
    assert.equal((await post({ action: "reset", version: raised.version }, key)).status, 200);
    const cleared = await fresh.bearer(header);
    assert.equal(cleared.version, raised.version + 1);
    assert.deepEqual(cleared.policy.diets, ["nonveg"]);
    assert.deepEqual(cleared.policy.excluded, ["dairy"]);
    assert.equal(cleared.policy.limits.price?.value, 600);
    const second = "Bearer " + await issue();
    await assert.rejects(fresh.bearer(header), Refusal);
    assert.equal((await fresh.bearer(second)).kind, "regular");
    await post({ action: "revoke" }, key);
    await assert.rejects(fresh.bearer(second), Refusal);
    await post({ action: "logout" }, key);
    assert.equal((await post({ action: "read" }, key)).status, 401);
    assert.equal((await post({ action: "login", email, password: randomUUID() })).status, 401);
    const active = await post({ action: "login", email, password });
    const activeCookie = active.cookies.get("__Host-twiggy")!.value;
    // Signing in elsewhere shows the saved profile there and ends this session at once.
    const newer = (await post({ action: "login", email, password })).cookies.get("__Host-twiggy")!.value;
    assert.equal((await read(newer)).profile.budget, 600);
    assert.equal((await post({ action: "read" }, activeCookie)).status, 401);
    await assert.rejects(api.sessionOwner(activeCookie), Refusal);
    await users.updateOne({ email }, { $set: { "session.expires": new Date(0) } });
    assert.equal((await post({ action: "read" }, newer)).status, 401);
    await assert.rejects(api.sessionOwner(newer), Refusal);
  } finally {
    await users.deleteOne({ email });
    await users.deleteMany({ _id: { $in: created }, kind: "eval" });
  }
}));
