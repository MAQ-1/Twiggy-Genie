import "server-only";
import { MongoClient } from "mongodb";
import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { databaseConfig } from "./config";
import { identity, lifetime, Refusal } from "./identity";
import { explain } from "./refusal";

let client: MongoClient | undefined;
let instance: ReturnType<typeof identity> | undefined;
export function database() {
  const config = databaseConfig();
  client ??= new MongoClient(config.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
  return client.db(config.MONGODB_DB);
}
export function service() {
  return instance ??= identity(database()).catch(error => {
    instance = undefined;
    throw error;
  });
}

const name = "__Host-twiggy";
const headers = { "Cache-Control": "private, no-store" };
export async function handleAccount(request: NextRequest, mode: "browser" | "eval", connect = service) {
  try {
    const origin = request.headers.get("origin");
    if ((mode === "browser" || origin) && origin !== request.nextUrl.origin)
      throw new Refusal(403, "origin", "Open Twiggy directly to make this change.");
    if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json")
      throw new Refusal(415, "content_type", "Send a JSON request.");
    const reader = request.body?.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (reader) {
      const { done, value } = await reader.read();
      if (done) break;
      if ((size += value.length) > 16384) {
        await reader.cancel();
        throw new Refusal(413, "too_large", "Please shorten your request.");
      }
      chunks.push(value);
    }
    const input: unknown = JSON.parse(Buffer.concat(chunks).toString());
    const source = process.env.VERCEL ? request.headers.get("x-vercel-forwarded-for") ?? "unknown" : "local";
    const api = await connect();
    if (mode === "eval") return NextResponse.json(await api.evaluate(input, source), { headers });
    const result = await api.browser(input, request.cookies.get(name)?.value, source,
      request.headers.get("x-twiggy-account"));
    const response = NextResponse.json(result.body, { headers });
    if (result.cookie !== undefined) response.cookies.set(name, result.cookie, {
      httpOnly: true, secure: true, sameSite: "strict", path: "/", maxAge: result.cookie ? lifetime : 0,
    });
    return response;
  } catch (error) {
    const fault = error instanceof Refusal ? error :
      error instanceof SyntaxError || error instanceof ZodError
        ? new Refusal(400, "invalid_input", mode === "eval" && error instanceof ZodError
          ? explain(error) : "Check your fields and try again.")
        : new Refusal(503, "unavailable", "Account service unavailable. Try again shortly.");
    return NextResponse.json({ reason: fault.reason, message: fault.message }, { status: fault.status, headers });
  }
}
