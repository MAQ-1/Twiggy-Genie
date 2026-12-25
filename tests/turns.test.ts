import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { loadEnvConfig } from "@next/env";
import { NextRequest } from "next/server";
import type { Intent } from "../server/intent";

// Conversation regressions through the chat route, with a stubbed model and real Atlas state.
// Accounts are temporary. The catalogue is only read and touched as a normal cart does.
const live = process.env.VERIFY_ATLAS === "1";
type Reply = {
  text?: string;
  error?: string;
  confirmation?: string;
  suggestion?: string;
  dishId?: string;
  reason?: string;
  waiting?: string | null;
};
const model: Record<string, Intent> = {
  "I'm allergic to milk and cashews": {
    action: "suggest",
    restrictions: { allergens: ["milk", "cashews", "kiwi"] },
  },
  "I'm allergic to milk and nuts": { action: "suggest", restrictions: { allergens: ["milk", "nuts"] } },
  "I am vegetarian and jain": { action: "suggest", restrictions: { diet: "veg" } },
  "biryani under ₹1,500": { action: "suggest", dish: "biryani" },
  "biryani within 1 hour": {
    action: "suggest",
    dish: "biryani",
    restrictions: { price: { value: 1, inclusive: true } },
  },
  "no onion, egg biryani please": {
    action: "suggest",
    dish: "egg biryani",
    restrictions: { allergens: ["egg"] },
  },
  "add Masala Dosa (Large)": { action: "add", dish: "Masala Dosa (Large)" },
  "remove one Mysore Masala Dosa": { action: "remove", dish: "Mysore Masala Dosa", quantity: 1 },
  "yes but wait": { action: "clarify" },
  "yes?": { action: "clarify" },
};

function stub(t: TestContext) {
  const real = globalThis.fetch;
  t.mock.method(globalThis, "fetch", async (url: string | URL | Request, init?: RequestInit) => {
    const target = String(url instanceof Request ? url.url : url);
    if (!target.startsWith("https://api.aicredits.in/")) return real(url, init);
    if (target.endsWith("/models"))
      return Response.json({
        data: [
          {
            id: "test/model",
            is_active: true,
            endpoints: ["/v1/chat/completions"],
            input_cost_per_token_inr: 1e-9,
            output_cost_per_token_inr: 1e-9,
          },
        ],
      });
    const { messages } = JSON.parse(String(init?.body));
    const intent = model[messages[1].content];
    assert(intent, "Unexpected model call: " + messages[1].content);
    const call = { index: 0, function: { name: "interpret", arguments: JSON.stringify(intent) } };
    return new Response(
      "data: " +
        JSON.stringify({
          choices: [{ delta: { tool_calls: [call] } }],
          usage: { prompt_tokens: 1, completion_tokens: 1 },
        }) +
        "\n\ndata: [DONE]\n\n",
    );
  });
}

test("chat regressions", { skip: !live, concurrency: 5 }, async (t) => {
  loadEnvConfig(process.cwd());
  process.env.AICREDITS_API_KEY = "test";
  process.env.AICREDITS_MODEL = "test/model";
  stub(t);
  const { database, service } = await import("../server/account-http");
  const { POST } = await import("../app/api/genie/route");
  const { checkout } = await import("../server/checkout");
  const db = database();
  const api = await service();
  t.after(() => db.client.close());

  async function open() {
    const source = "turns-" + randomUUID();
    const { cookie } = await api.browser(
      {
        action: "signup",
        email: randomUUID() + "@example.org",
        password: randomUUID(),
        profile: {
          city: "Bengaluru",
          diet: "nonveg",
          budget: 500,
          addressLine: "Test road",
          allergens: [],
        },
      },
      undefined,
      source,
    );
    const { userId: owner } = await api.sessionOwner(cookie!);
    let shown: Reply = {};
    async function request(body: object, account?: string) {
      return POST(
        new NextRequest("https://test.local/api/genie", {
          method: "POST",
          headers: {
            origin: "https://test.local",
            "content-type": "application/json",
            cookie: "__Host-twiggy=" + cookie,
            ...(account && { "x-twiggy-account": account }),
          },
          body: JSON.stringify(body),
        }),
      );
    }
    async function events(body: object, account?: string): Promise<Reply[]> {
      const response = await request(body, account);
      assert.equal(response.status, 200);
      return (await response.text())
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line));
    }
    async function post(body: object) {
      const lines = await events(body);
      shown = {
        confirmation: lines.find((e) => e.confirmation)?.confirmation,
        suggestion: lines.find((e) => e.suggestion)?.suggestion,
        dishId: lines.find((e) => e.dishId)?.dishId,
        error: lines.find((e) => e.error)?.error,
        text: lines
          .map((e) => e.text)
          .filter(Boolean)
          .join("\n"),
      };
      return shown;
    }
    return {
      owner,
      events,
      browser: (data: object, account?: string) => api.browser(data, cookie, source, account),
      post,
      say: (text: string) => post({ text, confirmation: shown.confirmation, suggestion: shown.suggestion }),
      policy: async () => (await api.sessionOwner(cookie!)).policy,
      lines: async () => (await db.collection("carts").findOne({ _id: owner }))?.lines ?? [],
      orders: () => db.collection("orders").countDocuments({ owner }),
      put: (dishId: string, quantity: number, revision = 0) =>
        post({ edit: { operation: "set", dishId, quantity, revision } }),
      close: async () => {
        for (const n of ["orders", "previews"]) await db.collection(n).deleteMany({ owner });
        for (const n of ["accounts", "carts", "genie"]) await db.collection(n).deleteOne({ _id: owner });
      },
    };
  }
  type Chat = Awaited<ReturnType<typeof open>>;
  const cases: [string, (chat: Chat) => Promise<void>][] = [
    [
      "allergies found by the model join those found in the text",
      async (chat) => {
        const reply = await chat.say("I'm allergic to milk and cashews");
        assert.match(reply.text!, /can’t check dishes for kiwi.*paused/i);
        const policy = await chat.policy();
        assert.deepEqual(policy.excluded, ["dairy", "tree_nut"]);
        assert.deepEqual(policy.unsupported, ["kiwi"]);
        const { version } = (await chat.browser({ action: "read" })).body as { version: number };
        await chat.browser({ action: "reset", version });
        assert.deepEqual((await chat.policy()).unsupported, []);
        await chat.say("I'm allergic to milk and nuts");
        assert.deepEqual((await chat.policy()).excluded, ["dairy", "peanut", "tree_nut"]);
      },
    ],
    [
      "several diets apply the strictest",
      async (chat) => {
        await chat.say("I am vegetarian and jain");
        assert((await chat.policy()).diets.includes("jain"));
      },
    ],
    [
      "a dish name or Ask Genie leaves the diet alone",
      async (chat) => {
        assert.match((await chat.say("Veg Hakka Noodles")).text!, /Veg Hakka Noodles/);
        const asked = await chat.post({ dish: "D0451" });
        assert.equal(asked.dishId, "D0451");
        await chat.say("yes");
        assert.deepEqual(await chat.lines(), [{ dishId: "D0451", quantity: 1 }]);
        assert.deepEqual((await chat.policy()).diets, ["nonveg"]);
      },
    ],
    [
      "limits read commas and hours, and a new one replaces the old one",
      async (chat) => {
        await chat.say("biryani under ₹1,500");
        assert.deepEqual((await chat.policy()).limits, { price: { value: 1500, inclusive: false } });
        await chat.say("biryani within 1 hour");
        assert.deepEqual((await chat.policy()).limits, {
          price: { value: 1500, inclusive: false },
          minutes: { value: 60, inclusive: true },
        });
      },
    ],
    [
      "a bare number answers the limit question and applies the pending change",
      async (chat) => {
        await chat.put("D2114", 1);
        await chat.browser({
          action: "limits",
          version: 0,
          limits: { price: { value: 300, inclusive: false } },
        });
        assert.match((await chat.say("make it two")).text!, /₹544 exceeds your ₹300.*new limit/);
        assert.match((await chat.say("400")).text!, /needs ₹544/);
        assert.deepEqual(await chat.lines(), [{ dishId: "D2114", quantity: 1 }]);
        assert.match((await chat.say("600")).text!, /₹600/);
        assert.deepEqual(await chat.lines(), [{ dishId: "D2114", quantity: 2 }]);
        assert.equal((await chat.policy()).limits.price?.value, 600);
      },
    ],
    ...["yes, place the order", "confirm", "haan kar do"].map(
      (text): [string, (chat: Chat) => Promise<void>] => [
        "“" + text + "” places exactly one order",
        async (chat) => {
          await chat.put("D2114", 1);
          assert((await chat.say("preview")).confirmation);
          const seen = await chat.say(text);
          assert.match(seen.text!, /^Order placed/);
          await chat.say(text);
          assert.equal(await chat.orders(), 1);
          assert.match((await chat.say("where's my order?")).text!, /PLACED|ACCEPTED/);
        },
      ],
    ),
    [
      "above ₹2,000 one approval is not enough",
      async (chat) => {
        await chat.put("D2114", 8);
        await chat.say("preview");
        assert((await chat.say("yes, place the order")).confirmation);
        assert.equal(await chat.orders(), 0);
        assert.match((await chat.say("confirm")).text!, /^Order placed/);
        assert.equal(await chat.orders(), 1);
      },
    ],
    [
      "questions, conditions, refusals and changed or expired previews place nothing",
      async (chat) => {
        await chat.put("D2114", 1);
        for (const text of ["yes?", "yes but wait", "no"]) {
          assert((await chat.say("preview")).confirmation);
          await chat.say(text);
          // A cancelled preview cannot be revived by a later approval.
          await chat.say("yes");
          assert.equal(await chat.orders(), 0, text);
        }
        const { confirmation } = await chat.say("preview");
        await chat.put("D2114", 2, 1);
        assert.match((await chat.post({ text: "yes", confirmation })).error!, /preview/i);
        assert.equal(await chat.orders(), 0);
        const late = (await chat.say("preview")).confirmation!;
        const expires = new Date(Date.now() - 1000);
        await db.collection<{ _id: string }>("previews").updateOne({ _id: late }, { $set: { expires } });
        await db
          .collection("genie")
          .updateOne({ _id: chat.owner }, { $set: { "pending.expires": expires.toISOString() } });
        await chat.say("yes, place the order");
        assert.equal(await chat.orders(), 0);
      },
    ],
    [
      "removing one keeps the rest, and doubling works",
      async (chat) => {
        await chat.put("D2114", 2);
        await chat.say("remove one Mysore Masala Dosa");
        assert.deepEqual(await chat.lines(), [{ dishId: "D2114", quantity: 1 }]);
        await chat.say("double it");
        assert.deepEqual(await chat.lines(), [{ dishId: "D2114", quantity: 2 }]);
      },
    ],
    [
      "yes applies the change Genie asked about, unless the cart changed",
      async (chat) => {
        await chat.put("D2114", 1);
        const ask = "can you add Masala Dosa (Large)?";
        assert.match((await chat.say(ask)).text!, /Should I update your cart/);
        assert.equal((await chat.lines()).length, 1);
        await chat.put("D2114", 2, 1);
        assert.match((await chat.say("yes")).text!, /cart changed/);
        assert.equal((await chat.lines()).length, 1);
        await chat.say(ask);
        await chat.say("yes");
        assert.deepEqual(await chat.lines(), [
          { dishId: "D2114", quantity: 2 },
          { dishId: "D2118", quantity: 1 },
        ]);
        await chat.say("yes");
        assert.equal((await chat.lines())[1].quantity, 1);
      },
    ],
    [
      "a page showing another account can't read, change or approve anything",
      async (chat) => {
        await chat.put("D2114", 1);
        const { confirmation } = await chat.say("preview");
        const other = "0".repeat(24);
        const edit = { operation: "set", dishId: "D2114", quantity: 3, revision: 1 };
        for (const body of [{ cart: true }, { edit }, { text: "yes", confirmation }]) {
          const [reply, ...rest] = await chat.events(body, other);
          assert.equal(reply.reason, "account_changed");
          assert.deepEqual(rest, []);
        }
        const profile = { city: "Pune", diet: "veg", budget: 1, addressLine: "Wrong", allergens: [] };
        for (const data of [{ action: "profile", version: 0, profile }, { action: "logout" }])
          await assert.rejects(chat.browser(data, other), { reason: "account_changed" });
        assert.equal(await chat.orders(), 0);
        assert.deepEqual(await chat.lines(), [{ dishId: "D2114", quantity: 1 }]);
        const own = chat.owner.toHexString();
        assert.equal(((await chat.browser({ action: "read" }, own)).body as { id: string }).id, own);
        await chat.events({ text: "yes", confirmation }, own);
        assert.equal(await chat.orders(), 1);
      },
    ],
    [
      "an ended session is reported, not treated as a lost connection",
      async (chat) => {
        await chat.browser({ action: "logout" });
        assert.equal((await chat.events({ cart: true }))[0].reason, "unauthorized");
      },
    ],
    [
      "only a current, unapproved preview from another client waits for approval",
      async (chat) => {
        const waiting = async () =>
          (await chat.events({ cart: true })).find((e) => e.waiting !== undefined)?.waiting;
        await chat.put("D2114", 1);
        await chat.say("preview");
        assert.equal(await waiting(), null);
        const commerce = checkout(db);
        const { confirmationId } = await commerce.previewOrder(chat.owner, 1);
        assert.equal(await waiting(), confirmationId);
        await chat.browser({
          action: "decide",
          confirmationId,
          stage: "first",
          accept: true,
          acceptBudget: true,
        });
        assert.equal(await waiting(), null);
        await commerce.previewOrder(chat.owner, 1);
        assert.ok(await waiting());
        await chat.put("D2114", 2, 1);
        assert.equal(await waiting(), null);
      },
    ],
    [
      "no onion does not exclude egg",
      async (chat) => {
        await chat.say("no onion, egg biryani please");
        assert.deepEqual((await chat.policy()).excluded, []);
      },
    ],
    [
      "only model calls use the daily allowance, which resets",
      async (chat) => {
        const store = db.collection("genie");
        const day = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
        await chat.say("Veg Hakka Noodles");
        await store.updateOne({ _id: chat.owner }, { $set: { day, turns: 60 } });
        assert.match((await chat.say("biryani under ₹1,500")).text!, /today’s Genie limit/);
        assert.match((await chat.say("Veg Hakka Noodles")).text!, /Veg Hakka/);
        await store.updateOne({ _id: chat.owner }, { $set: { day: "2026-01-01" } });
        await chat.say("biryani under ₹1,500");
        assert.equal((await store.findOne({ _id: chat.owner }))?.turns, 1);
      },
    ],
  ];
  // Each case owns its account, so they can run side by side without sharing state.
  await Promise.all(
    cases.map(([name, run]) =>
      t.test(name, async () => {
        const chat = await open();
        try {
          await run(chat);
        } finally {
          await chat.close();
        }
      }),
    ),
  );
});
