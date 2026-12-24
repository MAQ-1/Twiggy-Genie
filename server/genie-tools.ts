import "server-only";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { dependencies, handleMcp } from "./mcp";
import { Refusal } from "./refusal";

const steps = {
  view_cart: "Checking your cart",
  search_restaurants: "Finding open restaurants",
  get_menu: "Checking the menu",
  add_to_cart: "Updating your cart",
  preview_order: "Reviewing your order",
  place_order: "Checking confirmation",
  track_order: "Checking delivery status",
  cancel_order: "Requesting cancellation",
};

// Pass a request-local credential to the same HTTP adapter mounted at /mcp.
// Its resolver rechecks the browser session and never rotates personal tokens.
export async function genieTools(cookie: string, emit: (step: string) => void, signal: AbortSignal,
  transport?: (request: Request) => Promise<Response>) {
  const deps = dependencies();
  const api = await deps.auth;
  const owner = await api.sessionOwner(cookie);
  const authorization = "Bearer " + randomBytes(32).toString("base64url");
  const bearer: typeof api.bearer = async (header, change) => {
    if (header !== authorization) throw Error("Invalid credential");
    return api.sessionOwner(cookie, change);
  };
  const connect = () => ({ ...deps, auth: Promise.resolve({ ...api, bearer }) });
  const seen = new Set<string>();
  async function call<T>(name: keyof typeof steps, args: object, schema: z.ZodType<T>): Promise<T> {
    signal.throwIfAborted();
    const key = JSON.stringify([name, args]);
    if (seen.size >= 8 || seen.has(key)) throw Error("Tool limit");
    seen.add(key);
    emit(steps[name]);
    const version = "2026-07-28";
    const method = "tools/call";
    const response = await (transport ?? ((request: Request) => handleMcp(request, connect)))(
      new Request("https://twiggy.local/mcp", {
        method: "POST",
        signal,
        headers: {
          authorization,
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "mcp-protocol-version": version,
          "mcp-method": method,
          "mcp-name": name,
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: seen.size,
          method,
          params: {
            name,
            arguments: args,
            _meta: {
              "io.modelcontextprotocol/protocolVersion": version,
              "io.modelcontextprotocol/clientCapabilities": {},
            },
          },
        }),
      }),
    );
    const raw = await response.text();
    const result = JSON.parse(raw.startsWith("event:") ? raw.split("data: ")[1] : raw).result
      ?.structuredContent?.result;
    if (result?.reason) throw new Refusal(409, result.reason, result.message);
    return schema.parse(result);
  }
  return { owner, call, browser: (input: object) => api.browser(input, cookie, "genie") };
}
export type Tools = Awaited<ReturnType<typeof genieTools>>;
