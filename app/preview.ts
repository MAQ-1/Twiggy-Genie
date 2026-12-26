import type { CartUpdate } from "../server/genie";
import type { Review } from "./orders";

export type Outcome = "confirmed" | "again" | "cancelled";
export type CardState =
  | { live: true }
  // `retry` offers a fresh preview. A finished or replaced preview has nothing to retry.
  | { live: false; retry: boolean; note: string };

export const changedRules = "Your profile or restrictions changed, so this preview is out of date.";
/** True once the rules are newer than the preview. The page can also be behind it for a moment, which is fine. */
export const outdated = (quote: Pick<Review, "policyVersion">, version = 0) => version > quote.policyVersion;

/** Whether a preview card can still be answered. The server checks all of this again. */
export function cardState(
  quote: Pick<Review, "confirmationId" | "revision" | "policyVersion" | "expires"> | undefined,
  now: { confirmation?: string; latest: boolean; revision?: number; policyVersion?: number; time: number; outcome?: Outcome; items: number },
): CardState {
  const off = (note: string, retry = false): CardState => ({ live: false, retry: retry && now.latest && now.items > 0, note });
  if (now.outcome === "confirmed") return off("Confirmed.");
  if (now.outcome === "again") return off("First confirmation done. Confirm again below.");
  if (now.outcome === "cancelled") return off("Cancelled. Your cart is unchanged.");
  if (!now.latest) return off("Replaced by a newer preview.");
  if (!quote) return off("This preview is no longer active.", true);
  if (now.revision !== undefined && now.revision !== quote.revision) return off("Your cart changed, so this preview is out of date.", true);
  if (outdated(quote, now.policyVersion)) return off(changedRules, true);
  if (Date.parse(quote.expires) <= now.time) return off("This preview expired.", true);
  if (now.confirmation !== quote.confirmationId) return off("This preview is no longer active.", true);
  return { live: true };
}

const changes = { added: "Added to Cart", changed: "Cart Updated", removed: "Removed from Cart" };
type Live = CartUpdate["cart"];
/** What a cart card shows. The newest card follows the live cart, and earlier ones keep what they said. */
export function cartCard({ change, cart }: CartUpdate, live: Live | undefined, latest: boolean): { title: string; cart: Live } {
  const shown = latest && live && live.revision >= cart.revision ? live : cart;
  if (!shown.items.length) return { title: "Your Cart is Empty", cart: shown };
  return { title: shown.revision === cart.revision ? changes[change] : "Your Cart", cart: shown };
}
