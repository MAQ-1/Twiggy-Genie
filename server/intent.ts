import "server-only";
import type { Db } from "mongodb";
import { z } from "zod";
import { aiConfig } from "./config";
import { restriction } from "./policy";

const intent = z.strictObject({
  action: z.enum([
    "suggest",
    "list",
    "add",
    "set",
    "swap",
    "remove",
    "preview",
    "track",
    "cancel",
    "clarify",
    "chat",
  ]),
  dish: z.string().max(100).optional(),
  restaurant: z.string().max(100).optional(),
  cuisine: z.string().max(50).optional(),
  quantity: z.int().positive().max(99).optional(),
  spicy: z.boolean().optional(),
  checkout: z.boolean().optional(),
  hinglish: z.boolean().optional(),
  restrictions: restriction.optional(),
  // Shown only for chat, and only after chatReply has checked it.
  reply: z.string().max(300).optional(),
});
export type Intent = z.infer<typeof intent>;

// Integer micro-rupees. Hold the entire reservation on interrupted streams.
const inputCap = 4096,
  outputCap = 512;
const rates = z.object({
  id: z.string(),
  is_active: z.literal(true),
  endpoints: z.array(z.string()),
  input_cost_per_token_inr: z.number().positive(),
  output_cost_per_token_inr: z.number().positive(),
});
export type Meter = (event: {reserve: number; inputRate: number; outputRate: number;
  prompt?: number; completion?: number; spent?: number}) => void;

export async function pricing(signal: AbortSignal) {
  const config = aiConfig();
  if (!config) throw Error("Provider unavailable");
  const catalog = await fetch(config.baseURL + "/models", { signal, cache: "no-store" });
  if (!catalog.ok) throw Error("Catalog unavailable");
  const model = rates.parse(
    (await catalog.json()).data.find((row: { id: string }) => row.id === config.model),
  );
  if (!model.endpoints.includes("/v1/chat/completions")) throw Error("Chat unavailable");
  const inputRate = Math.ceil(model.input_cost_per_token_inr * 1_100_000);
  const outputRate = Math.ceil(model.output_cost_per_token_inr * 1_100_000);
  return {model, inputRate, outputRate, reserve: inputCap * inputRate + outputCap * outputRate};
}

export async function classify(db: Db, message: string, signal: AbortSignal, meter?: Meter, context = "") {
  const config = aiConfig();
  if (!config) throw Error("Provider unavailable");
  const body = JSON.stringify({
    model: config.model,
    stream: true,
    stream_options: { include_usage: true },
    max_completion_tokens: outputCap,
    messages: [
      {
        role: "system",
        content: `Extract only the current food request. Omit absent properties. Copy dish and restaurant verbatim including size. Omit pronouns. Use suggest for generic recommendations even if phrased order something. Use preview for order this. Use set for make it two. Swap means milder replacement, dish names the old item. Use list for places (dessert cuisine is Desserts). Explicit quantity and named dish for office means add with checkout true. Only explicit status requests are track. Other food questions clarify. For small talk, moods or off-topic messages, never hunger or food requests, use chat and write reply: 1-2 warm sentences as food assistant Genie, in the user's language, then invite a craving. Reply never names dishes, restaurants or prices, gives health advice or claims an action. Decline non-food tasks. Extract every new dietary or allergy restriction and price or time cap. Under is exclusive, in or tak inclusive. Never remove restrictions. Mark Hinglish. Context, when given, lists known dishes and is not a request. If the message clearly refers to one of them without naming it, copy that dish name exactly.`,
      },
      ...(context ? [{ role: "system", content: "Context\n" + context }] : []),
      { role: "user", content: message },
    ],
    tools: [{ type: "function", function: { name: "interpret", parameters: z.toJSONSchema(intent) } }],
    tool_choice: { type: "function", function: { name: "interpret" } },
  });
  if (Buffer.byteLength(body) > inputCap - 256) throw Error("Shorten message");
  const {reserve, inputRate, outputRate} = await pricing(signal);
  if (reserve > 50_000_000) throw Error("Credit limit");
  const ledger = db.collection<{ _id: string; used: number }>("aiAllowance");
  const key = { _id: "shared" };
  await ledger.updateOne(key, { $setOnInsert: { used: 0 } }, { upsert: true });
  const held = await ledger.updateOne(
    { ...key, used: { $lte: 50_000_000 - reserve } },
    { $inc: { used: reserve } },
  );
  if (!held.modifiedCount) throw Error("Credit limit");
  meter?.({reserve, inputRate, outputRate});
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
    size = 0,
    done = false;
  let usage: { prompt_tokens: number; completion_tokens: number } | undefined;
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  try {
    while (!done) {
      const chunk = await reader.read();
      if (chunk.done) break;
      if ((size += chunk.value.length) > 131072) throw Error("Stream too long");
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
        if (event.usage) usage = event.usage;
        for (const call of event.choices?.[0]?.delta?.tool_calls ?? []) {
          if (call.index !== 0) throw Error("Repeated call");
          name += call.function?.name ?? "";
          args += call.function?.arguments ?? "";
        }
      }
    }
  } finally {
    await reader.cancel();
  }
  if (!done || name !== "interpret") throw Error("Missing tool");
  if (
    usage &&
    [usage.prompt_tokens, usage.completion_tokens].every((n) => Number.isSafeInteger(n) && n > 0)
  ) {
    const spent = usage.prompt_tokens * inputRate + usage.completion_tokens * outputRate;
    await ledger.updateOne(key, { $inc: { used: spent - reserve } });
    meter?.({reserve, inputRate, outputRate, spent, prompt: usage.prompt_tokens, completion: usage.completion_tokens});
  }
  const data = JSON.parse(args);
  // Some providers flatten nested caps. Keep validation on every field.
  for (const key of ["price", "minutes", "diet", "allergens"]) {
    if (Object.hasOwn(data, key)) {
      data.restrictions ??= {};
      data.restrictions[key] ??= data[key];
      delete data[key];
    }
  }
  return intent.parse(tidy(data));
}
// Some models fill optional fields with blanks or zeros. Those mean "not stated". Anything else invalid still fails.
export function tidy(data: Record<string, unknown>) {
  const blank = (value: unknown) =>
    value === "" || value === null || (typeof value === "object" && "value" in value && !value.value);
  const clean = (fields: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(fields).filter(([, value]) => !blank(value)));
  const next = clean(data);
  if (next.restrictions) next.restrictions = clean(next.restrictions as Record<string, unknown>);
  if (!intent.shape.quantity.safeParse(next.quantity).success) delete next.quantity;
  if (!intent.shape.reply.safeParse(next.reply).success) delete next.reply;
  return next;
}
