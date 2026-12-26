import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { type TestContext } from "node:test";
import { loadEnvConfig } from "@next/env";
import { NextRequest } from "next/server";
import { separateLedger } from "./ledger";

// A chat turn that is cut off must free the chat at once and never repeat a change when the user tries again.
type Line = { text?: string; error?: string; confirmation?: string; suggestion?: string; activity?: { name: string; state: string } };

test("V16 interrupted turns", { skip: process.env.VERIFY_ATLAS !== "1" }, async (t: TestContext) => {
  loadEnvConfig(process.cwd());
  [process.env.MONGODB_DB, process.env.MONGODB_TEST_DB] = [process.env.MONGODB_TEST_DB, process.env.MONGODB_DB];
  Object.assign(process.env, { GROQ_API_KEY: "test-groq-key", GROQ_MODEL: "openai/gpt-oss-20b", AICREDITS_API_KEY: "test",
    AICREDITS_MODEL: "test/model", PRIMARY_LLM_PROVIDER: "groq", ENABLE_MEMORY: "true" });
  // The model never answers. `reached` runs as soon as it is asked, and only the turn's own signal ends the wait.
  let reached = () => {};
  const real = globalThis.fetch;
  t.mock.method(globalThis, "fetch", (url: string | URL | Request, init?: RequestInit) => {
    if (!/groq\.com|aicredits/.test(String(url instanceof Request ? url.url : url))) return real(url, init);
    return new Promise<Response>((_, reject) => {
      const signal = init!.signal!;
      const stop = () => reject(signal.reason);
      if (signal.aborted) return stop();
      signal.addEventListener("abort", stop);
      reached();
    });
  });
  // Stands in for the route's 30-second limit, so the test decides when it ends.
  let limit = new AbortController();
  const timeout = AbortSignal.timeout.bind(AbortSignal);
  t.mock.method(AbortSignal, "timeout", (ms: number) => ms === 30000 ? limit.signal : timeout(ms));

  const { database, service } = await import("../server/account-http");
  const { POST } = await import("../app/api/genie/route");
  const db = database();
  const api = await service();
  const dropLedger = separateLedger(t, db);
  t.after(async () => {
    await dropLedger();
    await db.client.close();
  });

  async function open() {
    const { cookie } = await api.browser({ action: "signup", email: randomUUID() + "@example.org", password: randomUUID(),
      profile: { city: "Bengaluru", diet: "nonveg", budget: 500, addressLine: "Test road", allergens: [] } }, undefined, "cut-" + randomUUID());
    const { userId: owner } = await api.sessionOwner(cookie!);
    // `watch` sees each line as it arrives and may cut the connection.
    async function post(body: object, watch: (line: Line, cut: () => void) => void = () => {}) {
      const browser = new AbortController();
      const cut = () => browser.abort();
      reached = () => watch({ text: "model" }, cut);
      const response = await POST(new NextRequest("https://test.local/api/genie", {
        method: "POST", signal: browser.signal, body: JSON.stringify(body),
        headers: { origin: "https://test.local", "content-type": "application/json", cookie: "__Host-twiggy=" + cookie },
      }));
      const lines: Line[] = [];
      const decoder = new TextDecoder();
      let rest = "";
      for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
        const parts = (rest + decoder.decode(chunk, { stream: true })).split("\n");
        rest = parts.pop()!;
        for (const part of parts) {
          lines.push(JSON.parse(part));
          watch(lines.at(-1)!, cut);
        }
      }
      const pick = <K extends keyof Line>(name: K) => lines.findLast((line) => line[name])?.[name];
      return { text: lines.map((line) => line.text).filter(Boolean).join("\n"), error: pick("error"), confirmation: pick("confirmation"), suggestion: pick("suggestion") };
    }
    return {
      post, owner,
      chat: () => db.collection("genie").findOne({ _id: owner }),
      cart: () => db.collection("carts").findOne({ _id: owner }),
      orders: () => db.collection("orders").countDocuments({ owner }),
      close: async () => {
        for (const name of ["orders", "previews", "genieTurns"]) await db.collection(name).deleteMany({ owner });
        for (const name of ["accounts", "carts", "genie"]) await db.collection(name).deleteOne({ _id: owner });
      },
    };
  }
  type Chat = Awaited<ReturnType<typeof open>>;
  const free = async (chat: Chat) => {
    const row = await chat.chat();
    assert.ok(row && !("lock" in row) && !("until" in row), "the chat is still locked");
  };
  const during = (tool: string, state: string) => (line: Line, cut: () => void) => {
    if (line.activity?.name === tool && line.activity.state === state) cut();
  };
  const cases: [string, (chat: Chat) => Promise<void>][] = [
    ["closing the page while the model is thinking frees the chat", async (chat) => {
      let asked = false;
      await chat.post({ text: "I fancy whatever the moon would eat" }, (line, cut) => {
        if (line.text === "model") { asked = true; cut(); }
      });
      assert.ok(asked);
      await free(chat);
      assert.equal(await chat.cart(), null);
      assert.match((await chat.post({ dish: "D2118" })).text, /Masala Dosa/);
    }],
    ["the time limit says so, frees the chat and changes nothing", async (chat) => {
      const reply = await chat.post({ text: "I fancy whatever the moon would eat" }, (line) => {
        if (line.text === "model") limit.abort(new DOMException("Time limit", "TimeoutError"));
      });
      limit = new AbortController();
      assert.match(reply.error!, /Genie is unavailable/);
      await free(chat);
      assert.equal(await chat.cart(), null);
      assert.match((await chat.post({ dish: "D2118" })).text, /Masala Dosa/);
    }],
    // Cut just before a change, it may or may not happen. Cut just after, it has happened but no reply arrives.
    ...["Running", "Completed"].flatMap((state): [string, (chat: Chat) => Promise<void>][] => [
      ["a dish cut off at " + state + " is never added twice", async (chat) => {
        const { suggestion } = await chat.post({ dish: "D2118" });
        const yes = { text: "yes", suggestion };
        await chat.post(yes, during("add_to_cart", state));
        await free(chat);
        const added = (await chat.cart())?.revision ?? 0;
        if (state === "Completed") assert.equal(added, 1);
        // A retry asks again or finds the dish there. It never adds a second portion.
        const retry = await chat.post(yes);
        if (!added) await chat.post({ text: "yes", suggestion: retry.suggestion });
        const cart = await chat.cart();
        assert.deepEqual([cart!.lines, cart!.revision], [[{ dishId: "D2118", quantity: 1 }], 1]);
      }],
      ["an order cut off at " + state + " is never placed twice", async (chat) => {
        const { suggestion } = await chat.post({ dish: "D2118" });
        await chat.post({ text: "yes", suggestion });
        const { confirmation } = await chat.post({ text: "checkout" });
        assert.ok(confirmation);
        const yes = { text: "yes", confirmation };
        await chat.post(yes, during("place_order", state));
        await free(chat);
        const placed = await chat.orders();
        if (state === "Completed") assert.equal(placed, 1);
        // The same approval again does nothing. An order that wasn't placed needs a new preview.
        await chat.post(yes);
        assert.equal(await chat.orders(), placed);
        if (!placed) await chat.post({ text: "yes", confirmation: (await chat.post({ text: "checkout" })).confirmation });
        assert.equal(await chat.orders(), 1);
        assert.deepEqual((await chat.cart())!.lines, []);
      }],
    ]),
    ["the same approval sent twice at once orders once", async (chat) => {
      const { suggestion } = await chat.post({ dish: "D2118" });
      await chat.post({ text: "yes", suggestion });
      const { confirmation } = await chat.post({ text: "checkout" });
      const both = await Promise.all([1, 2].map(() => chat.post({ text: "yes", confirmation })));
      assert.equal(both.filter((r) => /^Order placed/.test(r.text)).length, 1, JSON.stringify(both));
      assert.equal(await chat.orders(), 1);
    }],
    ["a chat left locked by a stopped server opens again when the lock runs out", async (chat) => {
      await chat.post({ dish: "D2118" });
      const lock = (until: number) => db.collection("genie").updateOne({ _id: chat.owner }, { $set: { lock: "gone", until: new Date(until) } });
      await lock(Date.now() + 60000);
      assert.equal((await chat.post({ dish: "D2118" })).text, "Please wait for your previous request.");
      await lock(Date.now() - 1);
      assert.match((await chat.post({ dish: "D2118" })).text, /Masala Dosa/);
      await free(chat);
    }],
  ];
  for (const [name, run] of cases) await t.test(name, async () => {
    const chat = await open();
    try {
      await run(chat);
    } finally {
      await chat.close();
    }
  });
});
