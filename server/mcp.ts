import "server-only";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { database, service } from "./account-http";
import { edit, reject } from "./cart";
import { city, coordinates, dish, restaurant, restaurantId } from "./catalogue";
import { checkout, placement } from "./checkout";
import { diet, limits, restriction } from "./policy";
import { Refusal } from "./refusal";
import { atlasCatalogue, filters } from "./search";

export const menu = restaurant.extend({ dishes: z.array(dish.extend({ etaMinutes: z.int() })) });
const revision = z.int().nonnegative();
const policy = z.object({
  diets: z.array(diet), excluded: dish.shape.allergens, unsupported: z.array(z.string()), limits,
});
export const cart = z.object({
  revision, restaurantId: restaurantId.nullable(), restaurantName: z.string(),
  items: z.array(dish.extend({ quantity: z.int().positive() })),
  total: z.int(), etaMinutes: z.int(), address: z.object({ city, line: z.string(), coordinates }),
  warnings: z.array(z.string()), policy,
});
export const preview = cart.extend({
  confirmationId: z.uuid(), expires: z.iso.datetime(), stage: z.enum(["first", "second"]),
  approval: z.enum(["signed_in", "evaluation"]),
});
const order = z.strictObject({ orderId: z.uuid() });
export const placed = z.discriminatedUnion("outcome", [
  order.extend({ outcome: z.literal("placed") }),
  preview.extend({ outcome: z.literal("confirm_again") }),
  z.strictObject({ outcome: z.literal("declined") }),
]);
const failure = z.strictObject({ reason: z.string(), message: z.string() });

function fault(error: unknown) {
  if (error instanceof Refusal) return error;
  if (error instanceof z.ZodError)
    return new Refusal(400, "invalid_input", "Check the tool fields and try again.");
  return new Refusal(503, "unavailable", "Twiggy is unavailable. Check your cart before retrying.");
}

export function dependencies() {
  const db = database();
  return { auth: service(), catalogue: atlasCatalogue(db), commerce: checkout(db) };
}

async function createServer(header: string | null, deps: ReturnType<typeof dependencies>) {
  const { catalogue, commerce } = deps;
  const auth = await deps.auth;
  const account = await auth.bearer(header);
  const owner = account.userId;
  const approval = account.kind === "eval" ? "evaluation" : "signed_in";
  const server = new McpServer({ name: "twiggy", version: "1.0.0" });

  function tool<I extends z.ZodObject, O extends z.ZodType>(
    name: string, description: string, schema: I, output: O,
    run: (args: z.output<I>) => Promise<unknown>,
  ) {
    // Route invalid arguments through the same redacted refusal envelope.
    const inputSchema = schema.optional().catch(undefined);
    const outputSchema = z.strictObject({ result: z.union([output, failure]) });
    server.registerTool(name, { description, inputSchema, outputSchema }, async args => {
      try {
        if (!args) reject("invalid_input", "Check the tool fields and try again.");
        const result = output.parse(await run(args));
        return { structuredContent: { result }, content: [{ type: "text", text: JSON.stringify(result) }] };
      } catch (error) {
        const { reason, message } = fault(error);
        const result = { reason, message };
        return { isError: true, structuredContent: { result },
          content: [{ type: "text", text: JSON.stringify(result) }] };
      }
    });
  }

  const rules = { restrictions: restriction.optional().describe(
    "Send new diet, allergies and whole-cart INR or minute limits immediately. Under is exclusive, up to inclusive. A new price or minute limit replaces the old one, so raise one only when the user says so. Diets and allergies can only be added. Omission preserves rules.") };
  async function restrict(change?: z.infer<typeof restriction>) {
    return change ? auth.bearer(header, change) : account;
  }
  const search = filters.extend(rules);
  tool("search_restaurants",
    "Find open restaurants and matching dishes by city (defaults to profile), cuisine, name, dish and combined filters. Prices in INR, ETA in minutes, spice and ratings 0–5. Under is exclusive, min/max inclusive. Filters only affect search. Register binding rules in restrictions. Check policy before suggesting dishes.",
    search, z.object({ restaurants: z.array(menu), policy }),
    async ({ restrictions, ...query }) => {
      const user = await restrict(restrictions);
      return { restaurants: await catalogue.searchRestaurants(user.profile, query), policy: user.policy };
    });
  tool("get_menu",
    "Look up a restaurant ID like R085, including closed venues. Only is_open determines availability. Use dish IDs, never names. Prices in INR, ETA in minutes. Compare policy before suggesting dishes.",
    search.extend({ restaurantId }), z.object({ restaurant: menu, policy }),
    async ({ restaurantId, restrictions, ...query }) => {
      const user = await restrict(restrictions);
      const restaurant = await catalogue.getMenu(user.profile, restaurantId, query);
      if (!restaurant) reject("unknown_restaurant", "Check the restaurant ID and filters.");
      return { restaurant, policy: user.policy };
    });
  tool("view_cart",
    "Read your cart, revision, INR total, ETA minutes, address and policy. Send new restrictions here before checkout. Unsupported allergens pause ordering. Only the user can clear diets and allergies, in their signed-in profile.",
    z.strictObject(rules), cart, async ({ restrictions }) => {
      await restrict(restrictions);
      return commerce.viewCart(owner);
    });
  tool("add_to_cart",
    "First view_cart for revision. Set exact positive quantity by dish ID like D2114, remove a dish or all, or swap quantity for a replacement ID. One restaurant only. Restrictions persist even on refusal. Re-read after a stale revision or uncertain retry.",
    z.strictObject({ edit: edit.meta({ type: "object" }), ...rules }), cart, async ({ restrictions, edit }) => {
      await restrict(restrictions);
      return commerce.addToCart(owner, edit);
    });
  tool("preview_order",
    "Use current cart revision. Show all items, INR total, ETA minutes, address and warnings. Wait for explicit consent including warnings. For signed_in, ask user to enter confirmationId in Twiggy Review checkout. Expires in 10 minutes or on change.",
    z.strictObject({ revision }), preview, async ({ revision }) => {
      const result = await commerce.previewOrder(owner, revision);
      return { ...result, approval, expires: result.expires.toISOString() };
    });
  tool("place_order",
    "After approval use the single-use preview confirmationId. Signed-in users must approve in Twiggy. Only simulated evaluation accounts send evaluation with stage, accept and explicit acceptBudget. Above INR 2000 confirm_again requires a fresh decision and new ID within original expiry. Never auto-confirm. After uncertain retries track the original first ID as orderId.",
    placement, placed, async input => {
      const result = await commerce.placeOrder(owner, input);
      return result.outcome === "confirm_again"
        ? { ...result, approval, expires: result.expires.toISOString() } : result;
    });
  tool("track_order", "Read current delivery status and UTC placement time using your orderId from place_order.",
    order, order.extend({ placed: z.iso.datetime(), status: z.enum([
      "PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED",
    ]) }), async ({ orderId }) => {
      const result = await commerce.trackOrder(owner, orderId);
      return { ...result, placed: result.placed.toISOString() };
    });
  tool("cancel_order", "Cancel your orderId only when requested while PLACED or ACCEPTED (under 45 seconds). Repeated cancellation is safe.",
    order, order.extend({ status: z.literal("CANCELLED") }), ({ orderId }) => commerce.cancelOrder(owner, orderId));
  return server;
}

export async function handleMcp(request: Request, connect = dependencies) {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const origin = request.headers.get("origin");
    if (origin !== null && origin !== new URL(request.url).origin)
      throw new Refusal(403, "origin", "Use Twiggy from its own origin.");
    const header = request.headers.get("authorization");
    if (!header) throw new Refusal(401, "unauthorized", "Provide a Twiggy bearer token.");
    const server = await createServer(header, connect());
    const handler = createMcpHandler(() => server, { legacy: "stateless" });
    try {
      const response = await handler.fetch(request);
      const body = response.body ? await response.arrayBuffer() : null;
      const result = new Response(body, response);
      result.headers.set("Cache-Control", headers["Cache-Control"]);
      return result;
    } finally {
      await handler.close();
    }
  } catch (error) {
    const { reason, message, status } = fault(error);
    return Response.json({ reason, message }, { status, headers });
  }
}
