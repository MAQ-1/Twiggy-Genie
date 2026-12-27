import "server-only";
import { createMcpHandler, McpServer, type ToolAnnotations } from "@modelcontextprotocol/server";
import { z } from "zod";
import { database, service } from "./account-http";
import { edit, quantity, reject } from "./cart";
import { city, coordinates, dish, restaurant, restaurantId } from "./catalogue";
import { checkout, placement } from "./checkout";
import { diet, limits, refusal, restriction } from "./policy";
import { explain, Refusal } from "./refusal";
import { atlasCatalogue, filters, trim } from "./search";

export const menu = restaurant.extend({ dishes: z.array(dish.extend({ etaMinutes: z.int(), allowed: z.boolean() })) });
// More than any city holds, for callers that need the whole menu.
export const maxDishes = 1000;
const revision = z.int().nonnegative();
const policy = z.object({
  diets: z.array(diet), excluded: dish.shape.allergens, unsupported: z.array(z.string()), limits,
});
export const cart = z.object({
  revision, restaurantId: restaurantId.nullable(), restaurantName: z.string(),
  items: z.array(dish.extend({ quantity: z.int().positive() })),
  total: z.int(), etaMinutes: z.int(), address: z.object({ city, line: z.string(), coordinates }),
  warnings: z.array(z.string()), policy,
  // Rises when the profile or restrictions change, which the revision doesn't show.
  policyVersion: revision,
});
export const preview = cart.extend({
  confirmationId: z.uuid(), expires: z.iso.datetime(), stage: z.enum(["first", "second"]),
  approval: z.enum(["signed_in", "evaluation"]),
});
const order = z.strictObject({ orderId: z.uuid().describe("Order ID from place_order") });
export const placed = z.discriminatedUnion("outcome", [
  order.extend({ outcome: z.literal("placed") }),
  preview.extend({ outcome: z.literal("confirm_again") }),
  z.strictObject({ outcome: z.literal("declined") }),
]);
const failure = z.strictObject({ reason: z.string(), message: z.string() });

// Hints that help clients decide when to ask the user. The checks in checkout.ts are what keep orders safe.
// Search, menu and cart reads save any restrictions they receive, so only track_order is read-only.
const hints = (title: string, more: ToolAnnotations): ToolAnnotations =>
  ({ title, readOnlyHint: false, openWorldHint: false, ...more });
const annotations: Record<string, ToolAnnotations> = {
  search_restaurants: hints("Search restaurants", { destructiveHint: false }),
  get_menu: hints("Get a menu", { destructiveHint: false }),
  view_cart: hints("View cart", { destructiveHint: false }),
  add_to_cart: hints("Edit cart", { destructiveHint: true }),
  preview_order: hints("Preview order", { destructiveHint: false }),
  place_order: hints("Place order", { destructiveHint: true }),
  track_order: hints("Track order", { readOnlyHint: true, destructiveHint: false }),
  cancel_order: hints("Cancel order", { destructiveHint: true, idempotentHint: true }),
};

class Invalid {
  constructor(readonly message: string) {}
}
// Zod calls this without a context when it builds the JSON Schema.
function invalid(context?: { error: Parameters<typeof explain>[0] }) {
  return context && new Invalid(explain(context.error)) as never;
}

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
  await auth.admit(owner);
  const approval = account.kind === "eval" ? "evaluation" : "signed_in";
  const server = new McpServer({ name: "twiggy", version: "1.0.0" });

  function tool<I extends z.ZodObject, O extends z.ZodType>(
    name: string, description: string, schema: I, output: O,
    run: (args: z.output<I>) => Promise<unknown>,
  ) {
    // Route invalid arguments through the same redacted refusal envelope.
    const inputSchema = schema.optional().catch(invalid);
    const outputSchema = z.strictObject({ result: z.union([output, failure]) });
    server.registerTool(name, { description, inputSchema, outputSchema, annotations: annotations[name] }, async args => {
      try {
        const input: unknown = args ?? schema.catch(invalid as never).parse({});
        if (input instanceof Invalid) reject("invalid_input", input.message);
        const result = output.parse(await run(input as z.output<I>));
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
    "Send new diet, allergies and whole-cart INR or minute limits immediately. Under is exclusive, up to inclusive. A new price or minute limit replaces the old one, so raise one only when the user says so. Diets and allergies can only be added. Omission preserves rules. Twiggy can check " +
    dish.shape.allergens.element.options.join(", ") + ". Any other allergen pauses ordering.") };
  async function restrict(change?: z.infer<typeof restriction>) {
    return change ? auth.bearer(header, change) : account;
  }
  const search = filters.extend(rules);
  type Venue = Awaited<ReturnType<typeof catalogue.searchRestaurants>>[number];
  const mark = (venue: Venue, policy: typeof account.policy) =>
    ({ ...venue, dishes: venue.dishes.map(d => ({ ...d, allowed: !refusal(policy, d) })) });
  tool("search_restaurants",
    "Find open restaurants and matching dishes by city (defaults to profile), cuisine, name, dish and combined filters. Prices in INR, ETA in minutes, spice and ratings 0–5. Under is exclusive, min/max inclusive. Filters only affect search. Register binding rules in restrictions. Suggest only dishes with allowed true, which fit the diet and allergies. Price and time limits apply to the whole cart. When truncated is true, matches counts all matching dishes. Narrow the filters, raise limit or use get_menu.",
    search.extend({ limit: z.int().min(1).max(maxDishes).default(100).describe("Most dishes to return") }),
    z.object({ restaurants: z.array(menu), matches: z.int(), truncated: z.boolean(), policy }),
    async ({ restrictions, limit, ...query }) => {
      const user = await restrict(restrictions);
      const venues = (await catalogue.searchRestaurants(user.profile, query)).map(venue => mark(venue, user.policy));
      const matches = venues.reduce((sum, venue) => sum + venue.dishes.length, 0);
      return { restaurants: trim(venues, limit), matches, truncated: matches > limit, policy: user.policy };
    });
  tool("get_menu",
    "Look up a restaurant ID like R085, including closed venues. Only is_open determines availability. Use dish IDs, never names. Prices in INR, ETA in minutes. Suggest only dishes with allowed true, which fit the diet and allergies.",
    search.extend({ restaurantId: restaurantId.describe("Restaurant ID from search_restaurants, such as R085") }), z.object({ restaurant: menu, policy }),
    async ({ restaurantId, restrictions, ...query }) => {
      const user = await restrict(restrictions);
      const restaurant = await catalogue.getMenu(user.profile, restaurantId, query);
      if (!restaurant) reject("unknown_restaurant", "Check the restaurant ID and filters.");
      return { restaurant: mark(restaurant, user.policy), policy: user.policy };
    });
  tool("view_cart",
    "Read your cart, revision, INR total, ETA minutes, address and policy. Send new restrictions here before checkout. Unsupported allergens pause ordering. Only the user can clear diets and allergies, in their signed-in profile.",
    z.strictObject(rules), cart, async ({ restrictions }) => {
      await restrict(restrictions);
      return commerce.viewCart(owner);
    });
  tool("add_to_cart",
    "Send dishId like D2114 and quantity to set that dish's exact quantity, replacing any earlier one. Leave edit out then. Or send only edit to set, remove a dish or all, swap quantity for a replacement ID, replace the whole cart with one dish, or set_many to set up to 25 different dishes in one step. set_many keeps other dishes unless clear is true, which starts from an empty cart. A refused edit leaves the cart unchanged, even when only one dish is refused. Add the view_cart revision to refuse the edit if the cart changed meanwhile. One restaurant only. Restrictions persist even on refusal. Re-read after a stale revision or uncertain retry.",
    z.strictObject({
      dishId: dish.shape.id.optional().describe("Dish ID from a search or menu, such as D2114"),
      quantity: quantity.optional().describe("Exact number of portions, not how many to add"),
      revision: revision.optional().describe("Cart revision from view_cart. The edit is refused if the cart has changed"),
      edit: edit.meta({ type: "object" }).optional().describe("One cart change. Use it instead of dishId and quantity"), ...rules,
    }).refine(({ edit, dishId, quantity, revision }) => edit
      // Clients often fill in both forms. That is fine while they say the same thing.
      ? (revision === undefined || edit.revision === undefined || revision === edit.revision) &&
        ((dishId === undefined && quantity === undefined) || (edit.operation === "set" &&
          (dishId ?? edit.dishId) === edit.dishId && (quantity ?? edit.quantity) === edit.quantity))
      : dishId !== undefined && quantity !== undefined,
      "Send either dishId with quantity, or edit. If you send both, they must describe the same set"),
    cart, async ({ restrictions, edit, dishId, quantity, revision }) => {
      await restrict(restrictions);
      return commerce.addToCart(owner, edit ? { ...edit, revision: edit.revision ?? revision } :
        { operation: "set", dishId: dishId!, quantity: quantity!, revision });
    });
  tool("preview_order",
    "Use current cart revision. Show all items, INR total, ETA minutes, address and warnings. Wait for explicit consent including warnings. For signed_in, ask user to enter confirmationId in Twiggy Review checkout. Expires in 10 minutes or on change.",
    z.strictObject({ revision: revision.describe("Current cart revision from view_cart") }), preview, async ({ revision }) => {
      const result = await commerce.previewOrder(owner, revision);
      return { ...result, approval, expires: result.expires.toISOString() };
    });
  tool("place_order",
    "After approval use the single-use preview confirmationId. Signed-in users must approve in Twiggy. Only simulated evaluation accounts may send evaluation with stage, accept and acceptBudget. They need it to accept preview warnings or to decline. Without warnings their confirmationId is enough. Above INR 2000 confirm_again requires a fresh decision and new ID within original expiry. Never auto-confirm. already_placed means a retry reached a finished order, so use track_order.",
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
    return Response.json({ reason, message }, { status,
      headers: status === 401 ? { ...headers, "WWW-Authenticate": "Bearer" } : headers });
  }
}
