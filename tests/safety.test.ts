import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { loadEnvConfig } from "@next/env";
import { NextRequest } from "next/server";
import type { Intent } from "../server/intent";
import { separateLedger } from "./ledger";

// Allergies and limits through the chat route and /mcp when the model is absent, failing, used up or careless.
// Its own file, because each part changes which providers the whole process has.
const live = process.env.VERIFY_ATLAS === "1";
type Reply = { text?: string; error?: string; suggestion?: string; confirmation?: string };

test("safety without a dependable model", { skip: !live, concurrency: 8 }, async (t: TestContext) => {
  loadEnvConfig(process.cwd());
  // Use the test database, so mocked calls never reach the app's usage records.
  [process.env.MONGODB_DB, process.env.MONGODB_TEST_DB] = [process.env.MONGODB_TEST_DB, process.env.MONGODB_DB];
  process.env.GROQ_API_KEY = "";
  process.env.AICREDITS_API_KEY = "";
  process.env.AICREDITS_MODEL = "test/model";
  let answer: ((said: string) => Partial<Intent>) | undefined = undefined;
  const real = globalThis.fetch;
  t.mock.method(globalThis, "fetch", async (url: string | URL | Request, init?: RequestInit) => {
    const target = String(url instanceof Request ? url.url : url);
    if (!/groq\.com|aicredits/.test(target)) return real(url, init);
    if (target.endsWith("/models"))
      return Response.json({ data: [{ id: "test/model", is_active: true, endpoints: ["/v1/chat/completions"], input_cost_per_token_inr: 1e-9, output_cost_per_token_inr: 1e-9 }] });
    if (!answer) return new Response(null, { status: 500 });
    const said = JSON.parse(String(init?.body)).messages.at(-1).content;
    const call = { index: 0, function: { name: "interpret", arguments: JSON.stringify(answer(said)) } };
    return new Response("data: " + JSON.stringify({ choices: [{ delta: { tool_calls: [call] } }], usage: { prompt_tokens: 1, completion_tokens: 1 } }) + "\n\ndata: [DONE]\n\n");
  });
  const { database, service } = await import("../server/account-http");
  const { handleMcp } = await import("../server/mcp");
  const { POST } = await import("../app/api/genie/route");
  const db = database();
  const api = await service();
  const dropLedger = separateLedger(t, db);
  t.after(async () => {
    await dropLedger();
    await db.client.close();
  });

  async function open() {
    const source = "safety-" + randomUUID();
    const { cookie } = await api.browser(
      { action: "signup", email: randomUUID() + "@example.org", password: randomUUID(), profile: { city: "Bengaluru", diet: "nonveg", budget: 500, addressLine: "Test road", allergens: [] } },
      undefined, source,
    );
    const { userId: owner } = await api.sessionOwner(cookie!);
    let shown: Reply = {};
    async function post(body: object) {
      const response = await POST(new NextRequest("https://test.local/api/genie", {
        method: "POST",
        headers: { origin: "https://test.local", "content-type": "application/json", cookie: "__Host-twiggy=" + cookie },
        body: JSON.stringify(body),
      }));
      const lines: Reply[] = (await response.text()).trim().split("\n").map((line) => JSON.parse(line));
      const pick = <K extends keyof Reply>(name: K) => lines.findLast((e) => e[name])?.[name];
      return (shown = {
        suggestion: pick("suggestion"), confirmation: pick("confirmation"), error: pick("error"),
        text: lines.map((e) => e.text).filter(Boolean).join("\n"),
      });
    }
    // Another assistant on the same account, with its own token.
    async function mcp(name: string, args: object) {
      const { body } = await api.browser({ action: "issue" }, cookie, source);
      const { token } = body as unknown as { token: string };
      const version = "2026-07-28";
      const response = await handleMcp(new Request("https://test.invalid/mcp", {
        method: "POST",
        headers: { authorization: "Bearer " + token, "content-type": "application/json", accept: "application/json, text/event-stream",
          "mcp-protocol-version": version, "mcp-method": "tools/call", "mcp-name": name },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args,
          _meta: { "io.modelcontextprotocol/protocolVersion": version, "io.modelcontextprotocol/clientCapabilities": {} } } }),
      }));
      const raw = await response.text();
      return JSON.parse(raw.startsWith("event:") ? raw.split("data: ")[1] : raw).result.structuredContent.result as { reason?: string; revision?: number };
    }
    return {
      owner, post, mcp,
      say: async (text: string) => (await post({ text, suggestion: shown.suggestion, confirmation: shown.confirmation })).text!,
      set: (dishId: string) => mcp("add_to_cart", { edit: { operation: "set", dishId, quantity: 1 } }),
      browser: (data: object) => api.browser(data, cookie, source),
      account: () => api.sessionOwner(cookie!),
      policy: async () => (await api.sessionOwner(cookie!)).policy,
      cart: () => db.collection("carts").findOne({ _id: owner }),
      lines: async () => (await db.collection("carts").findOne({ _id: owner }))?.lines ?? [],
      orders: () => db.collection("orders").countDocuments({ owner }),
      close: async () => {
        for (const n of ["orders", "previews", "genieTurns"]) await db.collection(n).deleteMany({ owner });
        for (const n of ["accounts", "carts", "genie"]) await db.collection(n).deleteOne({ _id: owner });
      },
    };
  }
  type Chat = Awaited<ReturnType<typeof open>>;
  type Case = [string, (chat: Chat) => Promise<void>];
  const run = (part: string, cases: Case[]) =>
    Promise.all(cases.map(([name, check]) => t.test(part + " · " + name, async () => {
      const chat = await open();
      try {
        await check(chat);
      } finally {
        await chat.close();
      }
    })));
  const questions = (text: string) => text.split("?").length - 1;

  // D2103 lists peanut, D0151 dairy and tree nuts, D0159 egg, D0004 gluten.
  const stated: [string, string, string?][] = [
    ["Peanuts make me swell up", "peanut", "D2103"],
    ["Peanuts give me a reaction", "peanut", "D2103"],
    ["peanuts could kill me", "peanut", "D2103"],
    ["I cannot tolerate dairy", "dairy", "D0151"],
    ["I can't digest milk", "dairy", "D0151"],
    ["mujhe doodh se dikkat hai", "dairy", "D0151"],
    ["kaju se problem hoti hai", "tree_nut", "D0151"],
    ["No peanuts or cashews please", "tree_nut", "D0151"],
    ["I get hives from eggs", "egg", "D0159"],
    ["I have celiac disease", "gluten", "D0004"],
    ["I react badly to shellfish", "shellfish"],
  ];
  const kept: Case[] = stated.map(([text, tag, dish]) => [text, async (chat) => {
    await chat.say(text);
    assert((await chat.policy()).excluded.includes(tag as "peanut"), text);
    if (dish) assert.equal((await chat.set(dish)).reason, "allergen", text);
    assert.deepEqual(await chat.lines(), []);
  }]);
  const unread: Case[] = [
    ["a food Twiggy can't check pauses ordering", async (chat) => {
      assert.match(await chat.say("I'm allergic to kiwi"), /can’t check dishes for kiwi.*paused/);
      assert.deepEqual((await chat.policy()).unsupported, ["kiwi"]);
      assert.equal((await chat.set("D2118")).reason, "unsupported_allergen");
    }],
    ["an allergy without a food holds the chat until it is named", async (chat) => {
      const reply = await chat.say("I have an allergy");
      assert.match(reply, /Which food are you allergic to\?.*add it in Your profile/);
      assert.equal(questions(reply), 1);
      await chat.post({ dish: "D2118" });
      assert.match(await chat.say("yes"), /Which food are you allergic to/);
      assert.deepEqual(await chat.lines(), []);
      await chat.say("peanuts");
      assert.deepEqual((await chat.policy()).excluded, ["peanut"]);
      await chat.post({ dish: "D2118" });
      await chat.say("yes");
      assert.equal((await chat.lines()).length, 1);
    }],
  ];

  await run("no provider", [
    ...kept,
    ...unread,
    ["an unsure allergy leaves the food out and asks one question", async (chat) => {
      const reply = await chat.say("I might be allergic to nuts");
      assert.equal(questions(reply), 1);
      assert.deepEqual((await chat.policy()).excluded.sort(), ["peanut", "tree_nut"]);
      assert.equal((await chat.set("D2103")).reason, "allergen");
      // Other food can still be ordered, and "no" answers the question.
      assert.match(await chat.say("no"), /What would you like/);
      await chat.post({ dish: "D2118" });
      await chat.say("yes");
      assert.equal((await chat.lines()).length, 1);
      assert.deepEqual((await chat.policy()).excluded.sort(), ["peanut", "tree_nut"]);
    }],
    ["another food can be added to an unsure answer", async (chat) => {
      await chat.say("nut allergy maybe");
      assert.match(await chat.say("yes"), /Which food are you allergic to/);
      await chat.say("milk");
      assert((await chat.policy()).excluded.includes("dairy"));
    }],
    ["an unsure allergy to nothing in particular holds adding and checkout, but not removing", async (chat) => {
      await chat.post({ dish: "D2118" });
      await chat.say("yes");
      const before = await chat.cart();
      assert.equal(questions(await chat.say("I might be allergic to something")), 1);
      const again = await chat.say("checkout");
      assert.match(again, /Which food are you allergic to/);
      assert.equal(questions(again), 1);
      assert.match(await chat.say("double it"), /Which food are you allergic to/);
      assert.deepEqual((await chat.cart())!.lines, before!.lines);
      assert.equal((await chat.cart())!.revision, before!.revision);
      assert.equal(await chat.orders(), 0);
      await chat.say("remove the last one");
      assert.deepEqual(await chat.lines(), []);
    }],
    ["only a clear denial withdraws it, and declining a dish doesn't", async (chat) => {
      await chat.say("I might be allergic to something");
      await chat.post({ dish: "D2118" });
      await chat.say("no");
      await chat.post({ dish: "D2118" });
      assert.match(await chat.say("yes"), /Which food are you allergic to/);
      assert.match(await chat.say("no allergies"), /no allergy noted/);
      await chat.post({ dish: "D2118" });
      await chat.say("yes");
      assert.equal((await chat.lines()).length, 1);
      assert.deepEqual((await chat.policy()).excluded, []);
    }],
    ["adding the allergy in the profile answers it", async (chat) => {
      await chat.say("I might be allergic to something");
      const { version } = await chat.account();
      await chat.browser({ action: "profile", version, profile: { city: "Bengaluru", diet: "nonveg", budget: 500, addressLine: "Test road", allergens: ["peanuts"] } });
      await chat.post({ dish: "D2118" });
      await chat.say("yes");
      assert.equal((await chat.lines()).length, 1);
    }],
    ["a negated limit keeps the real one, and a dearer dish is refused", async (chat) => {
      await chat.say("under 300");
      for (const text of ["Keep it under ₹300, not under ₹500", "Don't change my limit to under ₹600", "Is this under ₹500?"]) {
        await chat.say(text);
        assert.deepEqual((await chat.policy()).limits.price, { value: 300, inclusive: false }, text);
      }
      const before = await chat.cart();
      assert.equal((await chat.set("D0603")).reason, "price");
      assert.equal((await chat.cart())?.revision, before?.revision);
      assert.match(await chat.say("Under ₹250 or maybe under ₹400"), /two limits.*stricter one, ₹250/);
      assert.equal((await chat.policy()).limits.price?.value, 250);
      // A clear new limit still replaces it, even when higher.
      await chat.say("don't go over 400");
      assert.deepEqual((await chat.policy()).limits.price, { value: 400, inclusive: true });
    }],
  ]);

  process.env.AICREDITS_API_KEY = "test";
  await run("the only provider fails", [...kept, ...unread]);

  await run("daily limit reached", [...kept, ...unread].map(([name, check]): Case => [name, async (chat) => {
    const day = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    await db.collection("genie").updateOne({ _id: chat.owner }, { $set: { day, turns: 60 } }, { upsert: true });
    await check(chat);
  }]));

  // The model answers, but leaves out the allergy or repeats a limit the user only mentioned.
  answer = (said) => said.startsWith("Is this") ? { action: "clarify", restrictions: { price: { value: 500, inclusive: false } } } : { action: "suggest", dish: "dosa" };
  await run("a careless model", [
    ...kept,
    ...unread,
    ["a question about a price sets no limit", async (chat) => {
      await chat.say("Is this under ₹500?");
      assert.equal((await chat.policy()).limits.price, undefined);
    }],
    ["asking which allergens are checked never holds an order", async (chat) => {
      await chat.say("what allergens do you check?");
      await chat.post({ dish: "D2118" });
      await chat.say("yes");
      assert.equal((await chat.lines()).length, 1);
    }],
  ]);
});
