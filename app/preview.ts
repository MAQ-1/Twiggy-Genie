import type { Review } from "./orders";

export type Outcome = "confirmed" | "again" | "cancelled";
export type CardState =
  | { live: true }
  // `retry` offers a fresh preview. A finished or replaced preview has nothing to retry.
  | { live: false; retry: boolean; note: string };

/** Whether a preview card can still be answered. The server checks all of this again. */
export function cardState(
  quote: Pick<Review, "confirmationId" | "revision" | "expires"> | undefined,
  now: { confirmation?: string; latest: boolean; revision?: number; time: number; outcome?: Outcome; items: number },
): CardState {
  const off = (note: string, retry = false): CardState => ({ live: false, retry: retry && now.latest && now.items > 0, note });
  if (now.outcome === "confirmed") return off("Confirmed.");
  if (now.outcome === "again") return off("First confirmation done. Confirm again below.");
  if (now.outcome === "cancelled") return off("Cancelled. Your cart is unchanged.");
  if (!now.latest) return off("Replaced by a newer preview.");
  if (!quote) return off("This preview is no longer active.", true);
  if (now.revision !== undefined && now.revision !== quote.revision) return off("Your cart changed, so this preview is out of date.", true);
  if (Date.parse(quote.expires) <= now.time) return off("This preview expired.", true);
  if (now.confirmation !== quote.confirmationId) return off("This preview is no longer active.", true);
  return { live: true };
}
