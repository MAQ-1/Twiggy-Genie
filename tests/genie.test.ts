import { test } from "node:test";
import assert from "node:assert/strict";
import type { Db } from "mongodb";
import { acceptsPreview, followUp } from "../server/genie";
import { affirmative, explicitRules } from "../server/statements";
import { classify } from "../server/intent";

test("only unqualified consent and explicit edits", () => {
  for (const text of ["", "yes?", "yes but wait", "no", "haan, 600 tak theek hai", "yes yes"])
    assert.equal(affirmative.test(text), false);
  assert.ok(affirmative.test("Yes"));
  assert.deepEqual(followUp("Add it, and make it two"), { action: "set", quantity: 2 });
  assert.equal(followUp("make it two?"), undefined);
  assert.equal(followUp("remove the last one")?.action, "remove");
  assert.deepEqual(explicitRules("veg, no peanuts under 300 in 30 minutes"), {
    diet: "veg",
    allergens: ["peanuts"],
    price: { value: 300, inclusive: false },
    minutes: { value: 30, inclusive: true },
  });
});

test("provider outage, exhausted funds and repeated calls fail closed", async (t) => {
  process.env.AICREDITS_API_KEY = "test";
  process.env.AICREDITS_MODEL = "test/model";
  let credit = false,
    paid = 0;
  const db = {
    collection: () => ({ updateOne: async () => ({ modifiedCount: Number(credit) }) }),
  } as unknown as Db;
  const run = () => classify(db, "show desserts", AbortSignal.timeout(1000));
  t.mock.method(globalThis, "fetch", async (url: string) => {
    if (url.endsWith("models"))
      return Response.json({
        data: [
          {
            id: "test/model",
            is_active: true,
            endpoints: ["/v1/chat/completions"],
            input_cost_per_token_inr: 0.00001,
            output_cost_per_token_inr: 0.00005,
          },
        ],
      });
    paid++;
    if (paid === 1) return new Response(null, { status: 503 });
    const event = { choices: [{ delta: { tool_calls: [{ index: 0 }, { index: 1 }] } }] };
    return new Response("data: " + JSON.stringify(event) + "\n\n");
  });
  await assert.rejects(run, /Credit limit/);
  assert.equal(paid, 0);
  credit = true;
  await assert.rejects(run, /503/);
  await assert.rejects(run, /Repeated call/);
  assert.equal(paid, 2);
});

test("silence, questions, wrong stages and expired previews never authorize placement", () => {
  const preview = { confirmationId: "stage-2", expires: new Date(Date.now() + 60000).toISOString() };
  for (const text of ["", "How long?", "no", "yes?"])
    assert.equal(acceptsPreview(text, "stage-2", preview), false);
  assert.equal(acceptsPreview("yes", "stage-1", preview), false);
  assert.equal(acceptsPreview("yes", "stage-2", preview), true);
  assert.equal(acceptsPreview("yes", "stage-2", { ...preview, expires: new Date(0).toISOString() }), false);
});

test("the longest message fits the model request, even in Hindi script or with context", async (t) => {
  process.env.AICREDITS_API_KEY = "test";
  process.env.AICREDITS_MODEL = "test/model";
  const db = { collection: () => ({ updateOne: async () => ({ modifiedCount: 1 }) }) } as unknown as Db;
  const model = { id: "test/model", is_active: true, endpoints: ["/v1/chat/completions"], input_cost_per_token_inr: 1e-9, output_cost_per_token_inr: 1e-9 };
  t.mock.method(globalThis, "fetch", async (url: string) =>
    url.endsWith("models") ? Response.json({ data: [model] }) : new Response(null, { status: 503 }),
  );
  // 503 means the request was built and sent. The chat route accepts at most 400 characters.
  for (const [message, context] of [["क".repeat(400), ""], ["a".repeat(400), "c".repeat(600)]])
    await assert.rejects(classify(db, message, AbortSignal.timeout(1000), undefined, context), /503/);
});
