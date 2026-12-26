import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import type { Db } from "mongodb";
import { z } from "zod";
import { aiSettings } from "../server/config";
import { classify, complexity } from "../server/intent";
import { Busy, looseSchema, Unreadable, type Trace } from "../server/llm";

// Both providers are mocked. Nothing here reaches the network or a database.
type Row = { until?: Date; used?: number };
function memory() {
  const rows = new Map<string, Row>();
  const collection = () => ({
    findOne: async ({ _id }: { _id: string }) => rows.get(_id) ?? null,
    updateOne: async (
      filter: { _id: string; used?: { $lte?: number; $lt?: number } },
      change: { $setOnInsert?: Row; $inc?: { used: number }; $max?: Row; $unset?: object },
    ) => {
      const row = rows.get(filter._id) ?? { ...change.$setOnInsert };
      rows.set(filter._id, row);
      const { $lte = Infinity, $lt = Infinity } = filter.used ?? {};
      if ((row.used ?? 0) > $lte || (row.used ?? 0) >= $lt) return { modifiedCount: 0 };
      if (change.$inc) row.used = (row.used ?? 0) + change.$inc.used;
      if (change.$max) row.until = change.$max.until;
      if (change.$unset) delete row.until;
      return { modifiedCount: 1 };
    },
  });
  return { db: { collection } as unknown as Db, rows };
}
const priceList = {
  data: ["test/model", "meta/muse-ember-1.1"].map((id) => ({ id, is_active: true, endpoints: ["/v1/chat/completions"], input_cost_per_token_inr: 1e-9, output_cost_per_token_inr: 1e-9 })),
};
const usage = { prompt_tokens: 900, completion_tokens: 60, prompt_tokens_details: { cached_tokens: 512 }, completion_tokens_details: { reasoning_tokens: 20 } };
const say = (intent: object) => () => Response.json({ choices: [{ message: { content: JSON.stringify(intent) } }], usage });
const stream = (intent: object) => () =>
  new Response(
    "data: " +
      JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, function: { name: "interpret", arguments: JSON.stringify(intent) } }] } }], usage }) +
      "\n\ndata: [DONE]\n\n",
  );
const limited = (seconds: string) => () => new Response(null, { status: 429, headers: { "retry-after": seconds } });
const down = () => new Response(null, { status: 503 });

function setup(t: TestContext, answers: { groq?: (() => Response)[]; paid?: (() => Response)[] }, env: Record<string, string> = {}) {
  const names = ["GROQ_API_KEY", "AICREDITS_API_KEY", "AICREDITS_MODEL", "ENABLE_PAID_FALLBACK", "PRIMARY_LLM_PROVIDER", "MAX_LLM_CALLS_PER_TURN", "GROQ_MODEL"];
  const before = names.map((name) => [name, process.env[name]] as const);
  t.after(() => before.forEach(([name, value]) => (value === undefined ? delete process.env[name] : (process.env[name] = value))));
  for (const name of names) delete process.env[name];
  Object.assign(process.env, { GROQ_API_KEY: "test-groq-key", AICREDITS_API_KEY: "test", AICREDITS_MODEL: "test/model", PRIMARY_LLM_PROVIDER: "groq", ...env });
  const { db, rows } = memory();
  const sent: { to: string; body: Record<string, unknown> }[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init?: RequestInit) => {
    if (url.endsWith("/models")) return Response.json(priceList);
    const to = url.includes("groq") ? "groq" : "paid";
    sent.push({ to, body: JSON.parse(String(init?.body)) });
    const answer = answers[to as "groq" | "paid"]?.shift();
    assert(answer, "Unexpected call to " + to);
    return answer();
  });
  // One trace per message, as in a chat turn. The call limit applies to each.
  const trace: Trace = { calls: [] };
  const ask = (text = "with chicken") => {
    trace.calls = [];
    return classify(db, text, AbortSignal.timeout(20000), undefined, "", trace);
  };
  return { ask, sent, trace, rows };
}
const wanted = { action: "suggest", dish: "chicken biryani" };

test("an ordinary message makes one Groq call with supported parameters and no paid spending", async (t) => {
  const { ask, sent, trace, rows } = setup(t, { groq: [say({ ...wanted, to: null, restrictions: null, refs: null })] });
  assert.deepEqual(await ask(), wanted);
  assert.deepEqual(sent.map((s) => s.to), ["groq"]);
  const { body } = sent[0];
  assert.equal(body.reasoning_effort, "low");
  assert.equal("reasoning_format" in body || "tools" in body || "stream" in body, false);
  assert.equal((body.response_format as { json_schema: { schema: { required: string[] } } }).json_schema.schema.required.join(), "action");
  assert.deepEqual(trace.calls.map(({ ok, input, cached, reasoning, spent }) => ({ ok, input, cached, reasoning, spent })), [
    { ok: true, input: 900, cached: 512, reasoning: 20, spent: 0 },
  ]);
  assert.equal(rows.has("shared"), false);
});

test("a rate limit moves to the paid model once, then skips Groq while it is paused", async (t) => {
  const { ask, sent, trace, rows } = setup(t, { groq: [limited("60")], paid: [stream(wanted), stream(wanted)] });
  assert.deepEqual(await ask(), wanted);
  assert.equal(trace.reason, "groq rate limit");
  assert.equal(trace.calls.length, 2);
  assert.deepEqual(await ask(), wanted);
  assert.deepEqual(sent.map((s) => s.to), ["groq", "paid", "paid"]);
  assert.equal(rows.get("shared")?.used, 2 * 960);
});

test("paid fallbacks stop at the daily cap", async (t) => {
  const { ask, sent, rows } = setup(t, { groq: [limited("60")] });
  rows.set("fallback:" + new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }), { used: 100 });
  await assert.rejects(ask(), Busy);
  await assert.rejects(ask(), Busy);
  assert.deepEqual(sent.map((s) => s.to), ["groq"]);
});

test("output that breaks the contract is retried on the paid model, and never trusted", async (t) => {
  const bad = setup(t, { groq: [say({ action: "place_order" })], paid: [stream(wanted)] });
  assert.deepEqual(await bad.ask(), wanted);
  assert.equal(bad.trace.reason, "groq unreadable");
});
test("two unreadable answers fail without a third call", async (t) => {
  const { ask, sent } = setup(t, { groq: [() => new Response("{}", { status: 400 })], paid: [stream({ action: "suggest", extra: "x" })] });
  await assert.rejects(ask(), (error) => error instanceof Unreadable || error instanceof z.ZodError);
  assert.equal(sent.length, 2);
});

test("with paid fallback off, a short wait retries Groq and a long one gives up", async (t) => {
  const { ask, sent } = setup(t, { groq: [limited("0.05"), say(wanted), limited("600")] }, { ENABLE_PAID_FALLBACK: "false" });
  assert.deepEqual(await ask(), wanted);
  await assert.rejects(ask("something else entirely"), Busy);
  assert.deepEqual(sent.map((s) => s.to), ["groq", "groq", "groq"]);
});

test("the call limit covers fallbacks", async (t) => {
  const { ask, sent } = setup(t, { groq: [down] }, { MAX_LLM_CALLS_PER_TURN: "1" });
  await assert.rejects(ask(), Busy);
  assert.equal(sent.length, 1);
});

test("complex requests start on the paid model and fall back to Groq when it fails or funds run out", async (t) => {
  const text = "dinner for 6 people, veg, no nuts, under 1500";
  const failed = setup(t, { paid: [down], groq: [say(wanted)] });
  assert.deepEqual(await failed.ask(text), wanted);
  assert.deepEqual(failed.sent.map((s) => s.to), ["paid", "groq"]);
  assert.equal(failed.trace.reason, "paid Provider HTTP 503");
});
test("complex requests share the daily paid cap", async (t) => {
  const { ask, sent, rows } = setup(t, { groq: [say(wanted)] });
  rows.set("fallback:" + new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }), { used: 100 });
  assert.deepEqual(await ask("dinner for 6 people, veg, no nuts, under 1500"), wanted);
  assert.deepEqual(sent.map((s) => s.to), ["groq"]);
});
test("an exhausted allowance blocks paid calls but not Groq", async (t) => {
  const { ask, sent, rows } = setup(t, { groq: [say(wanted), down] });
  rows.set("shared", { used: 50_000_000 });
  assert.deepEqual(await ask("dinner for 6 people, veg, no nuts, under 1500"), wanted);
  assert.deepEqual(sent.map((s) => s.to), ["groq"]);
  await assert.rejects(ask(), Busy);
  assert.equal(rows.get("shared")?.used, 50_000_000);
});

const muse = { AICREDITS_MODEL: "meta/muse-ember-1.1", PRIMARY_LLM_PROVIDER: "" };
test("by default the main model answers alone, and Muse is told to reason as little as possible", async (t) => {
  const { ask, sent, trace } = setup(t, { paid: [stream(wanted)] }, muse);
  assert.deepEqual(await ask(), wanted);
  assert.deepEqual(sent.map((s) => s.to), ["paid"]);
  assert.equal(sent[0].body.reasoning_effort, "minimal");
  assert.equal(trace.reason, "primary");
});
test("other paid models keep their own reasoning setting", async (t) => {
  const { ask, sent } = setup(t, { paid: [stream(wanted)] }, { PRIMARY_LLM_PROVIDER: "paid" });
  await ask();
  assert.equal("reasoning_effort" in sent[0].body, false);
});
test("Groq answers when Muse runs out of tokens, fails or has no funds", async (t) => {
  // What Muse returned at its default effort: all reasoning and no tool call.
  const spentOnReasoning = () =>
    new Response("data: " + JSON.stringify({ choices: [{ delta: {}, finish_reason: "length" }], usage }) + "\n\ndata: [DONE]\n\n");
  const { ask, sent, trace, rows } = setup(t, { paid: [spentOnReasoning, down], groq: [say(wanted), say(wanted), say(wanted)] }, muse);
  assert.deepEqual(await ask(), wanted);
  assert.equal(trace.reason, "paid unreadable");
  assert.deepEqual(await ask(), wanted);
  rows.set("shared", { used: 50_000_000 });
  assert.deepEqual(await ask(), wanted);
  assert.deepEqual(sent.map((s) => s.to), ["paid", "groq", "paid", "groq", "groq"]);
});

test("only requests with many conditions are complex", () => {
  for (const text of ["dinner for 6 people, veg, no nuts, under 1500", "hum 5 log hain, jain khana chahiye 1200 tak"])
    assert(complexity(text), text);
  for (const text of ["biryani", "something spicy under ₹300 in 30 minutes, no peanuts, I'm vegetarian", "food for 4 people", "make it two"])
    assert.equal(complexity(text), undefined, text);
});

test("settings are validated by name and never expose a value", () => {
  const { problems, ...good } = aiSettings({ GROQ_MAX_TOKENS: "400", ENABLE_MEMORY: "false", GROQ_TEMPERATURE: "" });
  assert.deepEqual(problems, []);
  assert.equal(good.GROQ_MAX_TOKENS, 400);
  assert.equal(good.ENABLE_MEMORY, false);
  assert.equal(good.GROQ_MODEL, "openai/gpt-oss-20b");
  const bad = aiSettings({ GROQ_BASE_URL: "http://insecure.example", MAX_LLM_CALLS_PER_TURN: "99", GROQ_API_KEY: "has a space" });
  assert.deepEqual(bad.problems, ["GROQ_API_KEY", "GROQ_BASE_URL", "MAX_LLM_CALLS_PER_TURN"]);
  assert.equal(bad.GROQ_API_KEY, undefined);
  assert.equal(bad.MAX_LLM_CALLS_PER_TURN, 2);
});

test("the Groq schema lets optional fields be missing or null and drops unsupported limits", () => {
  const schema = looseSchema(z.toJSONSchema(z.strictObject({ a: z.string().max(5), b: z.strictObject({ c: z.int().positive() }).optional() })));
  const text = JSON.stringify(schema);
  assert.doesNotMatch(text, /maxLength|exclusiveMinimum|maximum|\$schema/);
  assert.deepEqual((schema as { required: string[] }).required, ["a"]);
  assert.match(text, /"b":\{"anyOf":\[\{.*\},\{"type":"null"\}\]\}/);
});
