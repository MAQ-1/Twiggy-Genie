import "server-only";
import { createHash, randomBytes } from "node:crypto";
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
export type Activity = {
  id: number;
  name: keyof typeof steps;
  label: string;
  state: "Pending" | "Running" | "Completed" | "Failed";
  duration?: number;
  result?: string;
};
export async function genieTools(
  cookie: string,
  emit: (step: string) => void,
  signal: AbortSignal,
  transport?: (request: Request) => Promise<Response>,
  report?: (activity: Activity) => void,
  cartUpdated?: (result: unknown) => void,
) {
  const deps = dependencies();
  const api = await deps.auth;
  const owner = await api.sessionOwner(cookie);
  const authorization = "Bearer " + randomBytes(32).toString("base64url");
  const bearer: typeof api.bearer = async (header, change) => {
    if (header !== authorization) throw Error("Invalid credential");
    return api.sessionOwner(cookie, change);
  };
  const commerce: typeof deps.commerce = {
    ...deps.commerce,
    previewOrder: (owner, revision) => deps.commerce.previewOrder(owner, revision, true),
  };
  const connect = () => ({
    ...deps,
    commerce,
    auth: Promise.resolve({ ...api, bearer, admit: async () => {} }),
  });
  const seen = new Set<string>();
  // Stops a runaway turn. Adding a whole order back takes one call per dish, so that raises it by a known amount.
  let most = 8;
  async function call<T>(name: keyof typeof steps, args: object, schema: z.ZodType<T>): Promise<T> {
    signal.throwIfAborted();
    const key = JSON.stringify([name, args]);
    if (seen.size >= most || seen.has(key)) throw Error("Tool limit");
    seen.add(key);
    const info = { id: seen.size, name, label: steps[name] };
    report?.({ ...info, state: "Pending" });
    emit(steps[name]);
    const start = performance.now();
    try {
      report?.({ ...info, state: "Running" });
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
      const parsed = schema.parse(result);
      if (name === "add_to_cart") cartUpdated?.(parsed);
      const summary =
        name === "search_restaurants"
          ? result.restaurants.length + " restaurants"
          : name === "get_menu"
            ? result.restaurant.dishes.length + " dishes"
            : name === "track_order" || name === "cancel_order"
              ? result.status
              : name === "place_order"
                ? result.outcome
                : result.items.length + " dishes · ₹" + result.total;
      report?.({
        ...info,
        state: "Completed",
        duration: Math.round(performance.now() - start),
        result: summary,
      });
      return parsed;
    } catch (error) {
      report?.({
        ...info,
        state: "Failed",
        duration: Math.round(performance.now() - start),
        result: error instanceof Refusal ? error.reason : "Unavailable",
      });
      throw error;
    }
  }
  const waiting = (revision: number) => deps.commerce.waiting(owner.userId, revision, owner.version);
  // Names this login without revealing its cookie, so a conversation ends with it.
  const session = createHash("sha256").update("chat:" + cookie).digest("base64url").slice(0, 22);
  const allow = (calls: number) => void (most = Math.max(most, Math.min(calls, 60)));
  return { owner, session, call, allow, waiting, browser: (input: object) => api.browser(input, cookie, "genie") };
}
export type Tools = Awaited<ReturnType<typeof genieTools>>;
