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
const quantity = z.int().positive();
const revision = z.int().nonnegative();
export const edit = z.discriminatedUnion("operation", [
  z.strictObject({ revision, operation: z.literal("set"), dishId, quantity }),
  z.strictObject({ revision, operation: z.literal("remove"), dishId: z.union([dishId, z.literal("all")]) }),
  z.strictObject({ revision, operation: z.literal("swap"), dishId, replacement: dishId, quantity }),
]);

export function propose(cart: Cart, input: z.infer<typeof edit>): Cart {
  const change = edit.parse(input);
  if (cart.revision !== change.revision) reject("stale", "Review your updated cart.");
  const lines = new Map(cart.lines.map(line => [line.dishId, line.quantity]));
  const count = lines.get(change.dishId) ?? 0;
  if (change.operation === "set") lines.set(change.dishId, change.quantity);
  else if (change.operation === "remove") {
    if (change.dishId === "all") lines.clear();
    else if (!lines.delete(change.dishId)) reject("missing_dish", "Select a dish in your cart.");
  } else {
    if (change.quantity > count || change.dishId === change.replacement)
      reject("swap", "Choose a different dish and a quantity in your cart.");
    if (change.quantity === count) lines.delete(change.dishId);
    else lines.set(change.dishId, count - change.quantity);
    lines.set(change.replacement, (lines.get(change.replacement) ?? 0) + change.quantity);
  }
  return { revision: cart.revision + 1, restaurantId: lines.size ? cart.restaurantId : null,
    lines: Array.from(lines, ([dishId, quantity]) => ({ dishId, quantity })) };
}

export function needsSecond(total: number) {
  return total > 2000;
}

export function status(placed: Date, cancelled: boolean, now: number) {
  if (cancelled) return "CANCELLED";
  const elapsed = now - placed.getTime();
  if (elapsed >= 150000) return "DELIVERED";
  if (elapsed >= 90000) return "OUT_FOR_DELIVERY";
  if (elapsed >= 45000) return "PREPARING";
  return elapsed >= 20000 ? "ACCEPTED" : "PLACED";
}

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
    if (!inspect) {
      for (const item of items) {
        const reason = refusal(policy, item);
        if (reason) reject(reason, reason === "unsupported_allergen"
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
