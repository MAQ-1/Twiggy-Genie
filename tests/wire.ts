import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { Db, ObjectId } from "mongodb";
import { NextRequest } from "next/server";
import { directory, readCatalogue } from "../scripts/catalogue";
import { withDatabases } from "../scripts/database";
import { handleAccount } from "../server/account-http";
import { checkout } from "../server/checkout";
import { identity } from "../server/identity";
import { handleMcp } from "../server/mcp";
import { atlasCatalogue } from "../server/search";

// Twiggy as an outside client sees it: only the two HTTP handlers, the token and the tool replies.
// Every run has its own menu, clock and accounts in the test database, and removes them.
const origin = "https://twiggy.example";
export const version = "2025-11-25";
type Reply = { reason?: string; message?: string; outcome?: string; confirmationId: string; orderId: string; [key: string]: unknown };

async function open(db: Db) {
  const prefix = "wire_" + randomUUID();
  const venues = db.collection(prefix + "restaurants");
  const menu = db.collection(prefix + "dishes");
  const api = await identity(db);
  const owners: ObjectId[] = [];
  const clock = { now: Date.now() };
  const connect = () => ({ auth: Promise.resolve(api), catalogue: atlasCatalogue(db, prefix), commerce: checkout(db, () => clock.now, prefix) });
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
  const rows: { id: string; description: string }[] = JSON.parse(await readFile(directory + "restaurants.json", "utf8"));
  async function seed() {
    await venues.insertMany(rows.map((row) => ({ ...row })));
    await menu.insertMany((await readCatalogue()).dishes);
    // 2 × D2114 is exactly ₹2,000. One of each is ₹2,001.
    await menu.updateOne({ id: "D2114" }, { $set: { price: 1000 } });
    await menu.updateOne({ id: "D2118" }, { $set: { price: 1001 } });
  }
  async function close() {
    for (const name of ["orders", "previews"]) await db.collection(name).deleteMany({ owner: { $in: owners } });
    for (const name of ["accounts", "carts"]) await db.collection(name).deleteMany({ _id: { $in: owners } });
    await venues.drop();
    await menu.drop();
  }
  return { account, rpc, user, evaluator, member, menu, rows, clock, seed, close };
}

export const withWire = (run: (wire: Awaited<ReturnType<typeof open>>) => Promise<void>) => withDatabases(async (_, db) => {
  const wire = await open(db);
  try {
    await wire.seed();
    await run(wire);
  } finally {
    await wire.close();
  }
});
