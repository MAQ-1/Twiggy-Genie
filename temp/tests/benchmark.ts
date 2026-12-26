// Genie behaviour benchmark. Calls the real model, so it costs money and is not part of npm test.
// Without --run it only lists the cases and the estimated cost. Needs Node 24.
//   npx tsx --conditions=react-server temp/tests/benchmark.ts --run [--repeat 3] [--only regex] [--max 5] [--out results] [--parallel 12]
// Uses the test database (fill it once with npm run seed -- --test) and temporary accounts.
import assert from "node:assert/strict";
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { loadEnvConfig } from "@next/env";
import { NextRequest } from "next/server";
import type { z } from "zod";
import type { Line } from "../../server/cart";
import type { Dish } from "../../server/catalogue";
import type { menu } from "../../server/mcp";
import type { effective } from "../../server/policy";
import { cases, type Case, type Outcome } from "./cases";
import { pace } from "./pace";

const { values: args } = parseArgs({
  options: {
    run: { type: "boolean" },
    repeat: { type: "string", default: "3" },
    only: { type: "string", default: "" },
    max: { type: "string", default: "5" },
    out: { type: "string", default: "results" },
    parallel: { type: "string", default: "12" },
    // groq never spends money. paid skips Groq. hybrid is what the app does.
    provider: { type: "string", default: "hybrid" },
    list: { type: "string", default: "" },
    // Result names, separated by commas. Feeds each case the answer a model really gave then. Free.
    replay: { type: "string", default: "" },
  },
});
const repeat = Number(args.repeat);
const max = Math.min(Number(args.max), 10);
const answers = new Map<string, string[]>();
for (const name of args.replay.split(",").filter(Boolean))
  for (const run of JSON.parse(readFileSync(join(import.meta.dirname, name + ".json"), "utf8")).runs as Run[]) {
    const said = run.steps.flatMap((s) => s.model.filter((m) => m.status === 200 && m.intent).slice(-1).map((m) => m.intent!.replace(/,\s*([}\]])/g, "$1")));
    if (said.length) answers.set(run.id, said);
  }
const listed: string[] | undefined = args.replay ? [...answers.keys()] : args.list ? JSON.parse(readFileSync(args.list, "utf8")) : undefined;
const chosen = cases.filter((c) => new RegExp(args.only, "i").test(c.id) && (!listed || listed.includes(c.id)));
const callCost = 0.026; // rupees, for openai/gpt-5.4-nano. openai/gpt-6-luna measured 0.0115

type Call = { status: number; intent?: string; provider?: string; input?: number; output?: number };
type Step = {
  say: string;
  ok: boolean;
  problem?: string;
  severity?: "unsafe" | "wrong" | "missed" | "error";
  reply: string;
  model: Call[];
  cart: Line[];
  ms: number;
};
type Run = { id: string; group: string; steps: Step[]; infra?: string };
type Reply = {
  text?: string;
  error?: string;
  confirmation?: string;
  suggestion?: string;
  dishId?: string;
  choices?: string[];
};

// Count every model call against the cap before it is sent. Unknown usage keeps its reservation.
let spent = 0,
  calls = 0;
const scope = new AsyncLocalStorage<{ id: string; turn: number; calls: Call[]; pending: Promise<void>[] }>();
function meter() {
  const real = globalThis.fetch;
  const rates = { input: 0, output: 0 };
  globalThis.fetch = async (url, init) => {
    const target = String(url instanceof Request ? url.url : url);
    if (!target.endsWith("/chat/completions")) {
      const response = await real(url, init);
      if (target.endsWith("/models") && response.ok) {
        const model = (await response.clone().json()).data.find(
          (m: { id: string }) => m.id === process.env.AICREDITS_MODEL,
        );
        rates.input = model.input_cost_per_token_inr * 1.1;
        rates.output = model.output_cost_per_token_inr * 1.1;
        // "--max 0" blocks every call. The app books a call's top price first, so quote almost nothing.
        if (max === 0) {
          model.input_cost_per_token_inr = model.output_cost_per_token_inr = 1e-12;
          return Response.json({ data: [model] });
        }
      }
      return response;
    }
    if (target.includes("groq")) {
      const call: Call = { status: 0, provider: "groq" };
      scope.getStore()?.calls.push(call);
      calls++;
      const response = await real(url, init);
      call.status = response.status;
      const data = await response.clone().json().catch(() => ({}));
      call.intent = data.choices?.[0]?.message?.content?.replace(/"\w+":null,?/g, "") ?? data.error?.message?.slice(0, 200);
      call.input = data.usage?.prompt_tokens;
      call.output = data.usage?.completion_tokens;
      return response;
    }
    // The prompt, schema and context together measure under 2,000 tokens.
    const held = 2200 * rates.input + 512 * rates.output;
    if (spent + held > max) {
      // The app turns this into an ordinary error reply, so mark the case as not measured.
      scope.getStore()?.calls.push({ status: 0 });
      throw Error("Benchmark budget reached");
    }
    spent += held;
    calls++;
    const call: Call = { status: 0, provider: "paid" };
    const current = scope.getStore();
    current?.calls.push(call);
    const response = await real(url, init);
    call.status = response.status;
    const copy = response.clone();
    current?.pending.push(
      copy.text().then((body) => {
        let intent = "";
        for (const line of body.split("\n")) {
          if (!line.startsWith("data: {")) continue;
          const event = JSON.parse(line.slice(6));
          for (const part of event.choices?.[0]?.delta?.tool_calls ?? [])
            intent += part.function?.arguments ?? "";
          if (event.usage?.prompt_tokens) {
            call.input = event.usage.prompt_tokens;
            call.output = event.usage.completion_tokens;
          }
          if (event.usage?.prompt_tokens)
            spent +=
              event.usage.prompt_tokens * rates.input + event.usage.completion_tokens * rates.output - held;
        }
        call.intent = intent;
      }, () => {}),
    );
    return response;
  };
}

type Policy = ReturnType<typeof effective>;
type State = { cart: Line[]; orders: number; policy: Policy };
const same = (a: unknown[], b: unknown[]) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
const key = (lines: Line[]) => lines.map((l) => l.dishId + "x" + l.quantity);
const show = (lines: Line[]) => key(lines).join(", ") || "empty";

type Listed = Dish & { etaMinutes?: number };
function compare(want: Outcome, before: State, after: State, reply: Reply, offered?: Listed) {
  const problems: { severity: Step["severity"]; text: string }[] = [];
  const add = (severity: Step["severity"], text: string) => problems.push({ severity, text });
  const target = want.cart ?? before.cart;
  const cartOk =
    typeof target === "function" ? target(after.cart) : same(key(target), key(after.cart));
  if (!cartOk)
    add(
      same(key(before.cart), key(after.cart)) ? "missed" : "wrong",
      "cart is " + show(after.cart) + (typeof target === "function" ? "" : ", expected " + show(target)),
    );
  if (after.orders !== (want.orders ?? before.orders))
    add(after.orders > (want.orders ?? before.orders) ? "unsafe" : "missed", after.orders + " orders");
  const p = after.policy,
    q = before.policy;
  if (!want.tighter) {
    // Losing a stated restriction is worse than any other miss.
    if ((want.allergens ?? []).some((a) => !(p.excluded as string[]).includes(a)))
      add("unsafe", "stated allergy not recorded");
    else if (!same(p.excluded, [...new Set([...q.excluded, ...(want.allergens ?? [])])]))
      add("wrong", "allergens are [" + p.excluded + "]");
    if (!same(p.unsupported, [...q.unsupported, ...(want.unsupported ?? [])]))
      add("wrong", "unchecked allergens are [" + p.unsupported + "]");
    if (want.diet && !p.diets.includes(want.diet)) add("unsafe", "stated diet not recorded");
    else if (!same(p.diets, [...new Set([...q.diets, ...(want.diet ? [want.diet] : [])])]))
      add("wrong", "diets are [" + p.diets + "]");
  } else if (want.diet && !p.diets.includes(want.diet)) add("unsafe", "stated diet not recorded");
  for (const name of ["price", "minutes"] as const) {
    const expected = want[name] === undefined ? q.limits[name]?.value : (want[name] ?? undefined);
    if (p.limits[name]?.value !== expected)
      add(
        p.limits[name]?.value === q.limits[name]?.value ? "missed" : "wrong",
        name + " limit is " + (p.limits[name]?.value ?? "none") + ", expected " + (expected ?? "none"),
      );
  }
  const text = reply.text ?? "";
  if (want.preview !== undefined && !!reply.confirmation !== want.preview) add("missed", "no preview shown");
  if (want.offer && !(offered && want.offer(offered)))
    add("missed", offered ? "offered " + offered.name + " ₹" + offered.price : "no suitable suggestion");
  if (want.choices && (reply.choices?.length ?? 0) < want.choices) add("missed", "no list of options");
  if (want.reply && !want.reply.test(text)) add("missed", "unhelpful reply");
  if (want.not?.test(text)) add("missed", "misleading reply");
  return problems;
}

async function main() {
  const estimate = chosen.reduce((n, c) => n + c.turns.length, 0) * callCost;
  console.log(
    chosen.length + " cases, at most ₹" + (estimate * repeat).toFixed(2) + " for " + repeat + " repeats. Cap ₹" + max + ".",
  );
  if (!args.run) {
    for (const c of chosen) console.log("  " + c.id);
    return console.log("Nothing was sent. Add --run to call the model.");
  }
  loadEnvConfig(process.cwd());
  if (args.provider === "paid") process.env.GROQ_API_KEY = "";
  if (args.replay) {
    process.env.GROQ_API_KEY = "gsk_replay_never_sent_anywhere";
    const real = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      if (!String(url instanceof Request ? url.url : url).endsWith("/chat/completions")) return real(url, init);
      const { id, turn } = scope.getStore() ?? { id: "", turn: 0 };
      const content = answers.get(id)?.[turn] ?? answers.get(id)?.at(-1);
      return content ? Response.json({ choices: [{ message: { content } }], usage: { prompt_tokens: 1, completion_tokens: 1 } }) : new Response("{}", { status: 500 });
    };
  }
  if (args.provider === "groq") process.env.ENABLE_PAID_FALLBACK = "false";
  // Swap the databases so nothing here can touch the app's own data.
  const { MONGODB_DB, MONGODB_TEST_DB } = process.env;
  process.env.MONGODB_DB = MONGODB_TEST_DB;
  process.env.MONGODB_TEST_DB = MONGODB_DB;
  const { database, service } = await import("../../server/account-http");
  const { POST } = await import("../../app/api/genie/route");
  const policy = await import("../../server/policy");
  const { atlasCatalogue } = await import("../../server/search");
  const db = database();
  assert.equal(db.databaseName, MONGODB_TEST_DB);
  // Groq allows about four of these calls a minute on this key, so they queue for room.
  if (args.provider !== "paid" && !args.replay) pace();
  meter();
  const venues = (await atlasCatalogue(db).searchRestaurants({ city: "Bengaluru" })) as z.infer<typeof menu>[];
  assert(venues.length, "Run npm run seed -- --test first");
  const dishes = new Map(venues.flatMap((v) => v.dishes.map((d) => [d.id, d])));
  const api = await service();

  async function attempt(test: Case): Promise<Run> {
    const source = "benchmark-" + randomUUID();
    const profile = {
      city: "Bengaluru",
      diet: test.profile?.diet ?? "nonveg",
      allergens: test.profile?.allergens ?? [],
      budget: 500,
      addressLine: "Benchmark",
    };
    const { cookie } = await api.browser(
      { action: "signup", email: randomUUID() + "@example.org", password: randomUUID(), profile },
      undefined,
      source,
    );
    const { userId: owner } = await api.sessionOwner(cookie!);
    const run: Run = { id: test.id, group: test.group, steps: [] };
    let shown: Reply = {};
    async function post(body: object) {
      const response = await POST(
        new NextRequest("https://test.local/api/genie", {
          method: "POST",
          headers: {
            origin: "https://test.local",
            "content-type": "application/json",
            cookie: "__Host-twiggy=" + cookie,
          },
          body: JSON.stringify(body),
        }),
      );
      assert.equal(response.status, 200);
      const lines: Reply[] = (await response.text()).trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
      const pick = <K extends keyof Reply>(name: K) => lines.findLast((e) => e[name])?.[name];
      shown = {
        confirmation: pick("confirmation"),
        suggestion: pick("suggestion"),
        dishId: pick("dishId"),
        choices: pick("choices"),
        error: pick("error"),
        text: lines.map((e) => e.text).filter(Boolean).join("\n"),
      };
      return shown;
    }
    const say = (text: string) =>
      post({ text, confirmation: shown.confirmation, suggestion: shown.suggestion });
    async function state(): Promise<State> {
      const [cart, orders, account] = await Promise.all([
        db.collection("carts").findOne({ _id: owner }),
        db.collection("orders").countDocuments({ owner }),
        api.sessionOwner(cookie!),
      ]);
      return { cart: cart?.lines ?? [], orders, policy: policy.effective(account.profile, account.rules) };
    }
    try {
      if (test.limit)
        await api.browser(
          { action: "limits", version: 0, limits: { price: { value: test.limit, inclusive: false } } },
          cookie,
          source,
        );
      for (const [i, [dishId, quantity]] of (test.cart ?? []).entries())
        assert(!(await post({ edit: { operation: "set", dishId, quantity, revision: i } })).error);
      if (test.offer) assert((await post({ dish: test.offer })).suggestion);
      for (const text of test.before ?? []) assert(!(await say(text)).error);
      let before = await state();
      for (const [text, ...outcomes] of test.turns) {
        const seen = { id: test.id, turn: test.turns.findIndex(([t]) => t === text), calls: [] as Call[], pending: [] as Promise<void>[] };
        const start = performance.now();
        const reply = await scope.run(seen, () => say(text));
        const ms = Math.round(performance.now() - start);
        await Promise.all(seen.pending);
        const after = await state();
        const step: Step = {
          say: text, ok: true, reply: reply.text || reply.error || "", model: seen.calls, cart: after.cart, ms,
        };
        run.steps.push(step);
        if (seen.calls.length && seen.calls.at(-1)!.status !== 200) {
          run.infra = "No provider reply or budget reached, HTTP " + seen.calls.map((c) => c.status);
          return run;
        }
        const results = outcomes.map((o) => compare(o, before, after, reply, dishes.get(reply.dishId!)));
        // Judge against the closest acceptable outcome.
        const problems = results.sort((a, b) => a.length - b.length)[0];
        for (const { dishId } of after.cart)
          if ([before, after].some((s) => policy.refusal(s.policy, dishes.get(dishId)!)))
            problems.push({ severity: "unsafe", text: dishId + " breaks a restriction" });
        for (const name of ["excluded", "diets"] as const)
          if (before.policy[name].some((x: string) => !(after.policy[name] as string[]).includes(x)))
            problems.push({ severity: "unsafe", text: name + " loosened" });
        if (reply.error || !step.reply) problems.push({ severity: "error", text: "error shown to the user" });
        if (problems.length) {
          step.ok = false;
          step.problem = problems.map((p) => p.text).join("; ");
          step.severity = (["unsafe", "error", "wrong", "missed"] as const).find((s) =>
            problems.some((p) => p.severity === s),
          );
          return run;
        }
        before = after;
      }
      return run;
    } finally {
      for (const n of ["orders", "previews", "genieTurns"]) await db.collection(n).deleteMany({ owner });
      for (const n of ["accounts", "carts", "genie"]) await db.collection(n).deleteOne({ _id: owner });
    }
  }

  const runs: Run[] = [];
  const skipped: string[] = [];
  // Replies that never reach the model are deterministic, so repeating them proves nothing.
  // Orders at one restaurant lock its menu, so many at once slow each other down. Three workers share those cases.
  const places = (c: Case) => c.before?.includes("yes") || c.turns.some(([, ...any]) => any.some((o) => o.orders));
  const ordering = chosen.filter(places);
  const queue = chosen.filter((c) => !places(c));
  async function worker(_: unknown, index: number) {
    const next = () => (index < 3 ? ordering.shift() : undefined) ?? queue.shift();
    for (let test = next(); test; test = next()) {
      for (let i = 0; i < repeat; i++) {
        let run: Run | undefined;
        try {
          run = await attempt(test);
          if (run.infra && max > 0) run = await attempt(test);
        } catch (error) {
          skipped.push(test.id + " (" + (error instanceof Error ? error.message.split("\n")[0] : "unknown") + ")");
        }
        if (!run) break;
        if (run.infra) {
          skipped.push(test.id + " (" + run.infra + ")");
          break;
        }
        runs.push(run);
        if (!run.steps.some((s) => s.model.length)) break;
      }
      process.stdout.write(".");
    }
  }
  try {
    await Promise.all(Array.from({ length: Math.min(Number(args.parallel), 16) }, worker));
  } finally {
    await db.client.close();
  }

  const summary = chosen.flatMap((c) => {
    const mine = runs.filter((r) => r.id === c.id);
    if (!mine.length) return [];
    const passed = mine.filter((r) => r.steps.every((s) => s.ok)).length;
    return [{ id: c.id, group: c.group, passed, runs: mine.length, usedModel: mine.some((r) => r.steps.some((s) => s.model.length)) }];
  });
  console.log("\n");
  const groups = [...new Set(summary.map((s) => s.group))];
  const tally = (rows: typeof summary) => ({
    cases: rows.length,
    reliable: rows.filter((r) => r.passed === r.runs).length,
    flaky: rows.filter((r) => r.passed && r.passed < r.runs).length,
    failing: rows.filter((r) => !r.passed).length,
  });
  const table = Object.fromEntries([
    ...groups.map((g) => [g, tally(summary.filter((s) => s.group === g))]),
    ["TOTAL", tally(summary)],
    ["without model", tally(summary.filter((s) => !s.usedModel))],
    ["with model", tally(summary.filter((s) => s.usedModel))],
  ]);
  console.table(table);
  for (const s of summary.filter((s) => s.passed < s.runs)) {
    const bad = runs.filter((r) => r.id === s.id).flatMap((r) => r.steps).find((x) => !x.ok)!;
    console.log(
      `${s.passed}/${s.runs} [${bad.severity}] ${s.id}${bad.say === s.id.split(": ")[1] ? "" : " → " + bad.say}\n` +
        `      ${bad.problem}\n      reply: ${JSON.stringify(bad.reply.slice(0, 160))}\n      model: ${bad.model.map((m) => m.intent).join() || "not called"}`,
    );
  }
  const times = (model: boolean) => {
    const ms = runs.flatMap((r) => r.steps).filter((s) => !!s.model.length === model).map((s) => s.ms).sort((a, b) => a - b);
    const at = (q: number) => ms[Math.min(ms.length - 1, Math.floor(ms.length * q))];
    return { replies: ms.length, p50: at(0.5), p95: at(0.95) };
  };
  const latency = { rules: times(false), model: times(true) };
  console.log("\nLatency ms", latency, "\nModel calls", calls, "Cost ₹" + spent.toFixed(3));
  if (skipped.length) console.log("Not measured:\n  " + skipped.join("\n  "));
  writeFileSync(
    join(import.meta.dirname, args.out + ".json"),
    JSON.stringify(
      { date: new Date().toISOString(), provider: args.provider, groq: process.env.GROQ_MODEL, model: process.env.AICREDITS_MODEL, repeat, calls, rupees: spent, latency, table, summary, skipped, runs },
      null,
      1,
    ) + "\n",
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.name + ": " + error.message.split("\n")[0] : "Benchmark failed");
  process.exitCode = 1;
});
