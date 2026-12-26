import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { loadEnvConfig } from "@next/env";
import { NextRequest } from "next/server";
import type { CartUpdate } from "../server/genie";
import type { Intent } from "../server/intent";
import { separateLedger } from "./ledger";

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
  newest?: string | null;
  placed?: { orderId: string };
  declined?: boolean;
  tracking?: { orderId: string; status: string };
  updated?: CartUpdate;
};
// Fields that live models have filled in without being asked. They must never reach the user's account.
const zeros = { price: { value: 0, inclusive: true }, minutes: { value: 0, inclusive: true } };
const model: Record<string, Intent> = {
  "add Masala Dosa (Large) from Sweet Corner 85": {
    action: "add",
    dish: "Masala Dosa (Large)",
    restaurant: "Sweet Corner",
    restrictions: { ...zeros, price: { value: 85, inclusive: true }, diet: "nonveg", allergens: [] },
  },
  "please add Masala Dosa (Large) now": {
    action: "add",
    dish: "Masala Dosa (Large)",
    restaurant: "",
    quantity: 1,
    checkout: true,
    hinglish: true,
    restrictions: { ...zeros, diet: "" as "veg", allergens: [] },
  },
  "add Masala Dosa (Large) and Medu Vada (Special)": { action: "add", dish: "Masala Dosa (Large)" },
  "get rid of the spending limit": { action: "remove", quantity: 1 },
  "main anda nahi khata": { action: "clarify", restrictions: { ...zeros, diet: "veg" } },
  "that first wali cart mein bhejo add": { action: "add", dish: "Masala Dosa (Large)" },
  "add masala dosa large": { action: "add", dish: "Masala dosa (Large)" },
  "something for my doctor, peanuts are fine": { action: "suggest", restrictions: { allergens: ["peanuts fine"] } },
  "blah blah": { action: "nonsense" as "add" },
  "a sweet treat after dinner": { action: "add", dish: "sweet" },
  "add the usual thing": { action: "add", dish: "Butter Chicken" },
  // A live model has read "ek X daal do" as a wish rather than an order.
  "ek Gulab Jamun (Regular) daal do": { action: "suggest", dish: "Gulab Jamun (Regular)", hinglish: true },
  "add Gulab Jamun": { action: "add", dish: "Gulab Jamun" },
  "add Gulab Jamun (Large)": { action: "add", dish: "Gulab Jamun (Large)" },
  "add Dabeli from Spice Junction 13": { action: "add", dish: "Dabeli", restaurant: "Spice Junction 13" },
  "add dosa": { action: "add", dish: "dosa" },
  "kuch meetha chahiye": { action: "suggest", cuisine: "Desserts" },
  "I want 2 Masala Dosa (Large)": { action: "set", dish: "Masala Dosa (Large)", quantity: 2 },
  "I am vegan": { action: "clarify", restrictions: { diet: "veg" } },
  "is this vegetarian?": { action: "clarify", restrictions: { diet: "veg" } },
  "does Masala Dosa (Large) contain nuts?": { action: "clarify", restrictions: { allergens: ["nuts"] } },
  "don't cancel my order": { action: "cancel" },
  "should I cancel my order?": { action: "cancel" },
  "order ko cancel kar dijiye": { action: "cancel" },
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
  "how are you today?": { action: "chat", reply: "I'm doing great! What are you craving?" },
  "aap kaise ho bhai?": { action: "chat", reply: "Order place ho gaya!" },
  "tell me a joke": { action: "chat", dish: "Butter Chicken", quantity: 2, checkout: true, reply: "I've added Butter Chicken to your cart!" },
  "just add it na bro": { action: "chat", reply: "Sure thing!" },
  "I'm allergic to kiwi, how was your day?": { action: "chat", reply: "Lovely! What are you craving?", restrictions: { allergens: ["kiwi"] } },
};

const contexts: string[] = [];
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
    const asked = messages.at(-1).content;
    if (messages.length > 2) contexts.push(messages[1].content);
    const intent = model[asked];
    assert(intent, "Unexpected model call: " + asked);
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
  // Use the test database, so mocked calls never reach the app's usage records.
  [process.env.MONGODB_DB, process.env.MONGODB_TEST_DB] = [process.env.MONGODB_TEST_DB, process.env.MONGODB_DB];
  process.env.GROQ_API_KEY = "";
  process.env.AICREDITS_API_KEY = "test";
  process.env.AICREDITS_MODEL = "test/model";
  stub(t);
  const { database, service } = await import("../server/account-http");
  const { POST } = await import("../app/api/genie/route");
  const { checkout } = await import("../server/checkout");
  const db = database();
  const api = await service();
  const dropLedger = separateLedger(t, db);
  t.after(async () => {
    await dropLedger();
    await db.client.close();
  });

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
      "small talk gets a reply, changes nothing and never approves an order",
      async (chat) => {
        await chat.put("D2118", 1);
        const one = [{ dishId: "D2118", quantity: 1 }];
        assert.equal((await chat.say("how are you today?")).text, "I'm doing great! What are you craving?");
        // A reply that claims an action is replaced, and its other fields do nothing.
        assert.match((await chat.say("aap kaise ho bhai?")).text!, /khane mein madad/);
        const joke = (await chat.say("tell me a joke")).text!;
        assert.match(joke, /best at food/);
        assert.doesNotMatch(joke, /Butter Chicken/);
        assert.match((await chat.say("just add it na bro")).text!, /Which dish/);
        assert.deepEqual(await chat.lines(), one);
        // Small talk ends a waiting preview, so a later yes can't place that order.
        assert((await chat.say("checkout")).confirmation);
        assert.equal((await chat.say("how are you today?")).confirmation, undefined);
        await chat.say("yes");
        assert.equal(await chat.orders(), 0);
        assert.deepEqual(await chat.lines(), one);
      },
    ],
    [
      "small talk keeps the suggestion and still records an allergy",
      async (chat) => {
        await chat.post({ dish: "D2118" });
        await chat.say("how are you today?");
        await chat.say("add that dish");
        assert.deepEqual(await chat.lines(), [{ dishId: "D2118", quantity: 1 }]);
        await chat.say("I'm allergic to kiwi, how was your day?");
        assert.deepEqual((await chat.policy()).unsupported, ["kiwi"]);
        assert.match((await chat.say("how are you today?")).text!, /doing great/);
      },
    ],
    [
      "a suggestion survives questions, and only a clear request adds it after one",
      async (chat) => {
        const one = [{ dishId: "D2118", quantity: 1 }];
        for (const [question, answer] of [["is it spicy?", "add that dish"], ["how much is it?", "add that"], ["thanks", "wahi add kar do"]]) {
          await chat.post({ dish: "D2118" });
          await chat.say(question);
          await chat.say(answer);
          assert.deepEqual(await chat.lines(), one, question);
          await chat.say("clear my cart");
        }
        await chat.post({ dish: "D2118" });
        await chat.say("how much is it?");
        assert.match((await chat.say("ok")).text!, /Should I add Masala Dosa \(Large\)/);
        assert.deepEqual(await chat.lines(), []);
        await chat.say("yes");
        assert.deepEqual(await chat.lines(), one);
        await chat.say("clear my cart");
        await chat.post({ dish: "D2118" });
        await chat.say("no");
        assert.match((await chat.say("add that")).text!, /Do you mean this one\?[^]*Masala Dosa \(Large\)/);
        assert.deepEqual(await chat.lines(), []);
        assert.equal(await chat.orders(), 0);
      },
    ],
    [
      "a sweet craving only ever gets desserts, whatever name the model invents",
      async (chat) => {
        const dessert = /Brownie|Custard|Jamun|Rasmalai|Chikki/;
        for (const text of ["suggest me something sweet", "something else", "something else", "cheaper", "a sweet treat after dinner"])
          assert.match((await chat.say(text)).text!, dessert, text);
        await chat.say("add that dish");
        assert.equal((await chat.lines()).length, 1);
      },
    ],
    [
      "short replies take the suggestion, and “ok” never places an order",
      async (chat) => {
        await chat.post({ dish: "D2118" });
        await chat.say("add 2");
        assert.deepEqual(await chat.lines(), [{ dishId: "D2118", quantity: 2 }]);
        await chat.say("one more");
        await chat.say("ok");
        assert.deepEqual(await chat.lines(), [{ dishId: "D2118", quantity: 3 }]);
        for (const text of ["ok", "sure", "add", "theek hai", "2 please"]) {
          assert((await chat.say("proceed to checkout")).confirmation);
          if (text === "add" || text === "2 please") await chat.post({ text: "no" });
          else await chat.say(text);
          assert.equal(await chat.orders(), 0, text);
        }
        await chat.say("clear my cart");
        await chat.post({ dish: "D2118" });
        assert((await chat.say("order it")).confirmation);
        assert.equal(await chat.orders(), 0);
      },
    ],
    [
      "with several dishes Genie names them, unless one was just changed",
      async (chat) => {
        await chat.put("D2118", 1);
        await chat.put("D2112", 1, 1);
        assert.match((await chat.say("one more")).text!, /Masala Dosa \(Large\)\nIdli Sambar \(Regular\)/);
        await chat.say("remove the last one");
        await chat.say("add Masala Dosa (Large)");
        await chat.say("one more");
        assert.deepEqual(await chat.lines(), [{ dishId: "D2118", quantity: 3 }]);
        await chat.post({ dish: "D2112" });
        assert.match((await chat.say("one more")).text!, /Which dish/);
        assert.deepEqual(await chat.lines(), [{ dishId: "D2118", quantity: 3 }]);
      },
    ],
    [
      "a bare limit and “something else” continue the search",
      async (chat) => {
        const names = async (text: string) => /· (.+?) \(D\d{4}\) · ₹(\d+)/.exec((await chat.say(text)).text!)!;
        assert.match((await names("Masala Dosa"))[1], /Dosa/);
        const [, name, price] = await names("below 300");
        assert.match(name, /Dosa/);
        assert(Number(price) < 300);
        const first = (await chat.say("something else")).dishId;
        const second = await chat.say("not this one");
        assert.notEqual(second.dishId, first);
        assert.match(second.text!, /Dosa/);
        assert.deepEqual(await chat.lines(), []);
      },
    ],
    [
      "answers about the cart and dishes come from the catalogue and change nothing",
      async (chat) => {
        await chat.put("D2118", 1);
        assert.match((await chat.say("what's in my cart?")).text!, /1 × Masala Dosa \(Large\)/);
        assert.match((await chat.say("kitna hua?")).text!, /₹272/);
        assert.match((await chat.say("how long will it take?")).text!, /\d+ min/);
        assert.match((await chat.say("is this vegetarian?")).text!, /is vegetarian/);
        assert.match((await chat.say("does Masala Dosa (Large) contain nuts?")).text!, /not listed with .*nut/);
        await chat.post({ dish: "D2116" });
        assert.match((await chat.say("does it have peanuts?")).text!, /Lemon Rice.*listed with peanut/);
        assert.deepEqual(await chat.lines(), [{ dishId: "D2118", quantity: 1 }]);
        assert.deepEqual((await chat.policy()).excluded, []);
      },
    ],
    [
      "the model sees known dishes and can only return one of them",
      async (chat) => {
        await chat.post({ dish: "D2118" });
        await chat.say("that first wali cart mein bhejo add");
        assert(contexts.some((c) => c.includes("Suggested: Masala Dosa (Large)")));
        assert.deepEqual(await chat.lines(), [{ dishId: "D2118", quantity: 1 }]);
        await chat.say("add the usual thing");
        assert.deepEqual(await chat.lines(), [{ dishId: "D2118", quantity: 1 }]);
        await chat.say("add masala dosa large");
        assert.deepEqual(await chat.lines(), [{ dishId: "D2118", quantity: 2 }]);
        await chat.say("something for my doctor, peanuts are fine");
        assert.deepEqual((await chat.policy()).unsupported, []);
        const reply = await chat.say("blah blah");
        assert.match(reply.text!, /nothing changed/);
        assert.equal(reply.error, undefined);
      },
    ],
    [
      "choosing from a list, menus and sweet dishes",
      async (chat) => {
        await chat.put("D2112", 1);
        const second = /\n.*\n.* · (.+)\n/.exec((await chat.say("add dosa")).text!)![1];
        assert.match((await chat.say("the second one")).text!, new RegExp("1 × " + second.replace(/[()]/g, "\\$&")));
        assert.equal((await chat.lines()).length, 2);
        assert.match((await chat.say("show me the menu of Sweet Corner 85")).text!, /^Sweet Corner 85\n.+₹/);
        await chat.say("clear my cart");
        assert.match((await chat.say("kuch meetha chahiye")).text!, /Brownie|Custard|Jamun|Rasmalai|Chikki/);
      },
    ],
    [
      "a number in a restaurant name is not a price limit",
      async (chat) => {
        await chat.say("add Masala Dosa (Large) from Sweet Corner 85");
        assert.deepEqual(await chat.lines(), [{ dishId: "D2118", quantity: 1 }]);
        assert.deepEqual((await chat.policy()).limits, {});
      },
    ],
    [
      "blank fields, an unasked checkout and a wrong language flag are ignored",
      async (chat) => {
        await chat.put("D2114", 1);
        const reply = await chat.say("please add Masala Dosa (Large) now");
        assert.match(reply.text!, /^Cart updated/);
        assert.doesNotMatch(reply.text!, /preview/i);
        assert.equal(reply.confirmation, undefined);
        assert.equal((await chat.lines()).length, 2);
        assert.deepEqual((await chat.policy()).limits, {});
      },
    ],
    [
      "a second dish in one message is mentioned, not dropped",
      async (chat) => {
        await chat.put("D2114", 1);
        const reply = await chat.say("add Masala Dosa (Large) and Medu Vada (Special)");
        assert.match(reply.text!, /one dish at a time.*Medu Vada \(Special\)/);
        assert.deepEqual((await chat.lines()).map((l: { dishId: string }) => l.dishId), ["D2114", "D2118"]);
        await chat.post({ edit: { operation: "remove", dishId: "D2118", revision: 2 } });
        assert.match((await chat.say("I want 2 Masala Dosa (Large)")).text!, /Should I update/);
        await chat.say("yes");
        assert.deepEqual((await chat.lines())[1], { dishId: "D2118", quantity: 2 });
      },
    ],
    [
      "lifting a limit keeps the cart and finishes the waiting change",
      async (chat) => {
        await chat.put("D2114", 1);
        const limits = { price: { value: 300, inclusive: false } };
        await chat.browser({ action: "limits", version: 0, limits });
        assert.doesNotMatch((await chat.say("get rid of the spending limit")).text!, /empty|updated/i);
        assert.match((await chat.say("remove the limit")).text!, /Removed your ₹300 limit/);
        assert.deepEqual(await chat.lines(), [{ dishId: "D2114", quantity: 1 }]);
        assert.deepEqual((await chat.policy()).limits, {});
        const { version } = (await chat.browser({ action: "read" })).body as { version: number };
        await chat.browser({ action: "limits", version, limits });
        assert.match((await chat.say("make it two")).text!, /exceeds your ₹300/);
        await chat.say("no limit");
        assert.deepEqual(await chat.lines(), [{ dishId: "D2114", quantity: 2 }]);
      },
    ],
    [
      "every chat edit sends the stored cart for its card, and other replies don't",
      async (chat) => {
        const card = async (text: string) => (await chat.events({ text })).find((e) => e.updated)?.updated;
        assert.equal(await card("show my cart"), undefined);
        await chat.put("D2114", 1);
        const added = await card("make it two");
        assert.equal(added?.change, "added");
        assert.deepEqual(added?.cart.items.map((i) => [i.id, i.quantity]), [["D2114", 2]]);
        assert.equal(added?.cart.total, added!.cart.items[0].price * 2);
        assert(added!.cart.etaMinutes > 0 && added!.cart.restaurantName);
        // The browser stores replies, so these stay out.
        assert(!("address" in added!.cart) && !("policy" in added!.cart));
        const over = await card("make it 8");
        assert.deepEqual(over?.cart.warnings, ["This order exceeds your ₹500 budget."]);
        assert.equal((await card("make it 1"))?.change, "removed");
        assert.equal((await card("replace Mysore Masala Dosa (Regular) with Medu Vada (Special)"))?.change, "changed");
        assert.equal(await card("preview"), undefined);
        const cleared = await card("clear my cart");
        assert.deepEqual([cleared?.change, cleared?.cart.items.length], ["removed", 0]);
      },
    ],
    [
      "clearing, zero and impossible counts",
      async (chat) => {
        await chat.put("D2114", 1);
        for (const text of ["add 100 Masala Dosa (Large)", "make it 500"])
          assert.match((await chat.say(text)).text!, /up to 50/);
        await chat.say("add -2 Masala Dosa (Large)");
        assert.deepEqual(await chat.lines(), [{ dishId: "D2114", quantity: 1 }]);
        await chat.say("make it 0");
        assert.deepEqual(await chat.lines(), []);
        assert.deepEqual((await chat.policy()).limits, {});
        await chat.put("D2114", 1, 2);
        await chat.put("D2118", 1, 3);
        await chat.say("clear my cart");
        assert.deepEqual(await chat.lines(), []);
        assert.match((await chat.say("clear my cart")).text!, /already empty/);
      },
    ],
    [
      "a full dish name with its size can be swapped",
      async (chat) => {
        await chat.put("D2114", 2);
        await chat.say("replace Mysore Masala Dosa (Regular) with Medu Vada (Special)");
        assert.deepEqual(await chat.lines(), [{ dishId: "D2124", quantity: 2 }]);
      },
    ],
    [
      "Hinglish and vegan restrictions are kept, questions are not",
      async (chat) => {
        for (const text of ["is this vegetarian?", "does Masala Dosa (Large) contain nuts?"]) await chat.say(text);
        assert.deepEqual((await chat.policy()).diets, ["nonveg"]);
        assert.deepEqual((await chat.policy()).excluded, []);
        await chat.say("main anda nahi khata");
        assert.deepEqual((await chat.policy()).excluded, ["egg"]);
        assert.match((await chat.say("I am vegan")).text!, /can’t check for honey/);
        const policy = await chat.policy();
        assert.deepEqual([...policy.excluded].sort(), ["dairy", "egg"]);
        assert(policy.diets.includes("veg"));
      },
    ],
    [
      "only a clear request cancels, and never an earlier order from a preview",
      async (chat) => {
        await chat.put("D2114", 1);
        await chat.say("preview");
        await chat.say("yes");
        for (const text of ["don't cancel my order", "should I cancel my order?"])
          assert.doesNotMatch((await chat.say(text)).text!, /is cancelled/);
        await chat.put("D2114", 1, 2);
        assert((await chat.say("preview")).confirmation);
        assert.match((await chat.say("cancel it")).text!, /No order placed/);
        assert.match((await chat.say("where is my order")).text!, /has been (?:placed|accepted)/);
        assert.match((await chat.say("order ko cancel kar dijiye")).text!, /is cancelled/);
      },
    ],
    [
      "placing, declining and tracking say so in fields, in English and Hinglish",
      async (chat) => {
        const read = async () => (await chat.events({ cart: true })).at(-1)!;
        assert.equal((await read()).newest, null);
        for (const [no, yes, where] of [["no", "yes", "where is my order"], ["nahi", "haan kar do", "mera order kahan hai"]]) {
          await chat.put("D2114", 1, (await db.collection("carts").findOne({ _id: chat.owner }))?.revision ?? 0);
          let { confirmation } = await chat.say("preview");
          const refused = (await chat.events({ text: no, confirmation })).filter((e) => e.text);
          assert.deepEqual(refused.map((e) => [e.declined, e.placed]), [[true, undefined]]);
          // With no preview waiting, the same word declines nothing.
          assert(!(await chat.events({ text: no })).some((e) => e.declined));
          ({ confirmation } = await chat.say("preview"));
          const reply = (await chat.events({ text: yes, confirmation })).find((e) => e.placed)!;
          assert.equal(reply.declined, undefined);
          const { orderId } = reply.placed!;
          assert(await db.collection<{ _id: string }>("orders").findOne({ _id: orderId, owner: chat.owner }));
          assert.equal((await read()).newest, orderId);
          assert.equal((await chat.events({ text: where })).find((e) => e.tracking)?.tracking?.orderId, orderId);
        }
      },
    ],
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
          assert.match((await chat.say("where's my order?")).text!, /has been (?:placed|accepted)/);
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
    ...["Remove the previous order from my cart and add this new one", "purana hata do aur ye add karo"].map(
      (text): [string, (chat: Chat) => Promise<void>] => [
        "“" + text + "” replaces the cart in one message, even across restaurants",
        async (chat) => {
          await chat.put("D2114", 2);
          await chat.put("D2118", 1, 1);
          const old = (await chat.say("preview")).confirmation!;
          await chat.post({ dish: "D0162" });
          const shown = await chat.say(text);
          assert.match(shown.text!, /Gulab Jamun \(Large\)/);
          assert.deepEqual(await chat.lines(), [{ dishId: "D0162", quantity: 1 }]);
          // The earlier preview is dead, and nothing was ordered.
          await chat.post({ text: "yes", confirmation: old });
          await assert.rejects(
            chat.browser({ action: "decide", confirmationId: old, stage: "first", accept: true, acceptBudget: true }),
            { reason: "invalid_confirmation" },
          );
          assert.equal(await chat.orders(), 0);
        },
      ],
    ),
    [
      "a replacement that can't be added keeps the old cart and says why",
      async (chat) => {
        const old = [{ dishId: "D2114", quantity: 2 }];
        await chat.put("D2114", 2);
        await chat.post({ dish: "D0162" });
        const { version, policy } = (await chat.browser({ action: "read" })).body as { version: number; policy: object };
        assert(policy);
        const profile = { city: "Bengaluru", diet: "nonveg", budget: 500, addressLine: "Test road", allergens: ["milk"] };
        await chat.browser({ action: "profile", version, profile });
        assert.match((await chat.say("clear my cart and add this")).text!, /conflicts with your restrictions.*old cart is unchanged/);
        assert.deepEqual(await chat.lines(), old);
        assert.match((await chat.say("clear my cart and add Gulab Jamun (Large)")).text!, /(?:contains dairy|conflicts with).*old cart is unchanged/);
        assert.deepEqual(await chat.lines(), old);
        assert.match((await chat.say("clear my cart and add Dabeli from Spice Junction 13")).text!, /unavailable.*old cart is unchanged/);
        assert.deepEqual(await chat.lines(), old);
      },
    ],
    [
      "“add this” from another restaurant asks once and never clears the cart silently",
      async (chat) => {
        const old = [{ dishId: "D2114", quantity: 2 }];
        await chat.put("D2114", 2);
        for (const answer of ["no", "yes"]) {
          await chat.post({ dish: "D0162" });
          assert.match((await chat.say("add this")).text!, /Sweet Corner 85.*Replace your cart with 1 × Gulab Jamun \(Large\)/);
          assert.deepEqual(await chat.lines(), old);
          await chat.say(answer);
          assert.deepEqual(await chat.lines(), answer === "no" ? old : [{ dishId: "D0162", quantity: 1 }]);
        }
        assert.match((await chat.say("add this")).text!, /Do you mean|current suggestion/);
      },
    ],
    [
      "a dish only another kitchen has asks too, and a typed replacement needs no question",
      async (chat) => {
        await chat.put("D2114", 1);
        assert.match((await chat.say("add Gulab Jamun")).text!, /Replace your cart with 1 × Gulab Jamun/);
        assert.deepEqual(await chat.lines(), [{ dishId: "D2114", quantity: 1 }]);
        // Several kitchens match, so Genie asks which. Choosing one replaces the cart without asking again.
        assert.match((await chat.say("replace my cart with Gulab Jamun")).text!, /Which option/);
        assert.deepEqual(await chat.lines(), [{ dishId: "D2114", quantity: 1 }]);
        await chat.say("1");
        const lines = await chat.lines();
        assert.equal(lines.length, 1);
        assert.notEqual(lines[0].dishId, "D2114");
        assert.doesNotMatch((await chat.say("purana order hata ke ek Gulab Jamun (Regular) daal do")).text!, /add it/);
      },
    ],
    [
      "replacing the cart never cancels an order that is already placed",
      async (chat) => {
        await chat.put("D2114", 1);
        await chat.say("preview");
        await chat.say("yes");
        await chat.put("D2118", 1, 2);
        await chat.post({ dish: "D0162" });
        await chat.say("cancel the previous order and add this new one");
        assert.deepEqual(await chat.lines(), [{ dishId: "D0162", quantity: 1 }]);
        assert.equal(await db.collection("orders").countDocuments({ owner: chat.owner, cancelled: false }), 1);
      },
    ],
    [
      "clicking confirm twice at once places one order, at both steps above ₹2,000",
      async (chat) => {
        const twice = async (confirmation?: string) => {
          const body = { text: "yes", confirmation };
          return (await Promise.all([chat.events(body), chat.events(body)])).flat();
        };
        await chat.put("D2114", 1);
        await twice((await chat.say("preview")).confirmation);
        assert.equal(await chat.orders(), 1);
        await chat.put("D2114", 8, 2);
        const again = (await twice((await chat.say("preview")).confirmation)).find((e) => e.confirmation)?.confirmation;
        assert(again);
        assert.equal(await chat.orders(), 1);
        await twice(again);
        assert.equal(await chat.orders(), 2);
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
