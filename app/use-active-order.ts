import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import type { Discovery } from "./page";
import { poll } from "./poll";
import { stream } from "./stream";

export type Order = NonNullable<Discovery>["orders"][number];
export const finished = (status: string) => ["DELIVERED", "CANCELLED"].includes(status);
type Problem = { id: string; text: string };

/**
 * The user's orders with live statuses. One loop checks the newest unfinished order every few seconds,
 * and the one on the tracking page when that is a different one.
 */
export function useActiveOrder(
  account: string | undefined,
  orders: Order[] | undefined,
  ended: (error: unknown) => boolean,
  delivered: (order: Order) => void,
) {
  const [checked, check] = useState<Record<string, { status: string; at: number }>>({});
  const [watched, watch] = useState<string>();
  const [error, fail] = useState<Problem>();
  // Kept apart from checking errors, which the next successful check clears.
  const [refused, refuse] = useState<Problem>();
  const [cancelling, setCancelling] = useState<string>();
  const now = useRef<() => unknown>(() => {});

  const all = (orders ?? []).map((order) => ({ ...order, status: checked[order.id]?.status ?? order.status }));
  const active = all.find((order) => !finished(order.status));
  const chosen = all.find((order) => order.id === watched && !finished(order.status));
  const ids = [...new Set([active?.id, chosen?.id])].filter(Boolean).join(" ");

  // A check sent before a cancellation can answer after it, so a final status stays.
  const saw = useCallback((id: string, status: string) => {
    check((known) => (known[id] && finished(known[id].status) ? known : { ...known, [id]: { status, at: Date.now() } }));
  }, []);
  const arrived = useEffectEvent((id: string, status: string) => {
    const order = all.find((order) => order.id === id);
    if (status === "DELIVERED" && order) delivered(order);
  });
  const failed = useEffectEvent((id: string, error: unknown) => {
    if (!ended(error)) fail({ id, text: "Could not check this order. Retrying…" });
  });
  useEffect(() => {
    if (!account || !ids) return;
    let stopped = false;
    const read = async (id: string) => {
      try {
        await stream(account, { track: id }, ({ tracking, error }) => {
          if (stopped) return;
          if (error) fail({ id, text: error });
          if (!tracking) return;
          saw(id, tracking.status);
          fail((last) => (last?.id === id ? undefined : last));
          arrived(id, tracking.status);
        });
      } catch (error) {
        // The next check tries again, unless the session is over.
        if (!stopped) failed(id, error);
      }
    };
    const tracking = poll(async () => {
      if (!document.hidden) await Promise.all(ids.split(" ").map(read));
    }, 6000);
    now.current = tracking.now;
    void tracking.now();
    document.addEventListener("visibilitychange", tracking.now);
    return () => {
      stopped = true;
      tracking.stop();
      document.removeEventListener("visibilitychange", tracking.now);
    };
  }, [account, ids, saw]);

  async function cancel(id: string) {
    if (!account || cancelling) return;
    setCancelling(id);
    refuse(undefined);
    try {
      await stream(account, { track: id, cancel: true }, ({ tracking, error }) => {
        if (error) refuse({ id, text: error });
        if (tracking) saw(id, tracking.status);
      });
    } catch (error) {
      if (!ended(error)) refuse({ id, text: "Connection lost. Check the status below before cancelling again." });
    } finally {
      setCancelling(undefined);
      void now.current();
    }
  }

  return { active, last: all.find((order) => order.status === "DELIVERED"), checked, error, refused, cancelling, watch, cancel };
}
export type Tracker = Omit<ReturnType<typeof useActiveOrder>, "active" | "last">;
