export const stages = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];
export const labels = ["Order placed", "Accepted", "Preparing", "Out for delivery", "Delivered"];

/** A status and when it began. */
export type Status = { status: string; updatedAt: string };
export const finished = (status: string) => status === "DELIVERED" || status === "CANCELLED";
export const title = (status: string) => (status === "CANCELLED" ? "Order cancelled" : (labels[stages.indexOf(status)] ?? status));
export const shortId = (id: string) => "#" + id.slice(0, 8).toUpperCase();

/** The later of two statuses. Updates can repeat or arrive out of order, and an order never goes back. */
export function advance(known: Status | undefined, next: Status): Status {
  if (!known) return next;
  if (finished(known.status)) return known;
  if (next.status === "CANCELLED") return next;
  return stages.indexOf(next.status) > stages.indexOf(known.status) ? next : known;
}
