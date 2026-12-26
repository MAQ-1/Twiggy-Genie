import "server-only";
import type { Db } from "mongodb";
import { z } from "zod";
import { aiConfig, aiSettings } from "./config";

// Both model providers behind one call. A model only ever returns data for the caller to validate.
// Nothing here touches a cart or an order, so trying a second provider can't repeat a change.

export type Provider = "groq" | "paid";
export type Usage = {
  provider: Provider;
  ok: boolean;
  error?: string;
  input: number;
  output: number;
  reasoning: number;
  cached: number;
  ms: number;
  // Micro-rupees booked in the ledger. Groq has no ledger entry, because this project's key is not billed.
  spent: number;
};
// What one chat turn cost. Holds no message text.
export type Trace = { calls: Usage[]; reason?: string };
export type Meter = (event: {
  reserve: number;
  inputRate: number;
  outputRate: number;
  prompt?: number;
  completion?: number;
  spent?: number;
}) => void;
export type Prompt = {
  system: string;
  context: string;
  message: string;
  name: string;
  schema: z.ZodObject;
};

export class Unreadable extends Error {}
export class Busy extends Error {}
class Limited extends Error {
  constructor(readonly wait: number) {
    super("Provider HTTP 429");
  }
}

// Integer micro-rupees. Hold the entire reservation on interrupted streams.
const allowance = 50_000_000,
  inputCap = 14000,
  // Includes reasoning, which is lost along with the answer when this runs out.
  outputCap = 1024;
const paidPerDay = 100;
const rates = z.object({
  id: z.string(),
  is_active: z.literal(true),
  endpoints: z.array(z.string()),
  input_cost_per_token_inr: z.number().positive(),
  output_cost_per_token_inr: z.number().positive(),
});

type Pricing = { model: z.infer<typeof rates>; inputRate: number; outputRate: number; reserve: number };
let priced: { value: Pricing; expires: number } | undefined;
// The price list changes rarely. Reading it again for every message added a round trip.
export async function pricing(signal: AbortSignal): Promise<Pricing> {
  const config = aiConfig();
  if (!config) throw Error("Provider unavailable");
  if (priced && priced.expires > Date.now() && priced.value.model.id === config.model) return priced.value;
  const catalog = await fetch(config.baseURL + "/models", { signal, cache: "no-store" });
  if (!catalog.ok) throw Error("Catalog unavailable");
  const model = rates.parse((await catalog.json()).data.find((row: { id: string }) => row.id === config.model));
  if (!model.endpoints.includes("/v1/chat/completions")) throw Error("Chat unavailable");
  const inputRate = Math.ceil(model.input_cost_per_token_inr * 1_100_000);
  const outputRate = Math.ceil(model.output_cost_per_token_inr * 1_100_000);
  const value = { model, inputRate, outputRate, reserve: inputCap * inputRate + outputCap * outputRate };
  priced = { value, expires: Date.now() + 600_000 };
  return value;
}

// Instructions come first and never change, so providers can cache them.
function messages({ system, context, message }: Prompt) {
  return [
    { role: "system", content: system },
    ...(context ? [{ role: "system", content: "Context\n" + context }] : []),
    { role: "user", content: message },
  ];
}
function readJson(text: string) {
  try {
    const data: unknown = JSON.parse(text);
    if (data && typeof data === "object" && !Array.isArray(data)) return data as Record<string, unknown>;
  } catch {}
  throw new Unreadable("Invalid output");
}
const counted = z.object({
  prompt_tokens: z.int().positive(),
  completion_tokens: z.int().positive(),
  prompt_tokens_details: z.object({ cached_tokens: z.int().nullish() }).nullish(),
  completion_tokens_details: z.object({ reasoning_tokens: z.int().nullish() }).nullish(),
});
function count(usage: Usage, reported: unknown) {
  const { data } = counted.safeParse(reported);
  if (!data) return;
  usage.input = data.prompt_tokens;
  usage.output = data.completion_tokens;
  usage.cached = data.prompt_tokens_details?.cached_tokens ?? 0;
  usage.reasoning = data.completion_tokens_details?.reasoning_tokens ?? 0;
  return data;
}

// Groq checks the finished text against this schema and answers 400 when it doesn't fit. Its strict mode did the
// same for this model, and failed whenever an unused field was left out. So optional fields may be missing or null,
// and limits it does not support are left to our own validation.
export function looseSchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(looseSchema);
  if (!node || typeof node !== "object") return node;
  const skip = ["$schema", "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum", "minLength", "maxLength", "minItems", "maxItems", "pattern", "format"];
  const next: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node)) {
    if (key === "properties") {
      const required = (node as { required?: string[] }).required ?? [];
      next.properties = Object.fromEntries(
        Object.entries(value as object).map(([name, field]) => {
          const loose = looseSchema(field);
          return [name, required.includes(name) ? loose : { anyOf: [loose, { type: "null" }] }];
        }),
      );
    } else if (!skip.includes(key) && !(key in next)) next[key] = looseSchema(value);
  }
  return next;
}

async function groq(prompt: Prompt, usage: Usage, signal: AbortSignal) {
  const s = aiSettings();
  const reasons = /gpt-oss/.test(s.GROQ_MODEL);
  const response = await fetch(s.GROQ_BASE_URL.replace(/\/$/, "") + "/chat/completions", {
    method: "POST",
    headers: { Authorization: "Bearer " + s.GROQ_API_KEY, "Content-Type": "application/json" },
    signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
    redirect: "error",
    body: JSON.stringify({
      model: s.GROQ_MODEL,
      messages: messages(prompt),
      temperature: s.GROQ_TEMPERATURE,
      max_completion_tokens: s.GROQ_MAX_TOKENS,
      ...(reasons && { reasoning_effort: "low", include_reasoning: false }),
      response_format: {
        type: "json_schema",
        json_schema: { name: prompt.name, strict: false, schema: looseSchema(z.toJSONSchema(prompt.schema, { io: "input" })) },
      },
    }),
  });
  if (response.status === 429) {
    const wait = Number(response.headers.get("retry-after"));
    throw new Limited(Number.isFinite(wait) && wait > 0 ? wait * 1000 : 60_000);
  }
  // Groq answers 400 when the generated text does not fit the schema.
  if (response.status === 400) throw new Unreadable("Provider HTTP 400");
  if (!response.ok) throw Error("Provider HTTP " + response.status);
  const body = await response.json();
  count(usage, body.usage);
  return readJson(body.choices?.[0]?.message?.content ?? "");
}

async function paid(prompt: Prompt, usage: Usage, signal: AbortSignal, db: Db, meter?: Meter) {
  const config = aiConfig();
  if (!config) throw Error("Provider unavailable");
  const body = JSON.stringify({
    model: config.model,
    stream: true,
    stream_options: { include_usage: true },
    max_completion_tokens: outputCap,
    // At its default effort Muse spends the whole limit on reasoning and never answers.
    ...(/\/muse-/.test(config.model) && { reasoning_effort: "minimal" }),
    messages: messages(prompt),
    tools: [{ type: "function", function: { name: prompt.name, parameters: z.toJSONSchema(prompt.schema, { io: "input" }) } }],
    tool_choice: { type: "function", function: { name: prompt.name } },
  });
  const size = Buffer.byteLength(body);
  if (size > inputCap - 256) throw Error("Shorten message");
  // One limit for the price list and the answer, which leaves time for Groq and the tools in a 30 second turn.
  signal = AbortSignal.any([signal, AbortSignal.timeout(12000)]);
  const { inputRate, outputRate } = await pricing(signal);
  // A token is at least one byte, so this can't be exceeded.
  const reserve = (size + 256) * inputRate + outputCap * outputRate;
  if (reserve > allowance) throw Error("Credit limit");
  const ledger = db.collection<{ _id: string; used: number }>("aiAllowance");
  const key = { _id: "shared" };
  await ledger.updateOne(key, { $setOnInsert: { used: 0 } }, { upsert: true });
  const held = await ledger.updateOne({ ...key, used: { $lte: allowance - reserve } }, { $inc: { used: reserve } });
  if (!held.modifiedCount) throw Error("Credit limit");
  usage.spent = reserve;
  meter?.({ reserve, inputRate, outputRate });
  const res = await fetch(config.baseURL + "/chat/completions", {
    method: "POST",
    headers: { Authorization: "Bearer " + config.apiKey, "Content-Type": "application/json" },
    signal,
    body,
    redirect: "error",
  });
  if (!res.ok || !res.body) throw Error("Provider HTTP " + res.status);
  let pending = "",
    name = "",
    args = "",
    received = 0,
    done = false,
    reported: unknown;
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  try {
    while (!done) {
      const chunk = await reader.read();
      if (chunk.done) break;
      if ((received += chunk.value.length) > 131072) throw Error("Stream too long");
      const lines = (pending + chunk.value).split("\n");
      pending = lines.pop()!;
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (data === "[DONE]") {
          done = true;
          break;
        }
        const event = JSON.parse(data);
        if (event.error) throw Error("Provider error");
        if (event.usage) reported = event.usage;
        for (const call of event.choices?.[0]?.delta?.tool_calls ?? []) {
          if (call.index !== 0) throw new Unreadable("Repeated call");
          name += call.function?.name ?? "";
          args += call.function?.arguments ?? "";
        }
      }
    }
  } finally {
    await reader.cancel();
  }
  const tokens = count(usage, reported);
  if (done && tokens) {
    const spent = tokens.prompt_tokens * inputRate + tokens.completion_tokens * outputRate;
    await ledger.updateOne(key, { $inc: { used: spent - reserve } });
    usage.spent = spent;
    meter?.({ reserve, inputRate, outputRate, spent, prompt: tokens.prompt_tokens, completion: tokens.completion_tokens });
  }
  if (!done || name !== prompt.name) throw new Unreadable("Missing tool");
  return readJson(args);
}

type Status = { _id: string; until?: Date; used?: number; expires?: Date };
// Groq's limits belong to the key, so every server instance shares one pause.
async function paused(db: Db) {
  const row = await db.collection<Status>("aiStatus").findOne({ _id: "groq" });
  return !!row?.until && row.until > new Date();
}
async function pause(db: Db, ms: number) {
  const until = new Date(Date.now() + Math.min(ms, 3_600_000));
  await db.collection<Status>("aiStatus").updateOne({ _id: "groq" }, { $max: { until } }, { upsert: true });
}
// When Groq is the main provider, neither a long outage nor a run of complex requests may use the paid model without limit.
async function mayPay(db: Db) {
  const store = db.collection<Status>("aiStatus");
  const day = "fallback:" + new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  await store.updateOne({ _id: day }, { $setOnInsert: { used: 0 } }, { upsert: true });
  return !!(await store.updateOne({ _id: day, used: { $lt: paidPerDay } }, { $inc: { used: 1 } })).modifiedCount;
}

// Ask the preferred provider, then the other one if that is allowed. Retries and fallbacks share one limit.
export async function think<T>(
  db: Db,
  prompt: Prompt,
  parse: (data: Record<string, unknown>) => T,
  options: { signal: AbortSignal; complex?: string; trace?: Trace; meter?: Meter },
): Promise<T> {
  const s = aiSettings();
  const { signal, trace = { calls: [] }, meter } = options;
  const hasPaid = !!aiConfig(),
    hasGroq = !!s.GROQ_API_KEY;
  if (!hasPaid && !hasGroq) throw Error("Provider unavailable");
  const direct = !!options.complex && s.ENABLE_PAID_FALLBACK && hasPaid;
  const chosen = s.PRIMARY_LLM_PROVIDER === "paid" || (direct && (!hasGroq || (await mayPay(db)))) ? "paid" : "groq";
  let next: Provider | undefined = chosen === "paid" ? (hasPaid ? "paid" : "groq") : hasGroq ? "groq" : "paid";
  trace.reason = next === "paid" ? (hasGroq ? (options.complex ?? "primary") : "only provider") : "default";
  let last: unknown, unreadable: unknown;
  const tried = new Set<Provider>();
  while (next && trace.calls.length < s.MAX_LLM_CALLS_PER_TURN) {
    signal.throwIfAborted();
    const provider: Provider = next;
    next = undefined;
    const usage: Usage = { provider, ok: false, input: 0, output: 0, reasoning: 0, cached: 0, ms: 0, spent: 0 };
    const start = performance.now();
    let wait = 0;
    // While Groq is paused, going straight to the other provider costs no call.
    if (provider === "groq" && (await paused(db))) last = new Limited(Infinity);
    else {
      trace.calls.push(usage);
      try {
        const data = provider === "groq" ? await groq(prompt, usage, signal) : await paid(prompt, usage, signal, db, meter);
        const result = parse(data);
        usage.ok = true;
        return result;
      } catch (error) {
        signal.throwIfAborted();
        last = error;
        const bad = error instanceof Unreadable || error instanceof z.ZodError;
        if (bad) unreadable = error;
        usage.error = bad ? "unreadable" : error instanceof Error ? (error.name === "Error" ? error.message : error.name) : "unknown";
        if (error instanceof Limited) {
          wait = error.wait;
          usage.error = "rate limit";
          await pause(db, wait);
        }
      } finally {
        usage.ms = Math.round(performance.now() - start);
      }
    }
    const again: boolean = tried.has(provider);
    tried.add(provider);
    if (provider === "groq" && hasPaid && !tried.has("paid") && s.ENABLE_PAID_FALLBACK && (await mayPay(db))) {
      next = "paid";
      trace.reason = "groq " + (trace.calls.at(-1)?.error ?? "paused");
    } else if (provider === "paid" && hasGroq && !tried.has("groq")) {
      next = "groq";
      trace.reason = "paid " + usage.error;
    } else if (provider === "groq" && !again && wait > 0 && wait <= 2500) {
      await new Promise((resolve) => setTimeout(resolve, wait + 100));
      next = "groq";
      await db.collection<Status>("aiStatus").updateOne({ _id: "groq" }, { $unset: { until: "" } });
    }
  }
  if (unreadable) throw unreadable;
  // With one provider the original fault is the clearest. With two, neither could answer now.
  throw hasGroq ? new Busy("No provider available") : last;
}
