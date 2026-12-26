import "server-only";
import { z } from "zod";
import type { ClientSession, Db } from "mongodb";
import { centres, dish, restaurant } from "./catalogue";
import { effective, refusal, within } from "./policy";
import type { Account } from "./identity";
import { Refusal } from "./refusal";
import { cartEta } from "./search";

export type Line = { dishId: string; quantity: number };
export type Cart = { revision: number; restaurantId: string | null; lines: Line[] };

export function reject(reason: string, message: string): never {
  throw new Refusal(409, reason, message);
}

const dishId = dish.shape.id;
export const maxQuantity = 50;
const tooMany = "Choose at most " + maxQuantity + " of one dish";
export const quantity = z.int().positive().max(maxQuantity, tooMany);
// The size of a full menu.
const maxLines = 25;
const count = "Send 1 to " + maxLines + " dishes";
// Without a revision the edit applies to the current cart.
const revision = z.int().nonnegative().optional();
export const edit = z.discriminatedUnion("operation", [
  z.strictObject({ revision, operation: z.literal("set"), dishId, quantity }),
  z.strictObject({ revision, operation: z.literal("remove"), dishId: z.string().regex(/^(D\d{4}|all)$/, "Use a dish ID like D2114, or all") }),
  z.strictObject({ revision, operation: z.literal("swap"), dishId, replacement: dishId, quantity }),
  // Empties the cart and sets this dish in one step, so a dish that can't be added leaves the cart as it was.
  z.strictObject({ revision, operation: z.literal("replace"), dishId, quantity }),
  // Sets several dishes in one step, all or none. `clear` starts from an empty cart.
  z.strictObject({ revision, operation: z.literal("set_many"), clear: z.boolean().optional(),
    lines: z.array(z.strictObject({ dishId, quantity })).min(1, count).max(maxLines, count)
      .refine(lines => new Set(lines.map(line => line.dishId)).size === lines.length, "List each dish once") }),
]);
type Edit = z.infer<typeof edit>;

// True when an edit starts from an empty cart, so everything in the result counts as newly added.
export function restarts(change: Edit) {
  return change.operation === "replace" || (change.operation === "set_many" && !!change.clear);
}

export function propose(cart: Cart, input: Edit): Cart {
  const change = edit.parse(input);
  if (change.revision !== undefined && cart.revision !== change.revision) reject("stale", "Review your updated cart.");
  const from = restarts(change) ? { restaurantId: null, lines: [] } : cart;
  const lines = new Map(from.lines.map(line => [line.dishId, line.quantity]));
  if (change.operation === "set_many") for (const line of change.lines) lines.set(line.dishId, line.quantity);
  else if (change.operation === "set" || change.operation === "replace") lines.set(change.dishId, change.quantity);
  else if (change.operation === "remove") {
    if (change.dishId === "all") lines.clear();
    else if (!lines.delete(change.dishId)) reject("missing_dish", "Select a dish in your cart.");
  } else {
    const count = lines.get(change.dishId) ?? 0;
    if (change.quantity > count || change.dishId === change.replacement)
      reject("swap", "Choose a different dish and a quantity in your cart.");
    if (change.quantity === count) lines.delete(change.dishId);
    else lines.set(change.dishId, count - change.quantity);
    const moved = (lines.get(change.replacement) ?? 0) + change.quantity;
    if (moved > maxQuantity) reject("quantity", tooMany + ".");
    lines.set(change.replacement, moved);
  }
  return { revision: cart.revision + 1, restaurantId: lines.size ? from.restaurantId : null,
    lines: Array.from(lines, ([dishId, quantity]) => ({ dishId, quantity })) };
}

// True when an edit adds nothing, so it can only bring the cart closer to the user's rules.
export function reduces(from: Cart, to: Cart) {
  return to.lines.every(line => line.quantity <= (from.lines.find(l => l.dishId === line.dishId)?.quantity ?? 0));
}

export function needsSecond(total: number) {
  return total > 2000;
}

// The simulator. Each status starts this long after placement, so the stored placement time decides the status.
const schedule = [["PLACED", 0], ["ACCEPTED", 20000], ["PREPARING", 45000], ["OUT_FOR_DELIVERY", 90000], ["DELIVERED", 150000]] as const;
type Placed = { placed: Date; cancelled: boolean; cancelledAt?: Date };
type Progress = { status: (typeof schedule)[number][0] | "CANCELLED"; updatedAt: Date; next?: number };
// `next` is when the status changes by itself, or nothing once it is final.
export function progress({ placed, cancelled, cancelledAt }: Placed, now: number): Progress {
  // Orders cancelled before the time was stored have only their placement time.
  if (cancelled) return { status: "CANCELLED", updatedAt: cancelledAt ?? placed };
  const start = placed.getTime();
  const stage = Math.max(0, schedule.findLastIndex(([, after]) => now - start >= after));
  const [status, after] = schedule[stage];
  const next = schedule[stage + 1];
  return { status, updatedAt: new Date(start + after), ...(next && { next: start + next[1] }) };
}

export function status(placed: Date, cancelled: boolean, now: number) {
  return progress({ placed, cancelled }, now).status;
}

export const finished = (status: string) => status === "DELIVERED" || status === "CANCELLED";

export async function quote(db: Db, session: ClientSession, account: Account, cart: Cart,
  lock: boolean, inspect = false, prefix = "") {
  const { profile, rules } = account;
  const policy = effective(profile, rules);
  const address = { city: profile.city, line: profile.addressLine ?? profile.city + " city centre (simulated)",
    coordinates: profile.address ?? centres[profile.city] };
  const warnings: string[] = [];
  const ids = cart.lines.map(line => line.dishId);
  const query = { id: { $in: ids } };
  const dishes = db.collection(prefix + "dishes");
  const restaurants = db.collection(prefix + "restaurants");
  const rows = ids.length ? await dishes.find(query, { session }).toArray() : [];
  const items = cart.lines.map(line => {
    const match = dish.safeParse(rows.find(row => row.id === line.dishId));
    if (!match.success) reject("missing_dish", "Remove the unavailable dish and try again.");
    return { ...match.data, quantity: line.quantity };
  });
  const restaurantId = cart.restaurantId ?? items[0]?.restaurant_id ?? null;
  let eta = 0;
  let restaurantName = "";
  if (restaurantId) {
    if (items.some(item => item.restaurant_id !== restaurantId))
      reject("restaurant_conflict", "Finish or clear your current cart before switching restaurants.");
    const result = restaurant.safeParse(await restaurants.findOne({ id: restaurantId }, { session }));
    if (!result.success || (!inspect && !result.data.is_open))
      reject("closed", "This restaurant is unavailable. Clear the cart or try again later.");
    restaurantName = result.data.name;
    eta = cartEta(items, result.data, address.coordinates);
    if (!result.data.is_open) warnings.push(restaurantName + " is closed, so you can’t order from it right now.");
    if (result.data.city !== profile.city)
      warnings.push(restaurantName + " is in " + result.data.city + " but your address is in " + profile.city +
        ". Delivery takes about " + Math.ceil(eta) + " minutes.");
    for (const item of items) {
      const reason = refusal(policy, item);
      if (reason && inspect) {
        const warning = reason === "unsupported_allergen"
          ? "Twiggy can’t check one or more of your allergens, so ordering is paused."
          : item.name + " no longer fits your restrictions. Remove it to order.";
        if (!warnings.includes(warning)) warnings.push(warning);
      } else if (reason) {
        reject(reason, reason === "unsupported_allergen"
          ? "Twiggy cannot check one or more allergens. Review unsupported allergens in view_cart before ordering."
          : "This dish conflicts with your restrictions. Choose a compatible dish.");
      }
    }
    // A real write makes concurrent catalogue changes conflict with this snapshot.
    if (lock) {
      const venue = await restaurants.updateOne({ id: restaurantId, is_open: true },
        { $inc: { checkoutVersion: 1 } }, { session });
      const menu = await dishes.updateMany(query, { $inc: { checkoutVersion: 1 } }, { session });
      if (!venue.matchedCount || menu.matchedCount !== ids.length)
        reject("stale", "The menu changed. Review your cart.");
    }
  }
  const total = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  if (!Number.isSafeInteger(total)) reject("quantity", "Choose a smaller quantity.");
  if (items.length && !inspect) {
    if (!within(total, policy.limits.price)) reject("price", "Reduce the total or change your price limit.");
    if (!within(eta, policy.limits.minutes)) reject("eta", "Choose faster dishes or change your time limit.");
  }
  if (total > profile.budget) warnings.push("This order exceeds your ₹" + profile.budget + " budget.");
  return { revision: cart.revision, restaurantId, restaurantName, items, total,
    etaMinutes: Math.ceil(eta), address, warnings, policyVersion: account.version, policy, eta };
}
export type Quote = Awaited<ReturnType<typeof quote>>;
