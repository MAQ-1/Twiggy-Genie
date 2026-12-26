import "server-only";
import { z } from "zod";

const database = z.string().regex(/^[a-zA-Z0-9_-]{1,63}$/);
const schema = z.object({
  MONGODB_URI: z.string().regex(/^mongodb\+srv:\/\/.+/),
  MONGODB_DB: database,
  MONGODB_TEST_DB: database,
}).refine(env => env.MONGODB_DB.toLowerCase() !== env.MONGODB_TEST_DB.toLowerCase());

export function databaseConfig(env: NodeJS.ProcessEnv = process.env) {
  const result = schema.safeParse(env);
  if (!result.success) throw new Error("Expected an Atlas URI and two distinct database names.");
  return result.data;
}

export function aiConfig() {
  const { AICREDITS_API_KEY, AICREDITS_MODEL } = process.env;
  if (!AICREDITS_API_KEY || !AICREDITS_MODEL) return null;
  return { baseURL: "https://api.aicredits.in/v1", apiKey: AICREDITS_API_KEY, model: AICREDITS_MODEL };
}

const flag = z.enum(["true", "false"]).transform((value) => value === "true");
const whole = (min: number, max: number) => z.coerce.number().int().min(min).max(max);
const options = {
  GROQ_API_KEY: [z.string().regex(/^\S{8,}$/), undefined],
  GROQ_BASE_URL: [z.url({ protocol: /^https$/ }), "https://api.groq.com/openai/v1"],
  GROQ_MODEL: [z.string().regex(/^[\w./:-]{1,100}$/), "openai/gpt-oss-20b"],
  PRIMARY_LLM_PROVIDER: [z.enum(["groq", "paid", "aicredits"]).transform((name) => (name === "groq" ? "groq" : "paid")), "groq"],
  ENABLE_PAID_FALLBACK: [flag, true],
  // Groq reserves this against the tokens-per-minute limit, so keep it small. It includes reasoning.
  GROQ_MAX_TOKENS: [whole(200, 4096), 500],
  GROQ_TEMPERATURE: [z.coerce.number().min(0).max(2), 0.3],
  // Counts retries and fallbacks.
  MAX_LLM_CALLS_PER_TURN: [whole(1, 4), 2],
  ENABLE_MEMORY: [flag, true],
  MEMORY_WINDOW_SIZE: [whole(1, 10), 3],
  MAX_CONTEXT_TOKENS: [whole(200, 4000), 900],
  ENABLE_SELECTIVE_RETRIEVAL: [flag, true],
} as const;
type Name = keyof typeof options;
type Settings = { [K in Name]: K extends "GROQ_API_KEY" ? string | undefined : z.output<(typeof options)[K][0]> };

// A bad value falls back to its default, because commerce and MCP must work without a model.
// Problems name the variable and never its value.
export function aiSettings(env: Record<string, string | undefined> = process.env) {
  const problems: Name[] = [];
  const values = Object.fromEntries(
    (Object.keys(options) as Name[]).map((name) => {
      const [rule, fallback] = options[name];
      const given = env[name]?.trim();
      if (!given) return [name, fallback];
      const parsed = rule.safeParse(given);
      if (!parsed.success) problems.push(name);
      return [name, parsed.success ? parsed.data : fallback];
    }),
  ) as Settings;
  return { ...values, problems };
}
