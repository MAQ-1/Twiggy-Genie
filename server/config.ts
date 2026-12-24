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
