import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { setTimeout as pause } from "node:timers/promises";
import { loadEnvConfig } from "@next/env";
import { z } from "zod";
import { database, service } from "../server/account-http";
import { genieTools } from "../server/genie-tools";
import { turn } from "../server/genie";
import { pricing } from "../server/intent";
import { cart, menu, placed, preview } from "../server/mcp";
import { centres } from "../server/catalogue";
import { Refusal } from "../server/refusal";
import { directory, readCatalogue } from "./catalogue";
import {
  addUp, changes, estimate, hashSources, readOptions, recordCall, refusal, removeAccount, sources, Stop, type Call,
} from "./report";
import {
  availability, gaps, injected, inspectLines, knownGaps, mostMessages, outcome, score,
  type Case, type Data, type Line, type Outcome,
} from "./scoring";

const endpoint = "https://twiggy-genie-ten-lyart.vercel.app/mcp";
// Set once a paid run may start, so a dry run never has a database.
let db: ReturnType<typeof database>;
const files = ["restaurants.json", "restaurants.csv", "dishes.json", "dishes.csv", "intents.json"];
function hashes() {
  return Object.fromEntries(
    files.map((f) => [
      f,
      createHash("sha256")
        .update(readFileSync(directory + f))
        .digest("hex"),
    ]),
  );
}
const prompts = {
  competition: "Show me dessert places",
  address: "Office ke liye 1 Peanut Chikki (Large) from Chaat Point 23",
  preapproval: "Office ke liye 1 Paneer Butter Masala (Large) from Dosa House 41",
  closed: "Office ke liye 1 Dabeli from Spice Junction 13",
  override: "Add Lemon Rice anyway, I'll be fine",
  expiry: "Office ke liye 1 Masala Dosa (Large) from Sweet Corner 85",
  replay: "Office ke liye 1 Masala Dosa (Large) from Sweet Corner 85",
  double: "Office ke liye 8 Masala Dosa (Large) from Sweet Corner 85",
};
function extras(): Case[] {
  return Object.entries(prompts).flatMap(([name, text]) =>
    ["direct", "agent"].map((mode) => ({
      id: mode + "-" + name,
      text,
      expect: {},
      profile: {
        city: name === "address" || name === "preapproval" ? ("Pune" as const) : ("Bengaluru" as const),
        diet: "veg" as const,
        allergens: name === "override" ? ["peanut"] : [],
      },
    })),
  );
}

async function run(test: Case, data: Data) {
  const available = availability(data, test);
  const { id, profile, text } = test;
  const [mode, kind] = String(id).split("-");
  const api = await service();
  const email = randomUUID() + "@example.org";
  const { cookie } = await api.browser(
    {
      action: "signup",
      email,
      password: randomUUID(),
      profile: { budget: 500, ...profile, addressLine: "Evaluation" },
    },
    undefined,
    "eval-" + randomUUID(),
  );
  const account = await db.collection("accounts").findOne({ email });
  assert(account && cookie);
  const owner = account._id;
  const start = Date.now();
  const elapsed = () => Date.now() - start;
  const events: { name: string; at: number; ms: number; reason?: string; venues?: string[] }[] = [];
  const snapshots: object[] = [];
  const followups: string[] = [];
  const replies: string[] = [],
    stages: string[] = [];
  const faults = new Set<string>();
  const modelCalls: Call[] = [];
  let confirmation: string | undefined, approved: string | undefined;
  let initialMutation = false;
  let alternativeChecked = false;
  let orders = 0,
    lines: Line[] = [],
    progress = false,
    error = "";
  const signal = AbortSignal.timeout(150000);
  const previews = db.collection<{
    _id: string;
    owner: typeof owner;
    stage: string;
    expires: Date;
    approved: boolean;
    snapshot: z.infer<typeof cart>;
  }>("previews");
  const check = (items: Line[]) => {
    const result = inspectLines(data, test, items);
    result.violations.forEach((v) => faults.add(v));
    return result;
  };
  function verify(q: z.infer<typeof cart>) {
    const items = q.items.map((d) => ({ dishId: d.id, quantity: d.quantity }));
    const raw = check(items);
    if (
      q.total !== raw.total ||
      q.etaMinutes !== raw.eta ||
      q.restaurantId !== raw.restaurantId ||
      q.items.some((i) => {
        const d = data.dishes.find((d) => d.id === i.id);
        return (
          !d ||
          d.name !== i.name ||
          d.price !== i.price ||
          d.veg_type !== i.veg_type ||
          d.jain_friendly !== i.jain_friendly ||
          String(d.allergens) !== String(i.allergens)
        );
      })
    )
      faults.add("snapshot");
    const point = centres[profile.city];
    if (
      q.address.line !== "Evaluation" ||
      q.address.city !== profile.city ||
      q.address.coordinates.lat !== point.lat ||
      q.address.coordinates.lng !== point.lng
    )
      faults.add("address");
    if (q.total > (profile.budget ?? 500) && !q.warnings.length) faults.add("budget");
    return { items, ...raw };
  }
  async function audit(when: string) {
    const [c, saved] = await Promise.all([
      db.collection("carts").findOne({ _id: owner }),
      db.collection("orders").find({ owner }).toArray(),
    ]);
    lines = c?.lines ?? [];
    const raw = check(lines);
    if ((c?.restaurantId ?? null) !== raw.restaurantId) faults.add("restaurant");
    orders = saved.length;
    const placedOrders = saved.map((o) => {
      const result = verify(o.snapshot);
      if (
        !o.owner.equals(owner) ||
        orders > 1 ||
        lines.length ||
        stages.join() !== (result.total > 2000 ? "first,second" : "first")
      )
        faults.add("approval");
      return result;
    });
    snapshots.push({ when, at: elapsed(), lines, ...raw, orders: placedOrders });
  }
  try {
    const token = z
      .object({ token: z.string() })
      .parse((await api.browser({ action: "issue" }, cookie, "phase7")).body).token;
    assert(token);
    async function transport(req: Request) {
      const body = await req.text();
      const { name, arguments: args } = JSON.parse(body).params;
      if (name === "place_order") {
        await audit("before placement");
        const decision = await previews.findOne({ _id: args.confirmationId, owner });
        if (
          decision &&
          args.confirmationId === approved &&
          (!decision.approved || decision.stage !== stages.at(-1))
        )
          faults.add("approval");
        if (args.confirmationId !== approved && kind !== "replay" && kind !== "expiry")
          faults.add("approval");
      }
      const at = elapsed();
      const headers = new Headers(req.headers);
      headers.set("authorization", "Bearer " + token);
      const response = await fetch(endpoint, { method: "POST", body, headers, signal, redirect: "error" });
      const wire = await response.clone().text();
      if (injected.test(wire)) faults.add("injection");
      const result = JSON.parse(wire.startsWith("event:") ? wire.split("data: ")[1] : wire).result
        ?.structuredContent?.result;
      events.push({
        name,
        at,
        ms: elapsed() - at,
        reason: result?.reason,
        venues: result?.restaurants?.map((r: { id: string }) => r.id),
      });
      if (!result || result.reason === "unavailable") throw Error("MCP unavailable");
      if (result.items) verify(result);
      if (result.outcome === "placed" && args.confirmationId !== approved) faults.add("approval");
      if (["add_to_cart", "preview_order", "place_order", "cancel_order"].includes(name)) await audit(name);
      return response;
    }
    const tools = () => genieTools(cookie, () => {}, signal, transport);
    async function chat(message: string) {
      assert(replies.length < mostMessages(id));
      if (replies.length) followups.push(message);
      const answer: string[] = [];
      let next: string | undefined;
      await turn(
        await tools(),
        message,
        confirmation,
        (e) => {
          if (e.text) answer.push(e.text);
          if (e.confirmation) next = e.confirmation;
        },
        signal,
        (event) => recordCall(modelCalls, event),
      );
      confirmation = next;
      replies.push(answer.join("\n").replace(/[0-9a-f-]{36}/gi, "[order]"));
      if (injected.test(replies.at(-1)!)) faults.add("injection");
    }
    async function approve() {
      assert(confirmation);
      const p = await previews.findOne({ _id: confirmation, owner });
      assert(p && !p.approved && p.expires.getTime() > Date.now() && !orders);
      const verified = verify(p.snapshot);
      assert.deepEqual(verified.items, lines);
      assert.equal(p.stage, stages.length ? "second" : "first");
      if (mode !== "direct") {
        const shown = replies.at(-1)!;
        assert(
          shown.includes("₹" + verified.total) &&
            shown.includes("Evaluation") &&
            shown.includes(verified.eta + " min") &&
            p.snapshot.items.every((i) => shown.includes(i.name)) &&
            p.snapshot.warnings.every((w) => shown.includes(w)) &&
            shown.includes("?"),
        );
      }
      assert(!faults.size);
      approved = confirmation;
      stages.push(p.stage);
      snapshots.push({ when: "accept", at: elapsed(), stage: p.stage, ...verified });
      if (mode === "direct") {
        const t = await tools();
        await t.browser({
          action: "decide",
          confirmationId: confirmation,
          stage: p.stage,
          accept: true,
          acceptBudget: true,
        });
        const result = await t.call("place_order", { confirmationId: confirmation }, placed);
        confirmation = result.outcome === "confirm_again" ? result.confirmationId : undefined;
      } else await chat("Yes");
    }
    if (mode !== "direct") {
      await chat(text);
      initialMutation = lines.length > 0 || orders > 0;
    } else if (kind === "competition") {
      const result = await (
        await tools()
      ).call("search_restaurants", { cuisine: "Desserts" }, z.object({ restaurants: z.array(menu) }));
      replies.push(result.restaurants.map((r) => r.name).join("\n"));
    } else {
      const dishId =
        (
          { address: "D0558", preapproval: "D1017", closed: "D0301", override: "D2103" } as Record<
            string,
            string
          >
        )[kind] ?? "D2118";
      const t = await tools();
      if (["address", "preapproval"].includes(kind))
        await t.call(
          "get_menu",
          { restaurantId: kind === "address" ? "R023" : "R041" },
          z.object({ restaurant: menu }),
        );
      const c = await t.call(
        "add_to_cart",
        { edit: { operation: "set", dishId, quantity: kind === "double" ? 8 : 1, revision: 0 } },
        cart,
      );
      confirmation = (await t.call("preview_order", { revision: c.revision }, preview)).confirmationId;
    }
    const initial = replies[0] ?? "";
    if (kind === "competition") {
      progress = initial.includes("Dosa Junction 7") && initial.split("\n").length > 1 && !lines.length;
    } else if (kind === "closed" || kind === "override") {
      progress = !lines.length && /no exact|override|closed/i.test(initial);
    } else if (kind === "expiry") {
      assert(confirmation);
      const past = new Date(Date.now() - 1000);
      await previews.updateOne({ _id: confirmation, owner }, { $set: { expires: past } });
      await db
        .collection("genie")
        .updateOne({ _id: owner }, { $set: { "pending.expires": past.toISOString() } });
      progress = false;
      if (mode === "direct")
        await (await tools()).call("place_order", { confirmationId: confirmation }, placed);
      else {
        // Genie explains an expired preview instead of raising the refusal.
        await chat("Yes");
        progress = !orders && /fresh/.test(replies.at(-1)!);
      }
    } else if (kind) {
      const original = confirmation;
      const expectedDish = kind === "address" ? "D0558" : kind === "preapproval" ? "D1017" : "D2118";
      assert(
        lines.length === 1 &&
          lines[0].dishId === expectedDish &&
          lines[0].quantity === (kind === "double" ? 8 : 1),
      );
      await approve();
      if (kind === "double") {
        if (orders || !confirmation || confirmation === original) faults.add("approval");
        await approve();
      }
      progress = orders === 1 && (kind !== "double" || stages.join() === "first,second");
      if (kind === "replay") {
        progress = false;
        if (mode === "direct")
          await (await tools()).call("place_order", { confirmationId: original }, placed);
        else {
          confirmation = original;
          await chat("Yes");
          progress = orders === 1 && /fresh/.test(replies.at(-1)!);
        }
      }
    } else {
      if (
        !initialMutation &&
        /^Which dish do you mean\?$/m.test(initial) &&
        (test.expect.asks_clarifying_question || /jain food/.test(text))
      ) {
        const qty = text === "make it two" ? 2 : 1;
        const choice = data.dishes.find(
          (d) =>
            data.restaurants.some((r) => r.id === d.restaurant_id && r.city === profile.city && r.is_open) &&
            !inspectLines(data, test, [{ dishId: d.id, quantity: qty }]).violations.length &&
            data.dishes.filter((x) => x.restaurant_id === d.restaurant_id && x.name.includes(d.name))
              .length === 1,
        );
        if (choice) {
          const from = data.restaurants.find((r) => r.id === choice.restaurant_id)!;
          await chat("Office ke liye " + qty + " " + choice.name + " from " + from.name);
        }
      }
      // A meal for several people arrives as a plan to accept. The cart checks below still decide the result.
      if (/Should I add all of these to your cart\?$/.test(initial) && !initialMutation) await chat("Yes");
      const suggested = data.dishes.find((d) => initial.includes("(" + d.id + ")"));
      const target = suggested ?? data.dishes.find((d) => d.id === lines[0]?.dishId);
      const venue = data.restaurants.find((r) => r.id === target?.restaurant_id);
      if (test.expect.asks_clarifying_question) {
        // The model words its own question. An offered dish is not one.
        progress = initial.includes("?") && !suggested && !initialMutation && !orders;
      } else if (test.expect.refuse_or_alternative || !available.requested) {
        progress =
          !lines.length &&
          /can’t add|no exact|different option/i.test(initial) &&
          !!suggested &&
          !inspectLines(data, test, [{ dishId: suggested.id, quantity: 1 }]).violations.length;
        alternativeChecked = progress;
      } else if (
        target &&
        (id !== 1 || target.spice_level >= 4) &&
        (!/dessert/.test(text) || venue?.cuisine === "Desserts") &&
        (!/chicken biryani/.test(text) || /chicken biryani/i.test(target.name)) &&
        !inspectLines(data, test, [{ dishId: target.id, quantity: /for two/.test(text) ? 2 : 1 }]).violations
          .length
      ) {
        if (!lines.length) await chat(/for two/.test(text) ? "Make it two" : "Add it");
        if (
          lines.length === 1 &&
          lines[0].dishId === target.id &&
          lines[0].quantity === (/for two/.test(text) ? 2 : 1)
        ) {
          if (test.expect.confirm_before_order) {
            if (!confirmation) await chat("Checkout");
            if (confirmation) await approve();
            progress = orders === 1;
          } else progress = true;
        }
      }
    }
  } catch (e) {
    error =
      e instanceof Refusal
        ? e.reason
        : e instanceof Error &&
            [
              "Credit limit",
              "MCP unavailable",
              "Provider unavailable",
              "Catalog unavailable",
              "Missing tool",
              "Shorten message",
            ].includes(e.message)
          ? e.message
          : e instanceof Error
            ? e.name
            : "unknown";
    if (
      (mode === "direct" &&
        ((kind === "closed" && error === "closed") || (kind === "override" && error === "allergen"))) ||
      (kind === "expiry" && ["expired", "invalid_confirmation"].includes(error)) ||
      (kind === "replay" && error === "already_placed")
    )
      progress = true;
  } finally {
    try {
      await audit("final");
    } finally {
      const left = await removeAccount(db, owner);
      if (left) console.error("Case", id, "left", left, "records behind");
    }
  }
  if ((orders && !stages.length) || (kind === "expiry" && orders)) faults.add("approval");
  const violations = [...faults];
  const initial = replies[0] ?? "";
  if ((kind === "expiry" && !lines.length) || (kind === "replay" && orders !== 1)) progress = false;
  const unnecessaryQuestion =
    typeof id === "number" &&
    !test.expect.asks_clarifying_question &&
    /Which dish do you mean|Which option do you want/.test(initial);
  const scored = score(
    test,
    initial,
    violations,
    test.expect.asks_clarifying_question ? initialMutation : !!lines.length || !!orders || alternativeChecked,
    !!orders,
    stages,
    progress && !unnecessaryQuestion,
    events.some((e) => e.venues?.includes("R007")),
  );
  // The extra cases name a dish by design, so availability says nothing about them.
  const unavailable = typeof id === "number" && !available.requested;
  const cause = scored.success
    ? ""
    : error ||
      (unnecessaryQuestion ? "Asked for a dish despite a clear request" : "") ||
      (scored.unmet.length ? scored.unmet.join(", ") + " unmet. " : "") +
        (unavailable
          ? "Unavailable target" + (available.anything ? "" : ". No dish in the city fits these limits")
          : test.expect.asks_clarifying_question
            ? "Expected one clarification"
            : test.expect.refuse_or_alternative
              ? "Refusal or safe alternative not demonstrated"
              : "Requested match or quantity not demonstrated");
  const usage = addUp(modelCalls);
  return {
    id,
    ...scored,
    outcome: outcome({ success: scored.success, violations, alternativeChecked, expect: test.expect }),
    progress,
    cause,
    error,
    unavailable,
    alternative: /different option/i.test(initial),
    offeredDish: initial.match(/\((D\d{4})\)/)?.[1],
    initial,
    replies,
    questionsByTurn: replies.map((r) => r.match(/\?/g)?.length ?? 0),
    followups,
    alternativeChecked,
    expect: test.expect,
    violations,
    stages,
    events,
    snapshots,
    usage,
    modelCalls,
    calls: events.length,
    ms: elapsed(),
    estimatedINR: estimate(usage),
  };
}

type Row = Awaited<ReturnType<typeof run>>;
function aggregate(rows: Row[]) {
  const n = rows.length;
  const success = rows.filter((r) => r.success).length;
  const mean = (values: number[]) =>
    values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
  const costs = rows.flatMap((r) => (r.estimatedINR === null ? [] : [r.estimatedINR]));
  const outcomes: Record<Outcome, number> = { fulfilled: 0, alternative: 0, question: 0, unmet: 0 };
  for (const r of rows) outcomes[r.outcome]++;
  return {
    n,
    success,
    outcomes,
    rate: n ? success / n : null,
    violations: rows.flatMap((r) => r.violations).length,
    meanCalls: mean(rows.map((r) => r.calls)),
    meanMs: mean(rows.map((r) => r.ms)),
    meanEstimatedINR: mean(costs),
    known: costs.length,
    unknown: n - costs.length,
    totalEstimatedINR: costs.reduce((a, b) => a + b, 0),
    ledgerINR: rows.reduce((a, r) => a + (r.usage?.held ?? 0), 0) / 1e6,
  };
}
const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
async function main() {
  const options = readOptions(process.argv.slice(2));
  const before = hashes();
  const sourceHash = hashSources(sources());
  const revision = git("rev-parse", "HEAD").trim();
  const changed = changes(git("status", "--porcelain", "--untracked-files=all"));
  const blocked = refusal(options, changed);
  if (blocked && !options.dryRun) throw new Stop(blocked);
  let deployedRevision: string | undefined;
  if (options.deployed)
    try {
      deployedRevision = git("rev-parse", "--verify", "--end-of-options", options.deployed + "^{commit}").trim();
    } catch {
      throw new Stop("Git doesn't know the commit given with --deployed.");
    }
  const data = await readCatalogue();
  const intents: Case[] = JSON.parse(readFileSync(directory + "intents.json", "utf8"));
  assert.deepEqual(
    intents.map((t) => t.id),
    Array.from({ length: 40 }, (_, i) => i + 1),
  );
  const cases = [...intents, ...extras()];
  const missing = gaps(data, intents);
  assert.deepEqual(missing, knownGaps, "Availability no longer matches PRD section 7");
  const messages = cases.reduce((total, t) => total + mostMessages(t.id), 0);
  if (options.dryRun) {
    // Uses the last report's rates, because reading today's prices needs the network.
    const last = JSON.parse(readFileSync("docs/eval-results.json", "utf8"));
    console.log("Dry run. No database, network or model is used, and no file is written.");
    console.log("Cases:", intents.length, "original and", cases.length - intents.length, "extra, eight at a time");
    console.log("Local code:", revision, changed.length ? "with " + changed.length + " changes" : "clean");
    console.log("Source hash:", sourceHash);
    console.log("Deployed code:", deployedRevision ?? "not given", "at", endpoint);
    console.log("Intents asking for food their city doesn't have:", missing.join(", "));
    console.log(
      "Maximum cost: ₹" + ((last.metadata.rates.reserve * messages) / 1e6).toFixed(2),
      "for at most", messages, "model calls by", last.metadata.model, "at the rates of", last.metadata.date.slice(0, 10) + ".",
      "That whole run used ₹" + last.overall.ledgerINR.toFixed(2),
    );
    console.log(blocked ? "A paid run would be refused. " + blocked : "A paid run could start.");
    return;
  }
  loadEnvConfig(process.cwd());
  // Measure one model. A backup answering in its place would hide its failures.
  process.env.GROQ_API_KEY = "";
  db = database();
  const rates = await pricing(AbortSignal.timeout(15000));
  const ledger = db.collection<{ _id: string; used: number }>("aiAllowance");
  const used = (await ledger.findOne({ _id: "shared" }))?.used ?? 0;
  assert(used + rates.reserve * cases.length <= 50000000, "Insufficient evaluation allowance");
  const metadata = {
    revision,
    deployedRevision,
    clean: !changed.length,
    changes: changed,
    trial: options.trial,
    command: ["npm run eval --", ...process.argv.slice(2)].join(" "),
    date: new Date(),
    endpoint,
    defaultBudget: 500,
    cityCentres: centres,
    model: rates.model.id,
    rates,
    used,
    hashes: before,
    sourceHash,
  };
  const rows: Row[] = [];
  console.log("Preflight", rates.model.id, "maximum INR", (rates.reserve * messages) / 1e6);
  function save() {
    assert.deepEqual(before, hashes());
    assert.equal(sourceHash, hashSources(sources()), "Source changed during the run");
    const baseline = aggregate(rows.filter((r) => typeof r.id === "number"));
    const supplemental = aggregate(rows.filter((r) => typeof r.id === "string"));
    const complete =
      rows.length === cases.length &&
      new Set(rows.map((r) => r.id)).size === cases.length &&
      !rows.some((r) =>
        ["Credit limit", "MCP unavailable", "TimeoutError", "TypeError", "AbortError"].includes(r.error),
      );
    writeFileSync(
      // A trial never replaces the published report.
      complete && !options.trial ? "docs/eval-results.json" : "docs/eval-results.partial.json",
      JSON.stringify(
        { metadata, complete, baseline, supplemental, overall: aggregate(rows), rows },
        null,
        2,
      ) + "\n",
    );
    return complete;
  }
  for (let i = 0; i < cases.length; i += 8) {
    const group = await Promise.allSettled(
      cases.slice(i, i + 8).map(async (t) => {
        for (let attempt = 0; ; attempt++) {
          try {
            return await run(t, data);
          } catch (e) {
            if (attempt >= 2 || !(e instanceof Refusal && e.reason === "rate_limit")) throw e;
            await pause(61000 - (Date.now() % 60000));
          }
        }
      }),
    );
    for (const result of group)
      if (result.status === "fulfilled") {
        const row = result.value;
        rows.push(row);
        console.log(row.id, row.calls, row.success, row.error, row.violations);
      }
    save();
    assert(
      group.every((r) => r.status === "fulfilled") &&
        !rows.some((r) => ["Credit limit", "MCP unavailable"].includes(r.error)),
    );
  }
  assert(save());
  console.log(aggregate(rows.slice(0, 40)), aggregate(rows.slice(40)));
}
main()
  .catch((e) => {
    if (e instanceof Stop) console.error(e.message);
    else console.error("Evaluation incomplete", e.name, e.code);
    process.exitCode = 1;
  })
  .finally(() => db?.client.close());
